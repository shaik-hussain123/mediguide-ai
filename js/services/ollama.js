/**
 * @file AI client: Ollama (local or remote endpoint, optional API key).
 * In local mode (no server) settings live in localStorage. In server mode, calls go to
 * /api/ai/generate and the key stays on the server.
 */
import { OLLAMA } from '../config.js';
import * as store from '../utils/storage.js';
import { fileToBase64 } from '../utils/helpers.js';
import { serverMode } from '../components/auth.js';
import * as backend from './backend.js';
import { cleanOcrText } from '../utils/scannerResult.js';

const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn(aiAvailable()));

export const PROVIDER_OLLAMA = 'ollama';
export const getVisionModel = () => OLLAMA.visionModel;

export const getProvider = () => PROVIDER_OLLAMA;

export const getApiKey = () => store.get('mg_api_key', '');
/** True if an explicit API key has been stored locally. */
export const hasApiKey = () => Boolean(getApiKey());
/** Synchronous readiness hint for existing UI; use checkAvailability before starting a scan. */
export const ollamaAvailable = () => backend.serverAiReady() || !serverMode();
export const aiAvailable = ollamaAvailable;
backend.onChange(notify);
export const onKeyChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** Verify the actual inference endpoint and report a useful local setup error. */
export async function checkAvailability() {
  if (backend.isOnline()) {
    await backend.refreshHealth();
    if (backend.serverAiReady()) return { available: true, reason: '' };
    return { available: false, reason: 'The MediGuide server is running, but its Ollama service is unavailable. Start Ollama and confirm the server endpoint is correct.' };
  }

  const endpoint = getEndpoint();
  try {
    const response = await fetch(`${endpoint}/api/tags`, {
      cache: 'no-store',
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(2500) : undefined,
    });
    if (!response.ok) return { available: false, reason: `Ollama returned HTTP ${response.status} at ${endpoint}.` };
    const { models = [] } = await response.json();
    const names = models.map((model) => model.name || '');
    const installed = visionModels().some((wanted) => names.some((name) => name === wanted || name.startsWith(`${wanted}:`)));
    if (!installed) return { available: false, reason: `Ollama is running at ${endpoint}, but no supported vision model is installed. Install ${getVisionModel()} or llava:latest.` };
    return { available: true, reason: '' };
  } catch (error) {
    const detail = error?.name === 'AbortError' || error?.name === 'TimeoutError'
      ? 'the connection timed out'
      : 'the service could not be reached (check Ollama is running and browser access is allowed)';
    return { available: false, reason: `Ollama at ${endpoint}: ${detail}.` };
  }
}
export const getModel = () => {
  const configured = store.get('mg_model', '');
  return configured === 'llama3.2' || configured === 'llama3.2:latest' ? configured : 'llama3.2:latest';
};

function visionModels() {
  return [...new Set([getVisionModel(), ...(OLLAMA.visionFallbackModels || []), 'llava:latest'])];
}

async function generateLocalVision({ image, prompt, options = {} }) {
  const endpoint = getEndpoint();
  if (!endpoint.startsWith('http://localhost') && !endpoint.startsWith('http://127.0.0.1')) {
    throw new OllamaError('Local image analysis requires Ollama running on localhost.', 'network');
  }
  const apiKey = getApiKey();
  let lastError;
  for (const model of visionModels()) {
    const qwenVision = /^qwen3-vl(?::|$)/i.test(model);
    const requestBody = qwenVision ? {
      model,
      messages: [{ role: 'user', content: prompt, images: [image] }],
      stream: false,
      // Keep image responses bounded. Large completion budgets add latency and
      // encourage verbose generations without improving text visible in pixels.
      options: { ...options, num_predict: Math.min(options.num_predict || 768, /documentType|medicines\s*\[/i.test(prompt) ? 1536 : 768) },
    } : { model, prompt, images: [image], stream: false, options };
    const response = await fetch(`${endpoint}${qwenVision ? '/api/chat' : '/api/generate'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify(requestBody),
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(120000) : undefined,
    });
    if (response.status === 404) {
      lastError = new Error(`Vision model '${model}' is not installed.`);
      continue;
    }
    if (!response.ok) throw new Error(`Ollama error ${response.status}: ${await response.text().catch(() => '')}`);
    const result = await response.json();
    const text = String(qwenVision ? result.message?.content || '' : result.response || '');
    if (text.trim()) return { text, model };
    lastError = new Error(`Vision model '${model}' returned no text.`);
  }
  throw lastError || new Error('No compatible vision model is installed.');
}
export const getEndpoint = () => store.get('mg_endpoint', '') || OLLAMA.endpoint;

export function setModel(name) {
  const m = String(name || '').trim();
  if (m && !/^[a-z0-9][a-z0-9.\-]{2,60}$/i.test(m)) throw new Error('Model name can only contain letters, numbers, dots and hyphens.');
  m ? store.set('mg_model', m) : store.remove('mg_model');
}

export function setApiKey(key) {
  const k = String(key || '').trim();
  k ? store.set('mg_api_key', k) : store.remove('mg_api_key');
}

export function setEndpoint(url) {
  const u = String(url || '').trim();
  try { new URL(u); } catch { throw new Error('Invalid endpoint URL.'); }
  u ? store.set('mg_endpoint', u) : store.remove('mg_endpoint');
}

export class OllamaError extends Error {
  constructor(message, code = 'unknown') { super(message); this.code = code; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let workingModel = null;

function explain(status, body) {
  const msg = body?.error?.message || '';
  if (status === 400 && /model/i.test(msg)) return new OllamaError('The requested model was not found. Check the model name in Settings.', 'model');
  if (status === 404) return new OllamaError('Ollama service not reachable. Is it running?', 'network');
  if (status === 429) return new OllamaError('Too many requests. Please wait a moment and try again.', 'quota');
  if (status === 400) return new OllamaError(`The AI could not process that request. ${msg}`.trim(), 'bad');
  return new OllamaError('The AI service is having trouble. Please try again shortly.', 'server');
}

async function callOnce(model, body) {
  const endpoint = getEndpoint();
  const apiKey = getApiKey();
  const res = await fetch(`${endpoint}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
    body: JSON.stringify({ ...body, model }),
  });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON error body */ }
  return { res, json };
}

/**
 * @param {{system:string, history?:{role:'user'|'assistant',text:string}[], parts:object[], signal?:AbortSignal}} o
 * @returns {Promise<string>} reply text
 */
export async function generate({ system, history = [], parts, signal }) {
  const body = {
    messages: [
      { role: 'system', content: system },
      ...history.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text })),
      { role: 'user', content: parts.map((p) => p.text || '').join('') },
    ],
    stream: false,
    options: { temperature: OLLAMA.temperature, num_predict: OLLAMA.maxOutputTokens },
  };
  const chain = [...new Set([workingModel, getModel(), ...OLLAMA.models.filter((model) => model !== OLLAMA.visionModel)].filter(Boolean))];
  let last = new OllamaError('The AI service is not reachable.', 'network');

  for (const model of chain) {
    for (let attempt = 0; attempt < 2; attempt++) {           // NFR-2.5: one automatic retry
      let out;
      try { out = await callOnce(model, body); }
      catch (e) {
        if (e.name === 'AbortError') throw e;
        last = new OllamaError('No internet connection to the AI service. Check your network and try again.', 'network');
        if (attempt === 0) { await sleep(900); continue; }
        throw last;
      }
      const { res, json } = out;
      if (res.ok) {
        workingModel = model;
        const text = json?.message?.content || '';
        if (text) return text;
        throw new OllamaError('The AI returned an empty answer. Please try again.', 'empty');
      }
      if (res.status === 404) { last = new OllamaError('The AI model is not available. Pull it first with `ollama pull`.'); break; } // next model
      last = explain(res.status, json);
      if ((res.status === 429 || res.status >= 500) && attempt === 0) { await sleep(1200); continue; }
      throw last;
    }
  }
  throw last;
}

/**
 * One entry point for chat and scanning. Server mode: POST /api/ai/generate (key stays on the server).
 * Local mode: call Ollama directly.
 */
export async function askWithMetadata({ system, history = [], parts, lang = 'en', context = null, shareProfile = false, voiceInput = false }) {
  if (backend.serverAiReady()) {
    try {
      const result = await backend.api('/api/ai/generate', { method: 'POST', body: { history, parts, lang, context, shareProfile, voiceInput } });
      return { ...result, text: result.text || '', sources: Array.isArray(result.sources) ? result.sources : [] };
    } catch (e) {
      throw new OllamaError(e.message, e.status === 503 ? 'nokey' : e.status === 429 ? 'quota' : 'server');
    }
  }
  return { text: await generate({ system, history, parts }), sources: [], language: lang, queryType: null, confidence: null };
}

/** Backwards-compatible text-only entry point used by image and document analysis. */
export async function ask(options) {
  const result = await askWithMetadata(options);
  return result.text;
}

/**
 * Analyze an image using the backend's Ollama vision endpoint.
 * Uses /api/medicine/analyze for structured JSON response.
 * Falls back to /api/ai/analyze-image then direct local Ollama if server is not available.
 */
export async function analyzeImage(file, prompt = null, onProgress = () => {}) {
  const { mime, data: base64 } = await prepareVisionImage(file);
  const dataUri = `data:${mime};base64,${base64}`;
  const ollamaPrompt = prompt || 'Identify this medicine package. Return JSON with: medicineName, genericName, dosage, manufacturer, category, uses[], directions[], precautions[], warnings[], sideEffects[], interactions[], storage, confidence (0-100). Only return valid JSON.';
  const prescriptionPrompt = /documentType|prescription|medicines\s*\[/i.test(ollamaPrompt);

  // A structured answer can fail even when the label text is readable. Ask the
  // same vision model for a literal transcription so the scanner can still help.
  const transcribeLabel = async () => {
    // The shared scanner prompt classifies both packages and prescriptions.
    // Keep OCR instructions valid for either kind of image; a prescription-only
    // prompt caused medicine-package labels to be transcribed as empty.
    const textPrompt = 'Perform literal OCR transcription; do not identify, summarize, or advise. Read the medicine package or prescription text directly from the pixels. For a package, transcribe every legible line containing the brand, generic ingredient, strength, dosage form, and manufacturer exactly as printed. For a prescription, transcribe each medicine line and its written directions in order. Preserve spelling, numbers, units, and line breaks; do not expand abbreviations or guess. Mark only unreadable words [unclear]. Ignore patient and clinician identity details. Return only the transcription. Return an empty response only when no medicine package or prescription is visible.';
    const transcribe = async (image, mime) => {
      if (backend.serverAiReady()) {
        const response = await backend.api('/api/medicine/ocr', { method: 'POST', body: { image: `data:${mime};base64,${image}`, prompt: textPrompt } });
        return cleanOcrText(response?.text);
      }
      const out = await generateLocalVision({ image, prompt: textPrompt, options: { temperature: 0, num_predict: 512 } });
      return cleanOcrText(out.text);
    };
    let text = '';
    try { text = await transcribe(base64, mime); }
    catch (error) { console.warn('[Scanner] First OCR pass unavailable:', error.message); }

    // A full-frame pass often loses small print after the vision model resizes
    // the image. Use overlapping, enlarged views when the transcript is blank,
    // short, or uncertain. Stop as soon as a medicine line is readable.
    let bestText = text;
    const focusedViews = isUsefulMedicineOcr(bestText) ? [] : await prepareFocusedMedicineImages(file);
    for (const [index, view] of focusedViews.entries()) {
      if (isUsefulMedicineOcr(bestText)) break;
      onProgress({ stage: 'focused', view: index + 1, total: focusedViews.length });
      try {
        const candidate = await transcribe(view.data, view.mime);
        if (medicineOcrScore(candidate) > medicineOcrScore(bestText)) bestText = candidate;
      } catch (error) { console.warn('[Scanner] Focused medicine OCR pass unavailable:', error.message); }
    }
    text = bestText;
    console.log('[Scanner] OCR transcription received:', Boolean(text));
    return text;
  };
  const withTranscriptionWhenUnclear = async (reply) => {
    if (!/\bmedicineName\b/i.test(ollamaPrompt)) return reply;
    // Package scans must always have an independent literal OCR pass; otherwise
    // a confident hallucination from the vision model could bypass verification.
    try {
      const ocrText = await transcribeLabel();
      if (ocrText) return { ...(typeof reply === 'object' ? reply : { text: String(reply || '') }), ocrText };
    } catch (error) {
      console.warn('[Scanner] Label transcription unavailable:', error.message);
    }
    return reply;
  };

  // Backend server mode: proxy through the server (keeps key out of browser)
  if (backend.serverAiReady()) {
    // Try /api/medicine/analyze first (structured JSON)
    try {
      console.log('[Scanner] Calling /api/medicine/analyze');
      const out = await backend.api('/api/medicine/analyze', {
        method: 'POST',
        body: { image: dataUri, prompt: ollamaPrompt }
      });
      console.log('[Scanner] AI response received:', Boolean(out?.text || out));
      return await withTranscriptionWhenUnclear(out);
    } catch (e) {
      console.warn('[Scanner] /api/medicine/analyze failed, trying /api/ai/analyze-image:', e.message);
      // Fallback to legacy endpoint
      try {
        const out = await backend.api('/api/ai/analyze-image', {
          method: 'POST',
          body: { image: dataUri, prompt: ollamaPrompt }
        });
        console.log('[Scanner] AI response received:', Boolean(out?.text || out));
        return await withTranscriptionWhenUnclear(out);
      } catch (e2) {
        throw new OllamaError(e2.message, e2.status === 503 ? 'nokey' : e2.status === 429 ? 'quota' : 'server');
      }
    }
  }

  // Local fallback: call Ollama directly using /api/generate with images array
  const endpoint = getEndpoint();
  if (!endpoint.startsWith('http://localhost') && !endpoint.startsWith('http://127.0.0.1')) {
    throw new OllamaError('Local image analysis requires Ollama running on localhost.', 'network');
  }

  try {
    const out = await generateLocalVision({ image: base64, prompt: ollamaPrompt, options: { temperature: prescriptionPrompt ? 0 : 0.1, num_predict: prescriptionPrompt ? 1536 : 768 } });
    console.log('[Scanner] AI response received:', Boolean(out.text));
    return withTranscriptionWhenUnclear(out);
  } catch (e) {
    throw new OllamaError(e.message, 'server');
  }
}

/** Independent literal transcription used to verify medicine names from a prescription image. */
export async function transcribePrescription(file) {
  const { mime, data } = await prepareVisionImage(file);
  const image = `data:${mime};base64,${data}`;
  const prompts = [
    'Transcribe only the prescription medicine lines. Copy the name, strength, form, quantity, and written Sig literally. Ignore patient and clinic details. Do not infer, correct spelling, normalize, or advise. Mark only unreadable words [unclear]. Return only those lines.',
    'Read the medicine lines again. Copy readable words, numbers, units, and abbreviations literally; mark only unreadable parts [unclear]. Ignore patient/provider details. Return only those lines.',
  ];
  let lastError;
  for (const prompt of prompts) {
    try {
      let rawText = '';
      if (backend.serverAiReady()) {
        const response = await backend.api('/api/medicine/ocr', { method: 'POST', body: { image, prompt } });
        rawText = response?.text || '';
      } else {
        const response = await generateLocalVision({ image: data, prompt, options: { temperature: 0, num_predict: 512 } });
        rawText = response.text;
      }
      const transcription = cleanOcrText(rawText);
      console.log('[Scanner] OCR transcription received:', Boolean(transcription));
      if (transcription) return transcription;
    } catch (error) {
      lastError = error;
      console.warn('[Scanner] Prescription OCR attempt failed:', error.message);
    }
  }
  if (lastError) throw lastError;
  return '';
}

// Scanner flows can inspect one upload in multiple passes (classification, OCR,
// then package analysis). Reuse the original bytes for the lifetime of that
// File object so a second FileReader read cannot abort the rest of the scan.
const preparedFileData = new WeakMap();

/** Enlarge small labels and improve contrast locally before sending them to the vision model. */
async function prepareVisionImage(file) {
  let original = preparedFileData.get(file);
  if (!original) {
    original = await fileToBase64(file);
    preparedFileData.set(file, original);
  }
  if (!file.type?.startsWith('image/') || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original;
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { return original; }
  try {
    const largestSide = Math.max(bitmap.width, bitmap.height);
    // Preserve more label detail than the previous 1536px cap. Resizing large
    // phone photos that aggressively made small strength text disappear.
    const scale = Math.min(3, 2048 / largestSide);
    if (scale > 1.02 || largestSide > 2048) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return original;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const exposure = sampleExposure(bitmap);
      context.filter = exposure < 72 ? 'brightness(1.24) contrast(1.16)' : exposure > 225 ? 'brightness(0.92) contrast(1.12)' : 'contrast(1.08)';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
      if (data && data.length * 0.75 <= 5 * 1024 * 1024) return { mime: 'image/jpeg', data };
    }
  } catch (error) {
    console.warn('[Scanner] Image enhancement skipped:', error.message);
  } finally { bitmap.close?.(); }
  return original;
}

function sampleExposure(bitmap) {
  try {
    const sample = document.createElement('canvas');
    sample.width = 48; sample.height = 48;
    const context = sample.getContext('2d', { willReadFrequently: true });
    if (!context) return 128;
    context.drawImage(bitmap, 0, 0, sample.width, sample.height);
    const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
    let total = 0;
    for (let i = 0; i < pixels.length; i += 4) total += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    return total / (pixels.length / 4);
  } catch { return 128; }
}

function medicineOcrScore(text) {
  if (!text) return 0;
  const characters = (text.match(/[a-z0-9]/gi) || []).length;
  const lines = text.split(/\r?\n/).filter(Boolean).length;
  const units = (text.match(/\b(?:mg|mcg|g|ml|tablet|tablets|capsule|capsules)\b/gi) || []).length;
  const uncertain = (text.match(/\[(?:unclear|illegible|unreadable)\]/gi) || []).length;
  return Math.min(characters, 100) + Math.min(lines, 5) * 3 + Math.min(units, 3) * 8 - uncertain * 20;
}

function isUsefulMedicineOcr(text) {
  if (!text || /\[(?:unclear|illegible|unreadable)\]/i.test(text)) return false;
  const characters = (text.match(/[a-z0-9]/gi) || []).length;
  const hasStrength = /\b\d+(?:\.\d+)?\s*(?:mg|mcg|μg|µg|g|ml)\b/i.test(text);
  return characters >= 20 || (characters >= 12 && hasStrength);
}

/** Create enlarged, overlapping text regions for a conservative OCR retry. */
async function prepareFocusedMedicineImages(file) {
  if (!file.type?.startsWith('image/') || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return [];
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { return null; }
  try {
    const w = bitmap.width; const h = bitmap.height;
    const exposure = sampleExposure(bitmap);
    const portrait = h > w * 1.15;
    const regions = portrait
      ? [
        { x: 0, y: 0, w, h: Math.round(h * 0.6) },
        { x: 0, y: Math.round(h * 0.4), w, h: Math.round(h * 0.6) },
      ]
      : [
        { x: Math.round(w * 0.16), y: Math.round(h * 0.14), w: Math.round(w * 0.68), h: Math.round(h * 0.72) },
        { x: Math.round(w * 0.06), y: Math.round(h * 0.26), w: Math.round(w * 0.88), h: Math.round(h * 0.48) },
      ];
    return regions.map((region) => {
      const scale = Math.min(3, 2048 / Math.max(region.w, region.h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(region.w * scale));
      canvas.height = Math.max(1, Math.round(region.h * scale));
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.filter = exposure < 72 ? 'brightness(1.24) contrast(1.16)' : 'contrast(1.1)';
      context.drawImage(bitmap, region.x, region.y, region.w, region.h, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
      return encoded && encoded.length * 0.75 <= 5 * 1024 * 1024 ? { mime: 'image/jpeg', data: encoded } : null;
    }).filter(Boolean);
  } catch (error) {
    console.warn('[Scanner] Focused image crop skipped:', error.message);
    return [];
  } finally { bitmap.close?.(); }
}
