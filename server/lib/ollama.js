/** Server-side Ollama client: runs locally, optional API key. */
import { config } from './config.js';
import { HttpError } from './http.js';
import { getSetting, setSetting, delSetting } from './db.js';
import { open } from './security.js';

export const PROVIDER_OLLAMA = 'ollama';

export const getKey = () => {
  const encrypted = getSetting('ai_api_key');
  if (!encrypted) return '';
  try { return open(encrypted) || ''; } catch { return ''; }
};
export const getModel = () => {
  const configured = getSetting('ai_model');
  return configured === 'llama3.2' || configured === 'llama3.2:latest'
    ? configured
    : config.ollamaModel || 'llama3.2:latest';
};
// Prefer the configured document-capable vision model; LLaVA remains the compatible fallback.
export const getVisionModel = () => config.ollamaVisionModel || 'llava:latest';
export const getEndpoint = () => getSetting('ai_endpoint') || config.ollamaEndpoint;
export const getProvider = () => PROVIDER_OLLAMA;
export const setEndpoint = (url) => { const u = String(url || '').trim(); u ? setSetting('ai_endpoint', u) : delSetting('ai_endpoint'); };

/**
 * Is the configured Ollama service actually answering? Cached for 10s so /api/health can be polled cheaply.
 */
let aiCheck = { at: 0, ok: false };
const AI_CHECK_TTL = 10_000;

export async function checkAi({ force = false } = {}) {
  if (!force && Date.now() - aiCheck.at < AI_CHECK_TTL) return aiCheck.ok;
  let ok = false;
  try {
    const headers = {};
    const key = getKey();
    if (key) headers['Authorization'] = `Bearer ${key}`;
    const res = await fetch(`${getEndpoint()}/api/tags`, { headers, signal: AbortSignal.timeout(1500) });
    ok = res.ok;
  } catch { ok = false; }
  aiCheck = { at: Date.now(), ok };
  return ok;
}

/** Last known state, without waiting. Prefer checkAi() when you can await. */
export const aiReady = () => aiCheck.ok;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function generate({ system, history, parts }) {
  const key = getKey();
  const body = {
    model: getModel(),
    messages: [
      { role: 'system', content: system },
      ...history.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text })),
      { role: 'user', content: parts.map((p) => p.text || '').join('') },
    ],
    stream: false,
    options: { temperature: 0.3, num_predict: 1024 },
  };
  const chain = [...new Set([getModel(), ...config.ollamaModels || ['llama3.2:latest']].filter(Boolean))];
  let last = new HttpError(502, 'The AI service is not reachable.');
  for (const model of chain) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res; let json = null;
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (key) headers['Authorization'] = `Bearer ${key}`;
        res = await fetch(`${getEndpoint()}/api/chat`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...body, model }),
          signal: AbortSignal.timeout(60000),
        });
        json = await res.json().catch(() => null);
      } catch (error) { console.error('[ollama] chat request failed', { endpoint: `${getEndpoint()}/api/chat`, model, requestBytes: Buffer.byteLength(JSON.stringify({ ...body, model })), error: error.message, stack: error.stack }); last = new HttpError(502, `Ollama chat request failed: ${error.message}`); if (attempt === 0) { await sleep(600); continue; } break; }
      console.info('[ollama] chat response', { endpoint: `${getEndpoint()}/api/chat`, model, status: res.status, requestBytes: Buffer.byteLength(JSON.stringify({ ...body, model })), response: String(json?.error || json?.message?.content || '').slice(0, 300) });
      if (res.ok) {
        const text = json?.message?.content || '';
        if (text) return { text, model };
        throw new HttpError(502, 'The AI could not answer this. Try rephrasing your question.');
      }
      if (res.status === 404) { last = new HttpError(502, 'Model not found. Pull it with `ollama pull` first.'); break; }
      if (res.status === 429) last = new HttpError(429, 'Too many requests. Please wait a moment.');
      else if (res.status === 400 || res.status === 500) throw new HttpError(502, `Ollama chat failed (${res.status}): ${json?.error || 'no error details returned'}`);
      else last = new HttpError(502, 'The AI service is having trouble. Please try again shortly.');
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) { await sleep(800); continue; }
      break;
    }
  }
  throw last;
}

/**
 * Analyze an image using Ollama vision model.
 * Expects base64 data URI: data:image/jpeg;base64,...
 * Uses /api/generate endpoint with images array for vision models.
 */
export async function analyzeImage({ image, prompt }) {
  const key = getKey();
  const visionModel = getVisionModel();
  // Handwriting prompts need deterministic, shorter transcription. A generous
  // completion budget makes small vision models more likely to invent lines.
  const prescriptionPrompt = /documentType|prescription|medicines\s*\[/i.test(prompt || '');
  const structuredPrescriptionPrompt = /documentType|medicines\s*\[/i.test(prompt || '');

  // Strip data URI prefix if present
  let imageData = image;
  let mimeType = 'image/jpeg';
  if (imageData.includes(',')) {
    const [header, data] = imageData.split(',', 2);
    mimeType = header.split(':')[1].split(';')[0] || 'image/jpeg';
    imageData = data;
  }

  // Use Ollama's /api/generate with images array (required for vision models)
  const body = {
    model: visionModel,
    prompt: prompt || 'Identify this medicine package. Extract medicine name, dosage, manufacturer, warnings, and visible text.',
    images: [imageData],  // Base64 encoded image
    stream: false,
    options: { temperature: prescriptionPrompt ? 0.1 : 0.3, num_predict: prescriptionPrompt ? 512 : 1024 },
  };

  const chain = [...new Set([visionModel, 'llava:latest'])];
  let last = new HttpError(502, 'The AI vision service is not reachable.');

  for (const model of chain) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res; let json = null;
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (key) headers['Authorization'] = `Bearer ${key}`;
        const qwenVision = /^qwen3-vl(?::|$)/i.test(model);
        const requestBody = qwenVision ? {
          model,
          messages: [{ role: 'user', content: body.prompt, images: [imageData] }],
          stream: false,
          options: {
            ...body.options,
            num_predict: Math.max(structuredPrescriptionPrompt ? 4096 : 1024, body.options.num_predict),
          },
        } : { ...body, model };
        res = await fetch(`${getEndpoint()}${qwenVision ? '/api/chat' : '/api/generate'}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
          signal: AbortSignal.timeout(120000), // Vision takes longer
        });
        json = await res.json().catch(() => null);
      } catch (error) { console.error('[ollama] vision request failed', { endpoint: getEndpoint(), model, requestBytes: Buffer.byteLength(JSON.stringify(body)), error: error.message, stack: error.stack }); last = new HttpError(502, `Ollama vision request failed: ${error.message}`); if (attempt === 0) { await sleep(1000); continue; } break; }
      // Medicine and prescription text can contain private health details; never write model output to logs.
      const qwenVision = /^qwen3-vl(?::|$)/i.test(model);
      const outputText = qwenVision ? json?.message?.content : json?.response;
      console.info('[ollama] vision response', { endpoint: `${getEndpoint()}${qwenVision ? '/api/chat' : '/api/generate'}`, model, status: res.status, requestBytes: Buffer.byteLength(JSON.stringify(body)), responseChars: String(outputText || '').length, hasError: Boolean(json?.error) });
      if (res.ok) {
        const text = outputText || '';
        if (text) return { text, model };
        last = new HttpError(502, `Vision model '${model}' returned no final text.`);
        break;
      }
      if (res.status === 404) { last = new HttpError(502, `Vision model '${model}' not found. Pull it with \`ollama pull ${model}\` first.`); break; }
      if (res.status === 429) last = new HttpError(429, 'Too many requests. Please wait a moment.');
      else if (res.status === 400 || res.status === 500) throw new HttpError(502, `Ollama vision failed (${res.status}): ${json?.error || 'no error details returned'}`);
      else last = new HttpError(502, 'The AI service is having trouble. Please try again shortly.');
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) { await sleep(1200); continue; }
      break;
    }
  }
  throw last;
}
