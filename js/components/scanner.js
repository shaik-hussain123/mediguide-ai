/**
 * @file Image scanner + prescription analyser pages. Files are validated client-side (§8.3), kept in
 * memory only (nothing is stored; only a metadata log), and sent to local AI after consent.
 */
import { $, escapeHtml as h, renderRichText, validateFile, fileToBase64, showToast } from '../utils/helpers.js';
import * as store from '../utils/storage.js';
import * as audit from '../utils/audit.js';
import * as ollamaService from '../services/ollama.js';
import { askConsent } from './consent.js';
import { search, getAll } from '../data/medicineDB.js';
import { parsePrescription, timesForFrequency } from '../utils/rxParser.js';
import { t, currentLang, LANGS } from '../i18n.js';
import { KEYS, SYSTEM_PROMPT } from '../config.js';
import { parseScanResult, cleanScanResult } from '../utils/scannerResult.js';

const note = () => `<div class="msg-disclaimer"><i class="fas fa-circle-info" aria-hidden="true"></i> ${h(t('disclaimer'))}</div>`;
const spinner = (t) => `<div class="scan-working" role="status"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> ${h(t)}</div>`;
const errorBox = (t) => `<div class="result-error" role="alert"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> ${h(t)}</div>`;

function logScan(kind, file) {
  const list = store.get(KEYS.scans, []);
  list.push({ t: new Date().toISOString(), kind, type: file.type, kb: Math.round(file.size / 1024) });   // metadata only, never the file
  store.set(KEYS.scans, list.slice(-100));
  audit.log('scan', kind);
}

/** Shared drop-zone behaviour. Returns {get(): File|null}. */
function uploader({ zone, browse, input, preview, kinds }) {
  let file = null;
  let url = null;
  const set = (f) => {
    const v = validateFile(f, kinds);
    if (!v.ok) { showToast(v.error, 'error'); input.value = ''; return; }
    if (url) URL.revokeObjectURL(url);
    file = f; url = URL.createObjectURL(f);
    preview.style.display = 'block';
    preview.innerHTML = v.kind === 'pdf'
      ? `<div class="file-chip"><i class="fas fa-file-pdf" aria-hidden="true"></i> ${h(f.name)}</div>`
      : `<img class="scan-img" src="${url}" alt="Preview of ${h(f.name)}" />`;
    preview.insertAdjacentHTML('beforeend', '<button type="button" class="btn-secondary scan-remove" aria-label="Remove selected image">Remove image</button>');
    preview.querySelector('.scan-remove').addEventListener('click', (event) => {
      event.stopPropagation();
      if (url) URL.revokeObjectURL(url);
      file = null; url = null; input.value = ''; preview.replaceChildren(); preview.style.display = 'none';
    });
  };
  zone.addEventListener('click', () => input.click());
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  browse.addEventListener('click', (e) => { e.stopPropagation(); input.click(); });
  input.addEventListener('change', () => input.files[0] && set(input.files[0]));
  input.addEventListener('cancel', () => { /* Keep the current selection when the picker is dismissed. */ });
  ['dragenter', 'dragover'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.remove('drag'); }));
  zone.addEventListener('drop', (e) => e.dataTransfer.files[0] && set(e.dataTransfer.files[0]));
  return { get: () => file };
}

async function ready() {
  if (!(await askConsent())) { showToast('Consent is needed to analyse files with local AI.', 'warn'); return false; }
  if (!ollamaService.ollamaAvailable()) { showToast('The AI assistant is not set up yet. Please ensure Ollama is running.', 'warn'); return false; }
  return true;
}

async function askOllama(file, prompt) {
  const { mime, data } = await fileToBase64(file);
  const lang = currentLang();
  return ollamaService.ask({ system: `${SYSTEM_PROMPT}\nReply in ${LANGS[lang].aiName}.`, parts: [{ text: prompt }, { inline_data: { mime_type: mime, data } }], lang });
}

/**
 * Analyze an image via backend Ollama proxy (vision-capable model).
 * Falls back to direct local Ollama if no server.
 */
async function analyzeImage(file, prompt) {
  return ollamaService.analyzeImage(file, prompt);
}

// Both prescription entry points share one verified result for identical image
// bytes. This prevents separate model samples from showing conflicting answers.
const prescriptionImageCache = new Map();
async function analyzePrescriptionImage(file) {
  let key = `${file.name}:${file.size}:${file.lastModified}`;
  if (file.arrayBuffer && globalThis.crypto?.subtle) {
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      key = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    } catch { /* Use file metadata when browser hashing is unavailable. */ }
  }
  if (prescriptionImageCache.has(key)) return prescriptionImageCache.get(key);

  const pending = (async () => {
    const reply = await analyzeImage(file, RX_PROMPT);
    const rawAiText = rawScannerResponse(reply);
    console.log('[Scanner] AI response received:', Boolean(rawAiText));
    const rows = rowsFromAiJson(reply);
    const type = responseDocumentType(reply);
    const aiConfidence = prescriptionAiConfidence(reply);
    // For uncertain documents, OCR can still recover a prescription the
    // structured model response failed to classify or parse.
    const evidence = type === 'medicine_package' ? '' : await ollamaService.transcribePrescription(file).catch(() => '');
    console.log('[Scanner] OCR evidence received:', Boolean(evidence));
    const detected = shouldShowPrescriptionResult(type, rows, evidence, aiConfidence);
    const checkedRows = rows?.length ? verifyPrescriptionRows(rows, evidence) : null;
    if (!checkedRows?.length) {
      const confidence = Math.min(25, aiConfidence ?? 0);
      console.log('[Scanner] Confidence:', confidence);
      console.log('[Scanner] Verification status:', 'UNVERIFIED — no medicine row was readable');
      console.log('[Scanner] Matching evidence:', {
        ocrConfidence: 0, databaseMatch: false, nameMatch: false, strengthMatch: false, directionsMatch: false,
      });
      console.log('[Scanner] Final confidence calculation:', {
        formula: 'AI-only or unreadable result capped at 25%', confidence, verificationStatus: 'UNVERIFIED',
      });
    }
    for (const row of checkedRows || []) {
      const confidence = row.confidenceScore;
      console.log('[Scanner] Confidence:', confidence);
      console.log('[Scanner] Verification status:', row.verificationStatus);
      console.log('[Scanner] Matching evidence:', {
        ocrConfidence: row.ocrConfidenceScore,
        databaseMatch: row.databaseMatch,
        nameMatch: row.ocrNameConfirmed,
        strengthMatch: row.strengthMatch,
        directionsMatch: row.directionsMatch,
      });
      console.log('[Scanner] Final confidence calculation:', {
        formula: row.verificationStatus === 'VERIFIED' ? 'exact OCR name + database + strength + directions'
          : row.databaseMatch && row.ocrNameConfirmed ? 'OCR + database match; remaining evidence capped at 75%'
            : row.ocrNameConfirmed ? 'OCR-only evidence cap (75%)' : 'AI-only evidence cap (25%)',
        confidence: row.confidenceScore,
        verificationStatus: row.verificationStatus,
      });
    }
    return { detected, rows: checkedRows, evidence, aiConfidence, rawAiText };
  })();
  prescriptionImageCache.set(key, pending);
  if (prescriptionImageCache.size > 4) prescriptionImageCache.delete(prescriptionImageCache.keys().next().value);
  try {
    const rows = await pending;
    prescriptionImageCache.set(key, rows);
    return rows;
  } catch (error) {
    prescriptionImageCache.delete(key);
    throw error;
  }
}

/* ------------------------------- Scanner ------------------------------- */
// Enhanced structured prompt for medicine identification
const SCAN_PROMPT = `You are a medical AI assistant. Analyze this medicine image and return a JSON object with the following structure:
{
  "medicineName": "",
  "genericName": "",
  "dosage": "",
  "manufacturer": "",
  "category": "",
  "uses": [],
  "directions": [],
  "precautions": [],
  "warnings": [],
  "sideEffects": [],
  "interactions": [],
  "storage": "",
  "confidence": 0
}

Rules:
1. Only identify medicines you can clearly read on the packaging/label
2. If unsure, set confidence low (0-30) and medicineName to "unclear"
3. For uses/directions/precautions/warnings/sideEffects/interactions: return arrays of strings
4. Confidence: 0-100 (100 = absolutely certain, 0 = cannot identify)
5. Return ONLY valid JSON, no markdown, no extra text`;

function initScanner() {
  const up = uploader({ zone: $('#scanDropZone'), browse: $('#scanBrowseBtn'), input: $('#scanFileInput'), preview: $('#scanPreview'), kinds: ['image'] });
  $('#scanUploadBtn').addEventListener('click', async (e) => {
    const file = up.get();
    if (!file) return showToast('Choose a medicine image first.', 'warn');
    if (!(await ready())) return;
    const btn = e.currentTarget; btn.disabled = true;
    $('#scanResult').innerHTML = spinner('Uploading image…');
    try {
      // Detect prescription lines first, so handwritten and printed prescriptions
      // work in the Image Scanner as well as the Prescription tab.
      $('#scanResult').innerHTML = spinner('Checking for prescription lines…');
      const prescriptionResult = await analyzePrescriptionImage(file);
      if (prescriptionResult.detected) {
        const prescriptionRows = prescriptionResult.rows;
        if (!prescriptionRows?.length) {
          $('#scanResult').innerHTML = renderImagePrescriptionResult(null, prescriptionResult.evidence, prescriptionResult.aiConfidence, prescriptionResult.rawAiText);
          logScan('prescription', file);
          return;
        }
        logScan('prescription', file);
        lastRows = prescriptionRows;
        $('#scanResult').innerHTML = renderImagePrescriptionResult(prescriptionRows, prescriptionResult.evidence, prescriptionResult.aiConfidence, prescriptionResult.rawAiText);
        return;
      }

      $('#scanResult').innerHTML = spinner('Checking the medicine label…');
      const reply = await analyzeImage(file, SCAN_PROMPT);
      const parsed = parseScanResult(reply);
      const text = parsed.text;
      // Reuse the OCR transcript gathered by the first document-classification
      // pass if the package-analysis request's second OCR response is unusable.
      const ocrText = String(reply?.ocrText || prescriptionResult.evidence || '').trim();
      const rawAiText = rawScannerResponse(reply);
      console.log('[Scanner] AI response received:', Boolean(rawAiText));
      console.log('[Scanner] OCR evidence received:', Boolean(ocrText));
      logScan('scan', file);

      // Only present database entries whose printed name is actually visible in
      // the transcription. OCR is a possible match, never a confirmed identity.
      const ocrMatches = ocrText ? getAll().filter((medicine) => {
        const visible = ocrText.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
        return [medicine.name, medicine.generic].filter(Boolean).some((label) => {
          const normalized = String(label).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
          return normalized.length >= 4 && (` ${visible} `).includes(` ${normalized} `);
        });
      }).slice(0, 3) : [];

      // Parse JSON response
      let result = parsed.result;
      if (!result) {
        // Keep compatibility with the original NAME: reply while never dumping malformed JSON into the UI.
        const name = (String(text).match(/^NAME:\s*(.+)$/im) || [])[1] || '';
        if (name && !/unclear/i.test(name)) {
          const check = verifyMedicineImageResult({ medicineName: name, confidence: null }, ocrText);
          $('#scanResult').innerHTML = renderUnverifiedMedicineSuggestion(check, ocrText, rawAiText);
        } else {
          const check = verifyMedicineImageResult({}, ocrText);
          $('#scanResult').innerHTML = `${renderUnverifiedMedicineSuggestion(check, ocrText, rawAiText)}${ocrMatches.length ? `<div class="scan-matches"><strong>Possible catalog matches — verify manually:</strong>${ocrMatches.map((m) => `<button type="button" class="btn-secondary" data-open="${m.id}">${h(m.name)}</button>`).join('')}</div>` : ''}`;
        }
        return;
      }
      result = cleanScanResult(result);
      if (ocrText) result.ocrText = ocrText;
      result.rawAiResponse = rawAiText;

      const verification = verifyMedicineImageResult(result, ocrText);
      console.log('[Scanner] Medicine image evidence:', {
        ocrConfidence: verification.ocrConfidenceScore,
        databaseMatch: verification.databaseMatch,
        nameMatch: verification.nameMatch,
        strengthMatch: verification.strengthMatch,
        strengthConflict: verification.strengthConflict,
        verificationStatus: verification.verificationStatus,
        confidence: verification.confidenceScore,
      });
      console.log('[Scanner] Final confidence calculation:', {
        formula: verification.verificationStatus === 'VERIFIED' ? 'exact OCR name + database record + strength' : verification.strengthConflict ? 'conflicting OCR strengths; UNVERIFIED cap (25%)' : 'OCR/database evidence cap',
        confidence: verification.confidenceScore,
        verificationStatus: verification.verificationStatus,
      });
      if (verification.verificationStatus !== 'VERIFIED') {
        $('#scanResult').innerHTML = renderUnverifiedMedicineSuggestion(verification, ocrText, rawAiText);
        return;
      }

      // Display structured result
      result.medicineName = verification.med.name;
      result.genericName = verification.med.generic;
      result.manufacturer = verification.med.mfg;
      result.dosage = `${verification.med.mg} ${verification.med.unit || 'mg'}`;
      result.category = verification.med.category;
      const confidence = verification.confidenceScore;
      const confidenceClass = confidence >= 70 ? 'high' : confidence >= 40 ? 'medium' : 'low';
      const confidenceLabel = confidence >= 70 ? 'High' : confidence >= 40 ? 'Medium' : 'Low';

      // Search for matches in local database
      const hits = [verification.med];

      // Build detailed result HTML
      const sections = [
        { label: 'Uses', items: result.uses || [] },
        { label: 'Directions', items: result.directions || [] },
        { label: 'Precautions', items: result.precautions || [] },
        { label: 'Warnings', items: result.warnings || [] },
        { label: 'Side Effects', items: result.sideEffects || [] },
        { label: 'Interactions', items: result.interactions || [] },
      ].filter(s => s.items.length > 0);

      $('#scanResult').innerHTML = `
        <div class="scan-found">
          ${confidence < 30 ? '<p class="scan-low-confidence" role="status">We could not read the medicine name clearly. Try a sharper close-up photo with the label in focus, or confirm the package with a pharmacist.</p>' : ''}
          <div class="scan-header">
            <div class="scan-name"><i class="fas fa-magnifying-glass-chart" aria-hidden="true"></i> ${h(result.medicineName || 'Unknown')}</div>
            <div class="scan-meta">
              ${result.genericName ? `<span class="scan-generic"><i class="fas fa-pills" aria-hidden="true"></i> Generic: ${h(result.genericName)}</span>` : ''}
              ${result.dosage ? `<span class="scan-dosage"><i class="fas fa-weight-hanging" aria-hidden="true"></i> ${h(result.dosage)}</span>` : ''}
              ${result.manufacturer ? `<span class="scan-mfg"><i class="fas fa-industry" aria-hidden="true"></i> ${h(result.manufacturer)}</span>` : ''}
              ${result.category ? `<span class="scan-category"><i class="fas fa-tag" aria-hidden="true"></i> ${h(result.category)}</span>` : ''}
            </div>
            <div class="scan-confidence ${confidenceClass}">
              <i class="fas fa-chart-line" aria-hidden="true"></i> Confidence: ${confidence}% (${confidenceLabel})
            </div>
          </div>

          ${ocrText ? `<div class="scan-section scan-ocr"><strong>Text read from label:</strong><p>${h(ocrText)}</p></div>` : ''}
          ${renderVerifiedImageEvidence(verification, ocrText, rawAiText)}

          ${sections.length > 0 || result.storage ? `<details class="scan-ai-generated"><summary>AI-generated product details — unverified</summary><p>These details were generated by AI. They were not verified against the package or a drug reference. Do not use them to decide a dose, treatment, interaction, or safety question.</p>${result.storage ? `<div class="scan-storage"><strong>AI storage suggestion:</strong> ${h(result.storage)}</div>` : ''}${sections.map(s => `
            <div class="scan-section">
              <strong>${h(s.label)}:</strong>
              <ul>${s.items.map(item => `<li>${h(item)}</li>`).join('')}</ul>
            </div>
          `).join('')}</details>` : ''}

          ${hits.length ? `<div class="scan-matches"><strong>Possible matches in our database:</strong>${hits.map((m) => `<button type="button" class="btn-secondary" data-open="${m.id}">${h(m.name)}</button>`).join('')}</div>` : ''}

          <div class="scan-actions">
            <button type="button" class="btn-primary" data-save-scan>
              <i class="fas fa-save" aria-hidden="true"></i> Save to History
            </button>
            <button type="button" class="btn-secondary" data-export-json>
              <i class="fas fa-file-code" aria-hidden="true"></i> Export JSON
            </button>
            <button type="button" class="btn-secondary" data-export-pdf>
              <i class="fas fa-file-pdf" aria-hidden="true"></i> Export PDF
            </button>
          </div>

          ${note()}
        </div>
      `;

      // Store result for export/save
      window.lastScanResult = { result, file, timestamp: new Date().toISOString() };

    } catch (err) {
      $('#scanResult').innerHTML = `${errorBox(err.message)}<button type="button" class="btn-secondary" data-scan-retry>Retry scan</button>`;
      $('#scanResult [data-scan-retry]').addEventListener('click', () => btn.click());
    } finally { btn.disabled = false; }
  });
}

/* ----------------------------- Prescription ----------------------------- */
const RX_PROMPT = `Classify the image before extracting text. Return ONLY valid JSON, no markdown, in this shape:
{"documentType":"prescription","confidence":0,"medicines":[{"name":"","strength":"","frequency":"","duration":"","confidence":0}],"notes":""}
Set documentType to exactly one value: "prescription", "medicine_package", or "other". Use "medicine_package" for a medicine box, blister, bottle, or product label; use "prescription" only for a clinician's prescription document with medication instructions; use "other" for all other images. Do not let the example value determine the classification. For a prescription, support old, handwritten, printed, veterinary, and nonstandard forms for people or animals without assuming the patient type. Locate the Rx/medication area and transcribe only visible medicine lines in their original order. Copy the medicine name and any strength, frequency, and duration literally as written. Preserve abbreviations and units; do not expand abbreviations, normalize a dose, infer a familiar medicine, or combine a brand and generic name into one string. Give each medicine and the document an image-reading confidence from 0 to 100 based only on legibility. Never invent a medicine, strength, frequency, duration, or confidence. If the image is clearly a prescription but the writing cannot be read, return one row with name "[unclear]" and the other fields empty. Ignore patient names, addresses, phone numbers, and facility details. For a medicine package or other image, set medicines to []. Keep notes empty. Do not suggest any change to a dose.`;

let lastRows = [];

/** Parse the model's JSON reply into table rows. Returns null if it is not usable JSON. */
export function rowsFromAiJson(text) {
  try {
    const data = parsePrescriptionAiJson(text);
    const documentType = String(data?.documentType || '').trim().toLowerCase();
    if (['medicine_package', 'package', 'other', 'not_prescription'].includes(documentType)) return null;
    const list = data?.medicines;
    if (!Array.isArray(list) || !list.length) return null;
    const responseConfidence = cleanConfidence(data.confidence);
    const catalog = getAll();
    const rows = list.slice(0, 20).map((m) => {
      const originalName = collapseRepeatedNameToken(cleanPrescriptionField(m?.name));
      const strengthText = cleanPrescriptionField(m?.strength);
      const frequency = cleanPrescriptionField(m?.frequency);
      let duration = cleanPrescriptionField(m?.duration || m?.days);
      if (/^\d{1,3}$/.test(duration) && m?.duration == null) duration = `${duration} days`;
      let aiName = originalName;
      const normalizedName = normalizePrescriptionText(originalName);
      const med = catalog.find((item) => {
        const brand = normalizePrescriptionText(item.name);
        const generic = normalizePrescriptionText(item.generic || '');
        const joined = `${brand} ${generic}`.trim();
        return normalizedName && (normalizedName === brand || normalizedName === generic ||
          (generic && (normalizedName === joined || normalizedName.replace(/\s+/g, '') === joined.replace(/\s+/g, ''))));
      }) || null;
      // Some vision models concatenate a catalogue brand and generic name. Keep the
      // visible medicine label once, and show the generic separately in the table.
      const joinedName = `${normalizePrescriptionText(med?.name || '')} ${normalizePrescriptionText(med?.generic || '')}`.trim();
      if (med && (normalizedName === joinedName || normalizedName.replace(/\s+/g, '') === joinedName.replace(/\s+/g, ''))) aiName = med.name;
      const strengthMatch = strengthText.match(/(\d+(?:\.\d+)?)\s*(mg|g|mcg|μg|µg|iu|ml)?\b/i);
      const strength = strengthMatch ? Number(strengthMatch[1]) : null;
      const unit = strengthMatch ? (strengthMatch[2] || '').toLowerCase().replace(/[μµ]/g, 'u') : '';
      const raw = [originalName, strengthText, frequency, duration].filter(Boolean).join(' · ');
      return {
        raw, aiName: aiName || '[unclear]', evidenceName: aiName || originalName,
        med, strength, strengthUnit: unit, strengthMatches: med && strength != null && unit === (med.unit || 'mg').toLowerCase() ? Number(med.mg) === strength : null,
        frequency, duration, aiConfidence: cleanConfidence(m?.confidence) ?? responseConfidence,
      };
    }).filter((row) => row.evidenceName || row.strength != null || row.frequency || row.duration);
    const seen = new Set();
    const uniqueRows = rows.filter((row) => {
      const key = [row.evidenceName, row.strength, row.strengthUnit, row.frequency, row.duration].map(normalizePrescriptionText).join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return uniqueRows.length ? uniqueRows : null;
  } catch { return null; }
}

function parsePrescriptionAiJson(value) {
  if (value && typeof value === 'object' && Array.isArray(value.medicines)) return value;
  const source = typeof value === 'string' ? value : String(value?.text || value?.rawAnalysis || '');
  const fenced = source.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  for (const candidate of [fenced, source]) {
    if (!candidate) continue;
    try { return JSON.parse(candidate.trim()); } catch { /* model may add a short preamble */ }
    const start = candidate.indexOf('{'); const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { return JSON.parse(candidate.slice(start, end + 1)); } catch { /* try the next representation */ }
    }
  }
  return null;
}

function responseDocumentType(value) {
  const type = String(parsePrescriptionAiJson(value)?.documentType || '').trim().toLowerCase();
  if (type.includes('prescription')) return 'prescription';
  return ['medicine_package', 'other'].includes(type) ? type : '';
}

export function hasPrescriptionMarkers(text) {
  return /\b(?:prescription|rx\s*(?:no\.?|number|#)?|sig|dispense|refill|prescriber)\b/i.test(String(text || ''));
}

// Surface uncertain OCR as a prescription result so users can inspect the
// extracted text instead of silently losing it in the medicine-label flow.
export function shouldShowPrescriptionResult(type, rows, evidence, confidence) {
  if (type === 'prescription' || Boolean(rows?.length) || hasPrescriptionMarkers(evidence)) return true;
  const score = cleanConfidence(confidence);
  return type !== 'medicine_package' && Boolean(String(evidence || '').trim()) && (score == null || score < 40);
}

function cleanPrescriptionField(value) {
  const field = String(value ?? '').replace(/\s+/g, ' ').trim();
  return /^(?:—|-|unknown|unclear|n\/?a|null)$/i.test(field) ? '' : field;
}

function cleanConfidence(value) {
  if (value === '' || value == null || !Number.isFinite(Number(value))) return null;
  return Math.max(0, Math.min(100, Math.round(Number(value))));
}

function rawScannerResponse(value) {
  if (typeof value === 'string') return value;
  return value?.text || value?.rawAnalysis || JSON.stringify(value ?? '');
}

function prescriptionAiConfidence(reply) {
  const parsed = parsePrescriptionAiJson(reply);
  return cleanConfidence(parsed?.confidence);
}

function normalizePrescriptionText(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function collapseRepeatedNameToken(value) {
  return String(value || '').replace(/\b([a-z][a-z-]{3,})\1(?=\s|$)/ig, '$1');
}

function prescriptionNameTokens(name) {
  const genericWords = new Set([
    'oral', 'tablet', 'tablets', 'tab', 'tabs', 'capsule', 'capsules', 'cap', 'caps', 'syrup', 'injection',
    'hydrochloride', 'hcl', 'sodium', 'potassium', 'sulfate', 'sulphate', 'phosphate', 'acetate', 'maleate',
  ]);
  return normalizePrescriptionText(name).split(' ').filter((token) => /[a-z]/i.test(token) && !genericWords.has(token));
}

function partialTokenMatch(expected, visible) {
  if (expected === visible) return true;
  if (Math.min(expected.length, visible.length) >= 5) {
    const shorter = expected.length <= visible.length ? expected : visible;
    const longer = expected.length > visible.length ? expected : visible;
    if (longer.startsWith(shorter) && shorter.length / longer.length >= 0.75) return true;
  }
  const maxErrors = expected.length >= 10 && visible.length >= 7 ? 3 : expected.length >= 9 && visible.length >= 7 ? 2 : 1;
  if (Math.min(expected.length, visible.length) < 7 || Math.abs(expected.length - visible.length) > maxErrors) return false;
  let i = 0; let j = 0; let edits = 0;
  while (i < expected.length && j < visible.length) {
    if (expected[i] === visible[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > maxErrors) return false;
    if (expected.length > visible.length) i += 1;
    else if (visible.length > expected.length) j += 1;
    else { i += 1; j += 1; }
  }
  return edits + (expected.length - i) + (visible.length - j) <= maxErrors;
}

function prescriptionNameEvidence(name, lines) {
  const tokens = prescriptionNameTokens(name);
  if (!tokens.length) return { status: 'unmatched', line: null };
  const candidates = lines.map((line) => {
    const visible = line.text.split(' ');
    const exactPhrase = (` ${line.text} `).includes(` ${normalizePrescriptionText(name)} `);
    const matched = tokens.filter((token) => visible.some((value) => value === token));
    let cursor = 0;
    const ordered = tokens.every((token) => {
      const index = visible.indexOf(token, cursor);
      if (index < 0) return false;
      cursor = index + 1;
      return true;
    });
    const partial = tokens.filter((token) => !matched.includes(token)
      && visible.some((value) => partialTokenMatch(token, value)));
    const ratio = (matched.length + partial.length) / tokens.length;
    const full = exactPhrase || (matched.length === tokens.length && ordered);
    const partialEnough = !full && ratio >= 0.5 && [...matched, ...partial].some((token) => token.length >= 5);
    return { line, full, partial: partialEnough, score: ratio };
  }).filter((candidate) => candidate.full || candidate.partial).sort((a, b) => Number(b.full) - Number(a.full) || b.score - a.score);
  if (!candidates.length) return { status: 'unmatched', line: null };
  return { status: candidates[0].full ? 'exact' : 'partial', line: candidates[0].line };
}

function strengthIsVisible(row, line) {
  if (!line) return false;
  const strength = row.strength == null ? '' : String(row.strength).replace(/\.0+$/, '');
  const normalizedUnit = String(row.strengthUnit || '').toLowerCase().replace(/[μµ]/g, 'u');
  const unit = normalizedUnit === 'ug' ? '(?:mcg|[μµ]?g)' : normalizedUnit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (strength) {
    const unitPattern = unit || '(?:mg|g|mcg|[μµ]?g|iu|ml)';
    return new RegExp(`\\b${strength}\\s*${unitPattern}\\b`, 'i').test(line.raw);
  }
  return false;
}

/**
 * Classify each AI row independently. Directions do not determine whether a
 * medicine is retained; unconfirmed directions are withheld and warned about.
 */
export function verifyPrescriptionRows(rows, evidence) {
  const lines = String(evidence || '').split(/\r?\n/)
    .map((raw) => ({ raw, text: normalizePrescriptionText(raw) })).filter((line) => line.text);
  const checked = [];
  for (const row of rows) {
    const name = row.aiName && !/^\[(?:unclear|unknown)\]$/i.test(row.aiName) ? row.aiName : '';
    const nameEvidence = name ? prescriptionNameEvidence(name, lines) : { status: 'unmatched', line: null };
    const exactName = nameEvidence.status === 'exact';
    const ocrConfidenceScore = exactName ? 95 : nameEvidence.status === 'partial' ? 55 : 0;
    const catalogRecord = row.med;
    const databaseMatch = Boolean(catalogRecord?.name && catalogRecord?.mfg
      && Number.isFinite(Number(catalogRecord.mg)) && Number(catalogRecord.mg) > 0);
    const matchedStrength = nameEvidence.line?.raw.match(/\b(\d+(?:\.\d+)?)\s*(mg|g|mcg|μg|µg|iu|ml)\b/i);
    const ocrStrength = matchedStrength ? Number(matchedStrength[1]) : null;
    const ocrStrengthUnit = matchedStrength ? normalizeStrengthUnit(matchedStrength[2]) : '';
    const aiStrengthMatchesOcr = row.strength == null || (matchedStrength && strengthIsVisible(row, nameEvidence.line));
    const strengthVerified = exactName && databaseMatch && ocrStrength != null && aiStrengthMatchesOcr
      && ocrStrength === Number(catalogRecord.mg)
      && ocrStrengthUnit === normalizeStrengthUnit(catalogRecord.unit || 'mg');
    const aiStrengthMismatch = Boolean(row.strength != null && matchedStrength && !strengthIsVisible(row, nameEvidence.line));
    const directionsVerified = Boolean(nameEvidence.line && row.frequency
      && (` ${nameEvidence.line.text} `).includes(` ${normalizePrescriptionText(row.frequency)} `)
      && (!row.duration || (` ${nameEvidence.line.text} `).includes(` ${normalizePrescriptionText(row.duration)} `)));
    const warnings = [];
    if (!lines.length) warnings.push('OCR text could not be read; verify the medicine and strength manually.');
    else if (nameEvidence.status === 'partial') warnings.push('Medicine name only partially matches OCR; verify it against the original image.');
    else if (nameEvidence.status === 'unmatched') warnings.push('Medicine name was not confirmed by OCR; verify it against the original image.');
    if ((row.strength != null || matchedStrength) && !strengthVerified) warnings.push('Strength could not be verified from the image.');
    if (aiStrengthMismatch) warnings.push('The AI-read strength differs from the visible OCR text.');
    if (!directionsVerified) warnings.push('Directions could not be verified from the image.');
    const confidenceVerified = row.aiConfidence != null && row.aiConfidence >= 90;
    if (!confidenceVerified) warnings.push('AI reading confidence is below 90%; the medicine cannot be marked verified.');
    if (!databaseMatch) warnings.push('No complete medicine record was found in the database.');

    // Never promote the vision model's candidate by itself. Catalog presence,
    // exact OCR name evidence and strength evidence are independent gates.
    let verificationStatus = 'UNVERIFIED';
    let confidenceScore = Math.min(25, row.aiConfidence ?? 18);
    if (databaseMatch && exactName) {
      if (strengthVerified && directionsVerified && confidenceVerified) {
        verificationStatus = 'VERIFIED';
        confidenceScore = 95;
      } else {
        verificationStatus = 'LIKELY';
        confidenceScore = 75;
      }
    } else if (databaseMatch && nameEvidence.status === 'partial') {
      verificationStatus = 'POSSIBLE';
      confidenceScore = 50;
    }
    const verificationDetails = verificationStatus === 'VERIFIED' ? 'OCR name, catalog record, strength, and directions match'
      : verificationStatus === 'LIKELY' ? 'OCR name and catalog record match; strength, directions, or confidence are uncertain'
        : verificationStatus === 'POSSIBLE' ? 'Partial OCR name match; verify manually'
          : exactName && !databaseMatch ? 'OCR text matches the name, but no complete database record exists; identity remains unverified'
            : 'AI suggestion could not be confirmed by OCR and database';
    checked.push({
      ...row,
      strength: row.strength ?? (exactName && matchedStrength ? ocrStrength : null),
      strengthUnit: row.strengthUnit || (exactName && matchedStrength ? ocrStrengthUnit : ''),
      frequency: directionsVerified ? row.frequency : '',
      duration: directionsVerified ? row.duration : '',
      nameVerified: exactName && databaseMatch,
      ocrNameConfirmed: exactName,
      ocrConfidenceScore,
      databaseMatch,
      strengthVerified,
      strengthMatch: strengthVerified,
      directionsVerified,
      directionsMatch: directionsVerified,
      directionsUnverified: !directionsVerified,
      confidenceScore,
      verificationStatus,
      verificationDetails,
      warnings,
    });
  }
  return checked.length ? checked : null;
}

function normalizeStrengthUnit(value) {
  const unit = String(value || '').toLowerCase().replace(/[μµ]/g, 'u');
  return ({ mcg: 'ug', 'µg': 'ug', iu: 'iu', ml: 'ml', g: 'g' })[unit] || unit || 'mg';
}

/** Independently gate medicine-package results before any name is shown as identified. */
export function verifyMedicineImageResult(result, ocrText = '') {
  const aiName = String(result?.medicineName || '').trim();
  const aiGeneric = String(result?.genericName || '').trim();
  const norm = (value) => normalizePrescriptionText(value);
  const catalog = getAll();
  const med = catalog.find((item) => [item.name, item.generic].some((label) =>
    label && [aiName, aiGeneric].some((candidate) => norm(label) === norm(candidate)))) || null;
  const databaseMatch = Boolean(med?.name && med?.mfg && Number.isFinite(Number(med.mg)) && Number(med.mg) > 0);
  const lines = String(ocrText || '').split(/\r?\n/).map(norm).filter(Boolean);
  const databaseNameMatch = Boolean(databaseMatch && [med.name, med.generic].filter(Boolean).some((label) => {
    const needle = norm(label);
    return needle.length >= 4 && lines.some((line) => (` ${line} `).includes(` ${needle} `));
  }));
  const ocrNameMatch = databaseNameMatch || Boolean(!med && [aiName, aiGeneric].filter(Boolean).some((label) => {
    const needle = norm(label);
    return needle.length >= 4 && lines.some((line) => (` ${line} `).includes(` ${needle} `));
  }));
  const ocrConfidenceScore = databaseNameMatch ? 95 : ocrNameMatch ? 75 : 0;
  const unit = normalizeStrengthUnit(med?.unit || 'mg');
  const unitPattern = unit === 'ug' ? '(?:mcg|[μµ]?g)' : unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const strengthPattern = med ? new RegExp(`\\b${Number(med.mg)}\\s*${unitPattern}\\b`, 'i') : null;
  const ocrStrengthMatch = Boolean(strengthPattern && lines.some((line) => strengthPattern.test(line)));
  const aiStrengthText = `${result?.dosage || ''} ${result?.strength || ''}`;
  const aiStrengthMatch = Boolean(strengthPattern && strengthPattern.test(aiStrengthText));
  const labelNames = [med?.name, med?.generic].filter(Boolean).map(norm);
  const strengthConflict = Boolean(databaseMatch && lines.some((line) => {
    if (!labelNames.some((label) => label.length >= 4 && (` ${line} `).includes(` ${label} `))) return false;
    const printed = line.match(/\b(\d+(?:\.\d+)?)\s*(mg|g|mcg|μg|µg|iu|ml)\b/i);
    return printed && (Number(printed[1]) !== Number(med.mg) || normalizeStrengthUnit(printed[2]) !== normalizeStrengthUnit(med.unit || 'mg'));
  }));
  const strengthMatch = databaseMatch && databaseNameMatch && ocrStrengthMatch && aiStrengthMatch && !strengthConflict;
  const aiConfidence = cleanConfidence(result?.confidence) ?? 0;
  const directionSignature = (value) => {
    const text = norm(Array.isArray(value) ? value.join(' ') : value);
    const patterns = [
      /every\s+\d+(?:\s+to\s+\d+)?\s+hours?/, /once\s+(?:a\s+day|daily)/,
      /twice\s+(?:a\s+day|daily)/, /three\s+times\s+(?:a\s+day|daily)/,
      /once\s+(?:a\s+week|weekly)/, /after\s+food/, /before\s+(?:food|breakfast)/,
      /if\s+needed/, /as\s+prescribed/,
    ];
    return patterns.map((pattern) => text.match(pattern)?.[0]).filter(Boolean);
  };
  const ocrDirections = directionSignature(ocrText);
  const aiDirections = directionSignature(result?.directions);
  const catalogDirections = directionSignature(`${med?.frequency || ''} ${med?.dose || ''}`);
  const sharesDirection = (a, b) => a.some((token) => b.includes(token));
  // A product is only VERIFIED when visible directions agree with both the AI
  // transcription and the curated catalog record. An AI-only direction is not
  // evidence and cannot promote an identification.
  const directionsMatch = Boolean(
    strengthMatch && ocrDirections.length && aiDirections.length && catalogDirections.length
    && sharesDirection(ocrDirections, aiDirections) && sharesDirection(ocrDirections, catalogDirections)
  );
  const verificationStatus = strengthMatch && directionsMatch && aiConfidence >= 90 ? 'VERIFIED'
    : databaseNameMatch && !strengthConflict ? 'LIKELY' : 'UNVERIFIED';
  const confidenceScore = verificationStatus === 'VERIFIED' ? 95
    : verificationStatus === 'LIKELY' ? 75 : verificationStatus === 'POSSIBLE' ? 50 : Math.min(25, aiConfidence || 18);
  return {
    aiName, med, databaseMatch, nameMatch: ocrNameMatch, ocrConfidenceScore: strengthConflict ? 45 : ocrConfidenceScore, strengthMatch, strengthConflict, directionsMatch,
    verificationStatus, confidenceScore,
    reason: verificationStatus === 'VERIFIED' ? 'OCR name, catalog record, strength, and directions are confirmed.'
      : strengthConflict ? 'OCR contains conflicting strengths for this medicine; identity cannot be safely confirmed.'
        : verificationStatus === 'LIKELY' ? 'OCR name and catalog record match, but strength, directions, or confidence is insufficient for verification.'
        : 'AI suggestion could not be confirmed by OCR and a complete database record.',
  };
}

function renderVerifiedImageEvidence(check, ocrText, rawAiText) {
  return `<section class="rx-image-evidence" aria-label="Medicine image verification evidence"><h4>Verification evidence</h4>
    <dl class="rx-scan-evidence"><div><dt>OCR extracted text</dt><dd><pre>${h(ocrText || 'Unavailable')}</pre></dd></div>
    <div><dt>AI detected</dt><dd>${h(check.aiName || 'Unavailable')}</dd></div>
    <div><dt>OCR confidence</dt><dd>${check.ocrConfidenceScore}% (exact-name heuristic; Ollama provides no calibrated score)</dd></div>
    <div><dt>Database match</dt><dd>${check.databaseMatch ? 'YES' : 'NO'}</dd></div><div><dt>Name match</dt><dd>${check.nameMatch ? 'YES' : 'NO'}</dd></div>
    <div><dt>Strength match</dt><dd>${check.strengthMatch ? 'YES' : 'NO'}</dd></div><div><dt>Directions match</dt><dd>${check.directionsMatch ? 'YES' : 'NO'}</dd></div><div><dt>Strength conflict</dt><dd>${check.strengthConflict ? 'YES' : 'NO'}</dd></div>
    <div><dt>Verification status</dt><dd>${h(check.verificationStatus)}</dd></div><div><dt>Confidence calculation</dt><dd>Exact OCR name + database record + matching strength + matching directions + AI confidence ≥90% = ${check.confidenceScore}%</dd></div>
    <div><dt>Verification reason</dt><dd>${h(check.reason)}</dd></div></dl>${renderRawAiEvidence(rawAiText)}</section>`;
}

function renderRawAiEvidence(rawAiText) {
  return `<details class="scan-raw-ai"><summary>Raw AI response (unverified)</summary><pre>${h(rawAiText || 'Unavailable')}</pre></details>`;
}

function renderUnverifiedMedicineSuggestion(check, ocrText, rawAiText = '') {
  const title = check.verificationStatus === 'LIKELY' ? 'Possible Medicine' : 'Possible Medicine Suggestion';
  return `<div class="scan-found"><div class="scan-name">Unable to safely identify medicine</div>
    <p role="status">${title}: <strong>${h(check.aiName || 'No medicine name read')}</strong></p>
    <dl class="rx-scan-summary"><div><dt>Verification</dt><dd>${h(check.verificationStatus)}</dd></div><div><dt>Confidence</dt><dd>${check.confidenceScore}%${check.verificationStatus === 'UNVERIFIED' ? ' (capped; unverified)' : ''}</dd></div><div><dt>OCR confidence</dt><dd>${check.ocrConfidenceScore}% (name-match heuristic)</dd></div><div><dt>Database match</dt><dd>${check.databaseMatch ? 'YES' : 'NO'}</dd></div><div><dt>Name match</dt><dd>${check.nameMatch ? 'YES' : 'NO'}</dd></div><div><dt>Strength match</dt><dd>${check.strengthMatch ? 'YES' : 'NO'}</dd></div></dl>
    <section class="rx-image-evidence" aria-label="Medicine image matching evidence"><h4>Verification evidence</h4><dl class="rx-scan-evidence"><div><dt>OCR extracted text</dt><dd><pre>${h(ocrText || 'Unavailable')}</pre></dd></div><div><dt>OCR confidence</dt><dd>${check.ocrConfidenceScore}% (name-match heuristic; model score unavailable)</dd></div><div><dt>AI detected</dt><dd>${h(check.aiName || 'None')}</dd></div><div><dt>Database match</dt><dd>${check.databaseMatch ? 'YES' : 'NO'}</dd></div><div><dt>Name match</dt><dd>${check.nameMatch ? 'YES' : 'NO'}</dd></div><div><dt>Strength match</dt><dd>${check.strengthMatch ? 'YES' : 'NO'}</dd></div><div><dt>Strength conflict</dt><dd>${check.strengthConflict ? 'YES' : 'NO'}</dd></div><div><dt>Directions match</dt><dd>${check.directionsMatch ? 'YES' : 'NO'}</dd></div><div><dt>Final verification</dt><dd>${h(check.verificationStatus)}</dd></div><div><dt>Reason</dt><dd>${h(check.reason)}</dd></div></dl>${renderRawAiEvidence(rawAiText)}</section>
    <p class="scan-low-confidence" role="status">${h(check.reason)} Please verify the package manually or upload a clearer image.</p>${note()}</div>`;
}

function findOcrCatalogMatches(evidence) {
  const lines = String(evidence || '').split(/\r?\n/)
    .map((raw) => ({ raw, text: normalizePrescriptionText(raw) })).filter((line) => line.text);
  if (!lines.length) return [];
  const strengthMatch = String(evidence).match(/\b(\d+(?:\.\d+)?)\s*(mg|g|mcg|μg|µg|iu|ml)\b/i);
  const visibleStrength = strengthMatch ? Number(strengthMatch[1]) : null;
  const visibleUnit = strengthMatch ? normalizeStrengthUnit(strengthMatch[2]) : null;
  return getAll().map((medicine) => {
    const evidenceStatus = [medicine.name, medicine.generic].filter(Boolean).map((label) =>
      prescriptionNameEvidence(label, lines).status).sort((a, b) => ({ exact: 0, partial: 1, unmatched: 2 }[a] - { exact: 0, partial: 1, unmatched: 2 }[b]))[0];
    if (evidenceStatus === 'unmatched') return null;
    // A visible strength conflict disqualifies a catalog suggestion; it must
    // never be silently resolved in favor of the catalog.
    if (visibleStrength != null && Number(medicine.mg) !== visibleStrength) return null;
    if (visibleUnit && normalizeStrengthUnit(medicine.unit || 'mg') !== visibleUnit) return null;
    if (!medicine.name || !medicine.mfg || !(Number(medicine.mg) > 0)) return null;
    return { medicine, evidenceStatus };
  }).filter(Boolean)
    .sort((a, b) => ({ exact: 0, partial: 1 }[a.evidenceStatus] - { exact: 0, partial: 1 }[b.evidenceStatus]))
    .filter(({ medicine }, index, all) => all.findIndex((item) => item.medicine.name === medicine.name) === index)
    .slice(0, 3);
}

export function renderImagePrescriptionResult(rows, evidence = '', aiConfidence = null, rawAiText = '') {
  if (!rows?.length) {
    lastRows = [];
    const ocrMatches = findOcrCatalogMatches(evidence);
    const ocrConfidence = ocrMatches.length ? (ocrMatches[0].evidenceStatus === 'exact' ? 75 : 55) : 0;
    return `<div class="scan-found"><div class="scan-name"><i class="fas fa-file-prescription" aria-hidden="true"></i> Unable to safely identify medicine</div>
    <dl class="rx-scan-summary"><div><dt>Medicine</dt><dd>Not confirmed</dd></div><div><dt>AI confidence</dt><dd>${aiConfidence == null ? 'Unavailable' : `${Math.min(25, aiConfidence)}% (capped; unverified)`}</dd></div><div><dt>OCR confidence</dt><dd>${ocrConfidence}% (${ocrMatches.length ? `${ocrMatches[0].evidenceStatus === 'exact' ? 'exact' : 'near'} catalog-name text match; heuristic, not calibrated` : evidence ? 'no exact or near catalog-name match' : 'no readable name evidence'})</dd></div><div><dt>Database match</dt><dd>No confirmed match</dd></div>
      <div><dt>Verification</dt><dd>UNVERIFIED</dd></div></dl>
    ${ocrMatches.length ? `<section class="scan-matches" aria-label="Possible medicine matches"><strong>Possible OCR name matches — verify manually:</strong><ul>${ocrMatches.map(({ medicine, evidenceStatus }) => `<li>${evidenceStatus === 'partial' ? 'Possible spelling match: ' : ''}${h(medicine.generic || medicine.name)}${medicine.name !== medicine.generic ? ` — ${h(medicine.name)}` : ''} (${h(medicine.mg)} ${h(medicine.unit || 'mg')})</li>`).join('')}</ul><p>These are text matches only. The medicine and directions are not confirmed.</p></section>` : ''}
    ${evidence ? `<section class="rx-image-evidence" aria-label="Unverified text read from prescription"><h4><i class="fas fa-file-lines" aria-hidden="true"></i> OCR Text — verify against the original</h4><pre>${h(evidence)}</pre><p>Check the OCR text against the original prescription and verify the medicine manually.</p></section>` : '<p class="scan-low-confidence" role="status">No readable medicine text was returned. Retake the photo with the medicine lines in focus, good lighting, and no glare, or enter the text manually in the Prescription tab.</p>'}${renderRawAiEvidence(rawAiText)}
    <p class="warn-text"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> No medicine has been identified. Verify the original prescription with a pharmacist. Do not use this analysis to decide what medicine or dose to take.</p>
    <p class="alt-note">Do not use this analysis to decide what medicine or dose to take.</p>${note()}</div>`;
  }
  return `<div class="scan-found"><div class="scan-name"><i class="fas fa-file-prescription" aria-hidden="true"></i> Prescription detected</div>
    ${renderRxTable(rows, { source: 'image', evidence })}${renderRawAiEvidence(rawAiText)}</div>`;
}

function renderRxTable(rows, { source = 'typed', evidence = '' } = {}) {
  if (!rows.length) return `<div class="no-results"><i class="fas fa-file-circle-question" aria-hidden="true"></i><strong>No medicines recognised.</strong><span>Try typing each line like “Dolo 650 mg twice daily for 5 days”.</span></div>`;
  lastRows = rows;
  const body = rows.map((r, i) => {
    const warn = [];
    if (r.med?.rx) warn.push('<span class="rx-chip">Rx</span> Prescription medicine');
    if (r.strengthMatches === false && (source !== 'image' || (r.ocrNameConfirmed && r.databaseMatch))) {
      const strengthUnit = r.strengthUnit || String(r.raw).match(/\d+(?:\.\d+)?\s*(mg|mcg|iu|ml)\b/i)?.[1] || 'mg';
      warn.push(`<span class="warn-text"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> Written ${h(r.strength)} ${h(strengthUnit)} differs from the matched catalogue entry (${h(r.med.mg)} ${h(r.med.unit || 'mg')}). Confirm the prescription with your pharmacist.</span>`);
    }
    if (r.warnings?.length) warn.push(...r.warnings.map((message) => `<span class="warn-text"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> ${h(message)}</span>`));
    else if (r.directionsUnverified) warn.push('<span class="warn-text"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> Directions could not be verified from the image.</span>');
    if (!r.med) warn.push('<span class="warn-text">Not found in our database</span>');
    const aiName = r.aiName || r.med?.name || r.raw;
    const isConfirmed = source !== 'image' || r.verificationStatus === 'VERIFIED';
    const exactCatalogName = isConfirmed && r.med && aiName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === r.med.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const medicineLabel = source !== 'image' ? 'Medicine' : r.verificationStatus === 'VERIFIED' ? 'Verified medicine'
      : r.verificationStatus === 'LIKELY' ? 'Likely medicine' : r.verificationStatus === 'POSSIBLE' ? 'Possible medicine' : 'Possible Medicine Suggestion';
    const evidencePanel = source === 'image' ? `<tr class="rx-evidence-row"><td colspan="8"><details><summary>Matching evidence and verification reasons</summary><dl class="rx-scan-evidence">
      <div><dt>OCR extracted text</dt><dd><pre>${h(evidence || 'Unavailable')}</pre></dd></div><div><dt>AI detected</dt><dd>${h(aiName || 'None')}</dd></div>
      <div><dt>OCR confidence</dt><dd>${r.ocrConfidenceScore}% (name-match heuristic; model score unavailable)</dd></div><div><dt>Database match</dt><dd>${r.databaseMatch ? 'YES' : 'NO'}</dd></div><div><dt>Name match</dt><dd>${r.ocrNameConfirmed ? 'YES' : r.verificationStatus === 'POSSIBLE' ? 'PARTIAL' : 'NO'}</dd></div>
      <div><dt>Strength match</dt><dd>${r.strengthMatch ? 'YES' : 'NO'}</dd></div><div><dt>Directions match</dt><dd>${r.directionsMatch ? 'YES' : 'NO'}</dd></div>
      <div><dt>Final verification</dt><dd>${h(r.verificationStatus)}</dd></div><div><dt>Reason</dt><dd>${h(r.verificationDetails)}</dd></div></dl></details></td></tr>` : '';
    return `<tr>
      <th scope="row"><small>${medicineLabel}</small>${exactCatalogName ? `<button type="button" class="link-btn" data-open="${r.med.id}">${h(aiName)}</button>` : `<span>${h(aiName)}</span>`}${r.med?.generic && r.med.generic.toLowerCase() !== aiName.toLowerCase() ? `<small>Catalog record: ${h(r.med.name)} · ${h(r.med.generic)}</small>` : ''}</th>
      <td>${r.strength != null ? `${h(r.strength)} ${h(r.strengthUnit || '')}`.trim() : 'Unclear'}</td><td>${h(r.frequency || '—')}</td><td>${h(r.duration || '—')}</td>
      <td>${source === 'image' ? `${r.confidenceScore}%${r.aiConfidence == null ? '' : ` · ${r.aiConfidence}% AI`}` : '—'}</td>
      <td>${source === 'image' ? `${h(r.verificationStatus || 'LOW')} — ${h(r.verificationDetails || 'Manual verification needed')}` : 'Typed text'}</td><td>${warn.join('<br>') || '—'}</td>
      <td>${source !== 'image' && (r.med || r.frequency) ? `<button type="button" class="btn-secondary" data-remind-row="${i}"><i class="fas fa-bell" aria-hidden="true"></i> ${h(t('remindMe'))}</button>` : '—'}</td></tr>${evidencePanel}`;
  }).join('');
  return `<div class="table-wrap" tabindex="0"><table class="rx-table"><caption class="sr-only">Medicines found in the prescription text</caption>
    <thead><tr><th scope="col">${source === 'image' ? 'Medicine / suggestion' : 'Medicine Name'}</th><th scope="col">Strength</th><th scope="col">How often</th><th scope="col">Duration</th><th scope="col">Confidence</th><th scope="col">Verification Status</th><th scope="col">Warnings</th><th scope="col"></th></tr></thead>
    <tbody>${body}</tbody></table></div>
    <p class="alt-note">${source === 'image' ? 'AI suggestions are not confirmed prescriptions. Check every medicine and direction against the original.' : 'Read from the text you typed.'} Never change a prescribed medicine or dose based on this table.</p>${note()}`;
}

function initPrescription() {
  const up = uploader({ zone: $('#rxDropZone'), browse: $('#rxBrowseBtn'), input: $('#rxFileInput'), preview: $('#rxPreview'), kinds: ['image', 'pdf'] });
  $('#rxAnalyzeBtn').addEventListener('click', () => {                                    // local, offline
    const text = $('#rxTextInput').value.trim().slice(0, 4000);
    if (!text) return showToast('Type or paste the prescription text first.', 'warn');
    $('#rxResult').innerHTML = renderRxTable(parsePrescription(text, getAll()));
    audit.log('rx_text_analyzed');
  });
  $('#rxUploadBtn').addEventListener('click', async (e) => {
    const file = up.get();
    if (!file) return showToast('Choose a prescription image or PDF first.', 'warn');
    if (!(await ready())) return;
    const btn = e.currentTarget; btn.disabled = true;
    $('#rxResult').innerHTML = spinner('Reading the prescription…');
    try {
      logScan('prescription', file);
      const { rows, evidence, aiConfidence, rawAiText } = await analyzePrescriptionImage(file);
      $('#rxResult').innerHTML = renderImagePrescriptionResult(rows, evidence, aiConfidence, rawAiText);
    } catch (err) { $('#rxResult').innerHTML = errorBox(err.message); } finally { btn.disabled = false; }
  });
}

export function initScanners() {
  initScanner();
  initPrescription();
  // buttons inside results ask the app to open a medicine
  for (const id of ['#scanResult', '#rxResult']) {
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('[data-open]');
      if (b) document.dispatchEvent(new CustomEvent('mg:open-medicine', { detail: Number(b.dataset.open) }));
      const rm = e.target.closest('[data-remind-row]');
      if (rm) {
        const r = lastRows[Number(rm.dataset.remindRow)];
        const days = (r.duration || '').match(/^(\d+) (day|week|month)/);
        const mult = days ? { day: 1, week: 7, month: 30 }[days[2]] : 0;
        document.dispatchEvent(new CustomEvent('mg:add-reminder', { detail: {
          medicine: r.med?.name || r.raw.split(/\s+/).slice(0, 2).join(' '), dose: r.strength != null ? `${r.strength} ${r.med?.unit || 'mg'}` : '',
          times: timesForFrequency(r.frequency), days: days ? Number(days[1]) * mult : '' } }));
      }

      // Scan action buttons
      if (e.target.closest('[data-save-scan]')) {
        saveScanToHistory();
      }
      if (e.target.closest('[data-export-json]')) {
        exportScanJSON();
      }
      if (e.target.closest('[data-export-pdf]')) {
        exportScanPDF();
      }
    });
  }
}

async function saveScanToHistory() {
  const scanData = window.lastScanResult;
  if (!scanData) return showToast('No scan data to save', 'warn');

  try {
    const user = (await import('./auth.js')).currentUser();
    const userId = user?.id || 'guest';

    // Store in localStorage
    const history = JSON.parse(localStorage.getItem('mediguide_scan_history') || '[]');
    history.unshift({
      id: Date.now().toString(),
      userId,
      medicineName: scanData.result.medicineName,
      genericName: scanData.result.genericName,
      dosage: scanData.result.dosage,
      manufacturer: scanData.result.manufacturer,
      category: scanData.result.category,
      confidence: scanData.result.confidence,
      imageName: scanData.file.name,
      timestamp: scanData.timestamp,
      aiProvider: 'ollama',
      analysisTime: 0 // Could be calculated
    });
    // Keep last 100 scans
    localStorage.setItem('mediguide_scan_history', JSON.stringify(history.slice(0, 100)));

    showToast('Scan saved to history!', 'success');
  } catch (err) {
    showToast('Failed to save scan: ' + err.message, 'error');
  }
}

function exportScanJSON() {
  const scanData = window.lastScanResult;
  if (!scanData) return showToast('No scan data to export', 'warn');

  const exportData = {
    scan: scanData.result,
    metadata: {
      timestamp: scanData.timestamp,
      imageName: scanData.file.name,
      imageSize: scanData.file.size,
      imageType: scanData.file.type
    }
  };

  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `medicine-scan-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('JSON exported!', 'success');
}

async function exportScanPDF() {
  const scanData = window.lastScanResult;
  if (!scanData) return showToast('No scan data to export', 'warn');

  try {
    // Dynamic import of jsPDF
    const { jsPDF } = await import('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/+esm');
    const doc = new jsPDF();

    const r = scanData.result;
    let y = 20;
    doc.setFontSize(20);
    doc.text('MediGuide AI - Medicine Scan Report', 20, y);
    y += 10;
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date(scanData.timestamp).toLocaleString()}`, 20, y);
    doc.text(`Image: ${scanData.file.name} (${(scanData.file.size/1024).toFixed(1)} KB)`, 20, y + 5);
    y += 15;

    doc.setFontSize(14);
    doc.text('Medicine Details', 20, y);
    y += 8;

    const fields = [
      ['Medicine Name', r.medicineName],
      ['Generic Name', r.genericName],
      ['Dosage', r.dosage],
      ['Manufacturer', r.manufacturer],
      ['Category', r.category],
      ['Confidence', `${r.confidence}%`],
      ['Storage', r.storage]
    ];

    doc.setFontSize(11);
    fields.forEach(([label, value]) => {
      if (value) {
        doc.setFont(undefined, 'bold');
        doc.text(`${label}:`, 20, y);
        doc.setFont(undefined, 'normal');
        doc.text(String(value), 70, y);
        y += 7;
      }
    });

    const sections = [
      ['Uses', r.uses],
      ['Directions', r.directions],
      ['Precautions', r.precautions],
      ['Warnings', r.warnings],
      ['Side Effects', r.sideEffects],
      ['Interactions', r.interactions]
    ];

    sections.forEach(([label, items]) => {
      if (items?.length) {
        if (y > 250) { doc.addPage(); y = 20; }
        doc.setFont(undefined, 'bold');
        doc.setFontSize(12);
        doc.text(label, 20, y);
        y += 7;
        doc.setFont(undefined, 'normal');
        doc.setFontSize(10);
        items.forEach(item => {
          if (y > 270) { doc.addPage(); y = 20; }
          doc.text(`- ${item}`, 25, y);
          y += 6;
        });
        y += 3;
      }
    });

    doc.save(`medicine-scan-${Date.now()}.pdf`);
    showToast('PDF exported!', 'success');
  } catch (err) {
    showToast('PDF export failed: ' + err.message, 'error');
  }
}
