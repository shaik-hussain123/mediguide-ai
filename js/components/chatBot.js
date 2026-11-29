/**
 * @file MediChat: multimodal local AI chatbot (FR-7.1–7.12). Text, image, audio and video input,
 * typing indicator, safe formatted replies, 50-record history, disclaimer on every AI reply.
 */
import { $, escapeHtml as h, renderRichText, validateFile, fileToBase64, showToast, formatDate } from '../utils/helpers.js';
import * as store from '../utils/storage.js';
import * as audit from '../utils/audit.js';
import * as ollamaService from '../services/ollama.js';
import * as backend from '../services/backend.js';
import * as chatHistory from '../services/chatHistory.js';
import { getTrustedSources } from '../services/healthSources.js';
import { classifyHealthQuery, detectHealthLanguage } from '../services/healthAssistant.js';
import { findRelevantMedicines } from '../data/medicineDB.js';
import { askConsent, sharesProfile } from './consent.js';
import { currentUser } from './auth.js';
import { getPrefs } from './settings.js';
import { speak, stopSpeaking, startDictation, isVoiceMode, getVoiceSupport } from '../services/voice.js';
import { t, currentLang, onLangChange, LANGS } from '../i18n.js';
import { KEYS, LIMITS, OLLAMA, SYSTEM_PROMPT } from '../config.js';

const el = {};
let records = [];          // [{user, bot, hasImage, attachment, timestamp}]  (SRS §7.3 + attachment kind)
let attachment = null;     // {file, kind, url}
let busy = false;
let context = null;        // medicine currently on screen

export const setContext = (med) => { context = med ? { ...med } : null; };

const welcome = () => `**${t('welcomeTitle')}**
- ${t('welcome1')}
- ${t('welcome2')}
- ${t('welcome3')}`;

function scroll() { el.msgs.scrollTop = el.msgs.scrollHeight; }
const time = (iso) => `<time datetime="${h(iso)}">${h(formatDate(iso))}</time>`;
const TRUSTED_SOURCE_DOMAINS = ['who.int', 'cdc.gov', 'medlineplus.gov', 'nhs.uk', 'fda.gov', 'cdsco.gov.in', 'nih.gov', 'mayoclinic.org', 'ncbi.nlm.nih.gov'];
function safeSourceHref(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && TRUSTED_SOURCE_DOMAINS.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)) ? url.href : '';
  } catch { return ''; }
}

function mediaHtml(kind, url) {
  if (kind === 'image') return `<img class="msg-media" src="${url}" alt="Image you attached" />`;
  if (kind === 'audio') return `<audio class="msg-media" controls src="${url}"></audio>`;
  if (kind === 'video') return `<video class="msg-media" controls src="${url}"></video>`;
  return '';
}

function addUser(text, att, iso, id = '', language = currentLang()) {
  const node = document.createElement('div');
  node.className = 'msg user';
  node.lang = language;
  if (id) node.dataset.chatId = id;
  const media = att?.url ? mediaHtml(att.kind, att.url)
    : att ? `<div class="msg-attached"><i class="fas fa-paperclip" aria-hidden="true"></i> ${h(att.kind || 'file')} attached</div>` : '';   // restored from history
  node.innerHTML = `<div class="msg-body">${media}${text ? `<div class="msg-text"><p>${h(text)}</p></div>` : ''}${time(iso)}</div>`;
  el.msgs.appendChild(node); scroll();
}

function sourceCards(sources = []) {
  if (!sources.length) return '';
  return `<div class="chat-sources" aria-label="Trusted health references"><strong>Related trusted sources</strong><div>${sources.slice(0, 8).map((source) => {
    const url = safeSourceHref(source.url);
    if (!url) return '';
    return `<a class="chat-source-card" href="${h(url)}" target="_blank" rel="noopener noreferrer"><span>${h(source.name)}</span><strong>${h(source.title || source.name)}</strong><small>${source.publicationDate ? `Published ${h(source.publicationDate)} · ` : ''}Source confidence ${h(source.confidence ?? 90)}%</small></a>`;
  }).join('')}</div></div>`;
}

function addBot(text, { iso = new Date().toISOString(), error = false, plain = false, sources = [], language = currentLang(), queryType = '' } = {}) {
  const node = document.createElement('div');
  node.className = `msg bot${error ? ' error' : ''}`;
  if (!error) node.lang = language;
  if (!error) { node.dataset.language = language; node.dataset.queryType = queryType; }
  node.innerHTML = `<div class="msg-avatar" aria-hidden="true"><i class="fas ${error ? 'fa-triangle-exclamation' : 'fa-robot'}"></i></div>
    <div class="msg-body"><div class="msg-text">${plain ? `<p>${h(text)}</p>` : renderRichText(text)}</div>
    ${error ? '' : `<div class="msg-disclaimer"><i class="fas fa-circle-info" aria-hidden="true"></i> ${h(t('disclaimer'))}</div>`}
    ${error ? '' : `${sourceCards(sources)}<div class="chat-message-actions">${time(iso)}<button type="button" class="speak-btn" data-play aria-label="Play answer aloud" title="Play"><i class="fas fa-play" aria-hidden="true"></i></button><button type="button" class="speak-btn" data-pause aria-label="Pause speech" title="Pause"><i class="fas fa-pause" aria-hidden="true"></i></button><button type="button" class="speak-btn" data-stop aria-label="Stop speech" title="Stop"><i class="fas fa-stop" aria-hidden="true"></i></button><button type="button" class="speak-btn" data-copy aria-label="Copy answer" title="Copy"><i class="fas fa-copy" aria-hidden="true"></i></button></div>`}</div>`;
  el.msgs.appendChild(node); scroll();
  return node;
}

function showTyping(on) {
  $('#typingIndicator')?.remove();
  if (!on) return;
  const n = document.createElement('div');
  n.id = 'typingIndicator'; n.className = 'msg bot typing'; n.setAttribute('role', 'status'); n.setAttribute('aria-label', 'MediChat is typing');
  n.innerHTML = '<div class="msg-avatar" aria-hidden="true"><i class="fas fa-robot"></i></div><div class="msg-body"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>';
  el.msgs.appendChild(n); scroll();
}

function renderAll() {
  el.msgs.innerHTML = '';
  addBot(welcome(), { iso: new Date().toISOString() });
  records.forEach((r) => { addUser(r.user, r.hasImage ? { kind: r.attachment || 'image' } : null, r.timestamp, r.id, r.language); addBot(r.bot, { iso: r.timestamp, sources: r.sources, language: r.language, queryType: r.queryType }); });
  renderHistoryList();
}

function renderHistoryList() {
  const list = $('#chatHistoryList');
  if (!list) return;
  $('#chatHistoryCount').textContent = String(records.length);
  list.innerHTML = records.length ? records.slice().reverse().map((record) => `<li><button type="button" data-history-id="${h(record.id || '')}">${h(record.user)}<small>${h(formatDate(record.timestamp))}</small></button></li>`).join('') : '<li class="chat-history-empty">No saved questions yet.</li>';
}

function persist() {
  records = records.slice(-LIMITS.chatHistory);
  if (getPrefs().saveHistory) store.set(KEYS.chat, records);
}

/* ---------------- attachments (FR-7.2–7.4, FR-7.8) ---------------- */
function clearAttachment() {
  if (attachment?.url) URL.revokeObjectURL(attachment.url);
  attachment = null;
  el.preview.style.display = 'none'; el.preview.innerHTML = ''; el.file.value = '';
}

function setAttachment(file) {
  const v = validateFile(file, ['image', 'audio', 'video']);
  if (!v.ok) { showToast(v.error, 'error'); el.file.value = ''; return; }
  clearAttachment();
  attachment = { file, kind: v.kind, url: URL.createObjectURL(file) };
  el.preview.style.display = 'flex';
  el.preview.innerHTML = `${mediaHtml(v.kind, attachment.url).replace('class="msg-media"', 'class="preview-media"')}
    <span class="preview-name">${h(file.name)}</span>
    <button type="button" class="icon-btn" id="removeAttachment" aria-label="Remove attachment"><i class="fas fa-times" aria-hidden="true"></i></button>`;
  $('#removeAttachment').addEventListener('click', clearAttachment);
}

/* ---------------- sending ---------------- */
function profileContext() {
  const u = currentUser();
  if (!u || !sharesProfile()) return '';
  const p = u.profile;
  const bits = [p.age && `age ${p.age}`, p.weight && `weight ${p.weight} kg`, p.conditions && `conditions: ${p.conditions}`, p.allergies && `allergies: ${p.allergies}`].filter(Boolean);
  return bits.length ? `\nThe user chose to share this profile (use it to be more careful, never to diagnose): ${bits.join('; ')}.` : '';
}

function buildSystem(medicineContext = context, language = currentLang(), queryType = 'health-education') {
  const med = medicineContext ? `\nThe user is currently viewing: ${medicineContext.name} (${medicineContext.generic || ''} ${medicineContext.mg} ${medicineContext.unit || 'mg'}, ${medicineContext.category}). Use this context for ambiguous references such as "this medicine". Answer about a different medicine only when the user's current message explicitly names it. Never reuse another medicine's side effects, warnings, dose, or interactions. If you are unsure about this medicine, say so rather than transferring facts from another medicine.` : '';
  return `${SYSTEM_PROMPT}\nThe user request type is ${queryType}. Reply in ${LANGS[language]?.aiName || 'English'}; keep medicine names in their usual English or brand form as well. Do not invent sources, dates, confidence scores, medical facts or doses. If references are not available, say that and keep the answer limited to verified local catalog information.${med}${profileContext()}`;
}

const FALLBACK_COPY = {
  en: 'MediChat is offline right now. The on-device medicine library may still help with this question.',
  hi: 'MediChat अभी उपलब्ध नहीं है। इस प्रश्न के लिए डिवाइस की दवा लाइब्रेरी मदद कर सकती है।',
  ta: 'MediChat இப்போது கிடைக்கவில்லை. இந்தக் கேள்விக்கு சாதனத்தில் உள்ள மருந்து நூலகம் உதவலாம்.',
  bn: 'MediChat এখন উপলভ্য নয়। এই প্রশ্নে ডিভাইসের ওষুধের তথ্যভান্ডার সাহায্য করতে পারে।',
  kn: 'MediChat ಈಗ ಲಭ್ಯವಿಲ್ಲ. ಈ ಪ್ರಶ್ನೆಗೆ ಸಾಧನದಲ್ಲಿರುವ ಔಷಧಿ ಮಾಹಿತಿ ಸಹಾಯ ಮಾಡಬಹುದು.',
  te: 'MediChat ప్రస్తుతం అందుబాటులో లేదు. ఈ ప్రశ్నకు పరికరంలోని మందుల సమాచారం సహాయపడవచ్చు.',
  ml: 'MediChat ഇപ്പോൾ ലഭ്യമല്ല. ഈ ചോദ്യത്തിന് ഉപകരണത്തിലെ മരുന്ന് വിവരങ്ങൾ സഹായിച്ചേക്കാം.',
  mr: 'MediChat सध्या उपलब्ध नाही. या प्रश्नासाठी डिव्हाइसवरील औषध माहिती मदत करू शकते.',
  gu: 'MediChat અત્યારે ઉપલબ્ધ નથી. આ પ્રશ્ન માટે ઉપકરણમાં રહેલી દવાની માહિતી મદદરૂપ થઈ શકે છે.',
};

function localFallback(question, language, queryType, contextName = null) {
  const value = String(question || '').toLowerCase();
  if (/(chest pain|trouble breathing|can't breathe|cannot breathe|overdose|poison|stroke|மார்பு வலி|மூச்சுத் திணறல்|छाती में दर्द|सांस लेने में तकलीफ|ಎದೆ ನೋವು|ಉಸಿರಾಟದ ತೊಂದರೆ|ఛాతీ నొప్పి|శ్వాస తీసుకోవడంలో ఇబ్బంది)/iu.test(value)) {
    const emergency = language === 'hi' ? 'यह आपात स्थिति हो सकती है। अभी 112 पर कॉल करें या नज़दीकी अस्पताल जाएँ।'
      : language === 'kn' ? 'ಇದು ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಾಗಿರಬಹುದು. ಈಗಲೇ 112ಕ್ಕೆ ಕರೆ ಮಾಡಿ ಅಥವಾ ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗೆ ಹೋಗಿ.'
        : 'This may be an emergency. Call 112 now or go to the nearest hospital.';
    return { text: emergency, sources: [] };
  }
  const matches = findRelevantMedicines(question);
  const intro = FALLBACK_COPY[language] || FALLBACK_COPY.en;
  if (matches.length) {
    const items = matches.slice(0, 3).map((medicine) => `**${medicine.name} (${medicine.generic || 'ingredient not listed'})**: ${medicine.description || 'No description is available.'}${medicine.cautions?.length ? ` Caution: ${medicine.cautions.slice(0, 2).join(' ')}` : ''}`).join('\n\n');
    return { text: `${intro}\n\n${items}\n\nThis is general catalogue information, not a diagnosis or personal treatment recommendation. The local catalogue does not replace the product label or a pharmacist.`, sources: [] };
  }

  const previous = records.slice().reverse().find((record) => record.user?.trim().toLowerCase() === value.trim()
    && (record.contextName || null) === contextName && record.bot);
  if (previous) return { text: `${intro}\n\nHere is the saved answer to this same question:\n\n${previous.bot}`, sources: previous.sources || [] };

  const knowledge = /\b(hypertension|high blood pressure)\b/u.test(value)
    ? 'High blood pressure is when the pressure of blood against artery walls stays above the healthy range. It often has no noticeable symptoms, so a measured reading and a clinician’s assessment are needed.'
    : /\b(antibiotic|antibiotics|common cold|viral cold)\b/u.test(value)
      ? 'Antibiotics work against some bacterial infections. They do not treat common colds or other viral illnesses; use a prescribed antibiotic only as directed by the prescriber.'
      : /fever|बुखार|ಜ್ವರ|జ్వరం|காய்ச்சல்|പനി|জ্বর|તાવ/u.test(value)
        ? 'A fever is a rise in body temperature and can have many causes. The cause cannot be determined from a chat; seek medical advice if symptoms are severe, persistent, or worrying.'
        : '';
  if (knowledge) return { text: `${intro}\n\n${knowledge}`, sources: [] };

  const safeNext = language === 'hi' ? 'दवा खोज, सुरक्षा जाँच या डॉक्टर से संपर्क करें। आपातकाल में 112 पर कॉल करें.'
    : language === 'kn' ? 'ಔಷಧಿ ಹುಡುಕಾಟ ಅಥವಾ ಸುರಕ್ಷತಾ ಪರಿಶೀಲನೆ ಬಳಸಿ; ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಲ್ಲಿ 112ಕ್ಕೆ ಕರೆ ಮಾಡಿ.'
      : 'Use medicine search or the safety checker for verified catalogue information. Call 112 for an emergency.';
  return { text: `${intro}\n\n${safeNext}`, sources: [] };
}

export async function send(textOverride, { voiceInput = false } = {}) {
  if (busy) return;
  const text = String(textOverride ?? el.input.value).trim().slice(0, 2000);
  if (!text && !attachment) return;
  const medicineContext = context ? { ...context } : null;
  const contextName = medicineContext?.name || null;
  if (!(await askConsent())) { addBot('Chat needs your consent to send questions to the local AI. You can accept it when asked.', { error: true, plain: true }); return; }

  busy = true; el.send.disabled = true;
  const att = attachment; attachment = null;                                              // keep object URL alive for the bubble
  el.preview.style.display = 'none'; el.preview.innerHTML = ''; el.file.value = '';
  const iso = new Date().toISOString();
  const language = detectHealthLanguage(text, currentLang());
  const queryType = classifyHealthQuery(text);
  const recordId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  addUser(text, att, iso, recordId, language);
  el.input.value = '';
  showTyping(true);

  try {
    const parts = [{ text: text || `Please look at the attached ${att.kind} and tell me what it shows about the medicine.` }];
    if (att) {
      const { mime, data } = await fileToBase64(att.file);
      parts.push({ inline_data: { mime_type: mime, data } });                              // FR-7.5 / FR-7.12
    }
    const relevantRecords = records.filter((record) => (record.contextName || null) === contextName).slice(-OLLAMA.historyTurns);
    const history = relevantRecords.flatMap((r) => [{ role: 'user', text: r.user }, { role: 'model', text: r.bot }]);
    let reply = '';
    let sources = [];
    let confidence = 90;
    let responseLanguage = language;
    let responseType = queryType;
    try {
      if (!ollamaService.ollamaAvailable()) throw new Error('Local AI is not configured.');
      const result = await ollamaService.askWithMetadata({ system: buildSystem(medicineContext, language, queryType), history, parts,
        lang: language, context: medicineContext ? { name: medicineContext.name, generic: medicineContext.generic } : null,
        shareProfile: sharesProfile(), voiceInput });
      reply = typeof result === 'string' ? result : result.text;
      sources = typeof result === 'string' ? [] : result.sources || [];
      confidence = result.confidence ?? confidence;
      responseLanguage = result.language || language;
      responseType = result.queryType || queryType;
    } catch (error) {
      console.info('[chat] Using the on-device knowledge fallback:', error.message);
      const fallback = localFallback(text, language, queryType, contextName);
      reply = fallback.text;
      sources = fallback.sources;
    }
    if (!sources.length) {
      const referenceSet = await getTrustedSources(text, queryType);
      sources = referenceSet.sources || [];
      confidence = referenceSet.confidence ?? confidence;
    }
    showTyping(false);
    addBot(reply, { iso: new Date().toISOString(), sources, language: responseLanguage, queryType: responseType });
    if (isVoiceMode()) speak(reply, { lang: LANGS[responseLanguage]?.speech });
    const record = { id: recordId, user: text || `(${att.kind} attached)`, bot: reply, sources, language: responseLanguage,
      confidence, queryType: responseType, voiceInput, hasImage: Boolean(att), attachment: att?.kind || null, timestamp: iso, contextName };
    records.push(record);
    persist();
    audit.log('chat_message', `${responseType}:${responseLanguage}:${voiceInput ? 'voice' : (att ? att.kind : 'text')}`);
    if (getPrefs().cloudChatHistory && backend.isOnline() && currentUser()) {
      chatHistory.saveChatRecord({ question: record.user, answer: record.bot, sources: record.sources, language: record.language,
        queryType: record.queryType, timestamp: record.timestamp }).catch((error) => {
        console.warn('[chat-history] Secure server copy unavailable; local history is still saved.', error.message);
        showToast('The answer is ready, but secure server history could not be saved. Your device history is intact.', 'warn');
      });
    }
  } catch (err) {
    showTyping(false);
    console.warn('[chat] Processing failed; showing the local knowledge fallback:', err.message);
    const referenceSet = await getTrustedSources(text, queryType);
    const fallback = localFallback(text, language, queryType, contextName);
    const fallbackSources = fallback.sources.length ? fallback.sources : referenceSet.sources;
    addBot(fallback.text, { plain: true, sources: fallbackSources, language, queryType });
    const record = { id: recordId, user: text || `(${att.kind} attached)`, bot: fallback.text, sources: fallbackSources || [], language,
      queryType, voiceInput, hasImage: Boolean(att), attachment: att?.kind || null, timestamp: iso, contextName };
    records.push(record); persist();
    if (isVoiceMode()) speak(fallback.text, { lang: LANGS[language]?.speech });
  } finally {
    busy = false; el.send.disabled = false; el.input.focus();
  }
}

/* ---------------- voice input (language follows the UI language) ---------------- */
function initVoice() {
  const languageSelect = $('#voiceLanguage');
  languageSelect.innerHTML = `<option value="auto">Auto detect</option>${Object.entries(LANGS).map(([code, meta]) => `<option value="${code}" lang="${code}">${h(meta.native)}</option>`).join('')}`;
  languageSelect.value = 'auto';
  const { stt, message } = getVoiceSupport();
  if (!stt) {
    el.mic.hidden = true;
    languageSelect.hidden = true;
    if (message) showToast(message, 'warn');
    return;
  }
  let ctl = null;
  let transcriptPreview = null;

  function showTranscriptPreview(text) {
    if (!transcriptPreview) {
      transcriptPreview = document.createElement('div');
      transcriptPreview.className = 'voice-transcript-preview';
      transcriptPreview.setAttribute('role', 'status');
      transcriptPreview.setAttribute('aria-live', 'polite');
      el.input.parentNode.insertBefore(transcriptPreview, el.input.nextSibling);
    }
    transcriptPreview.textContent = text;
    transcriptPreview.style.display = 'block';
  }

  function hideTranscriptPreview() {
    if (transcriptPreview) {
      transcriptPreview.style.display = 'none';
      transcriptPreview.textContent = '';
    }
  }

  function showRetryToast(message) {
    const toast = showToast(message, 'warn', 0);
    const retryBtn = document.createElement('button');
    retryBtn.className = 'toast-retry-btn';
    retryBtn.textContent = 'Retry';
    retryBtn.setAttribute('aria-label', 'Retry voice input');
    retryBtn.addEventListener('click', () => {
      toast.remove();
      startListening();
    });
    toast.appendChild(retryBtn);
  }

  function startListening() {
    if (ctl) { ctl.stop(); return; }
    stopSpeaking();
    hideTranscriptPreview();
    el.mic.classList.add('listening');
    el.mic.setAttribute('aria-pressed', 'true');
    el.mic.setAttribute('aria-label', 'Stop listening');

    ctl = startDictation({
      onInterim: (text) => {
        showTranscriptPreview(text);
      },
      lang: $('#voiceLanguage').value === 'auto' ? LANGS[currentLang()].speech : (LANGS[$('#voiceLanguage').value]?.speech || LANGS[currentLang()].speech),
      onResult: (text) => {
        el.input.value = `${el.input.value} ${text}`.trim();
        hideTranscriptPreview();
        if (isVoiceMode()) send(undefined, { voiceInput: true });
      },
      onError: (message, error) => {
        hideTranscriptPreview();
        if (error === 'not-allowed' || error === 'permission-denied') {
          showToast(message, 'error');
        } else if (error === 'no-speech') {
          showRetryToast(message);
        } else if (error === 'network') {
          showRetryToast(message);
        } else {
          showRetryToast(message);
        }
      },
      onTimeout: () => {
        hideTranscriptPreview();
        showRetryToast('Listening timed out. Tap to try again.');
      },
      onEnd: () => {
        ctl = null;
        el.mic.classList.remove('listening');
        el.mic.setAttribute('aria-pressed', 'false');
        el.mic.setAttribute('aria-label', 'Speak your question');
        hideTranscriptPreview();
        if (!isVoiceMode()) el.input.focus();
      },
      timeoutMs: 30000,
      continuous: false
    });
  }

  el.mic.addEventListener('click', startListening);

  // Keyboard support: Space/Enter to toggle
  el.mic.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      startListening();
    }
  });
}

export function clearHistory() { records = []; store.remove(KEYS.chat); renderAll(); }

async function restoreCloudHistory() {
  if (!getPrefs().cloudChatHistory || !backend.isOnline() || !currentUser()) return;
  try {
    const { history = [] } = await chatHistory.loadChatHistory();
    const localIds = new Set(records.map((record) => record.id).filter(Boolean));
    const remoteRecords = history.filter((record) => record?.question && record?.answer && !localIds.has(record.id)).map((record) => ({
      id: record.id, user: record.question, bot: record.answer, sources: record.sources || [],
      language: record.language || 'en', queryType: record.queryType || 'health-education',
      timestamp: record.timestamp, contextName: null, hasImage: false,
    }));
    if (remoteRecords.length) {
      records = [...records, ...remoteRecords].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).slice(-LIMITS.chatHistory);
      persist(); renderAll();
    }
  } catch (error) {
    console.warn('[chat-history] Saved account history could not be loaded:', error.message);
  }
}

export function initChat() {
  Object.assign(el, { msgs: $('#chatMessages'), input: $('#chatInput'), send: $('#sendChatBtn'), file: $('#fileInput'), preview: $('#imagePreview'), mic: $('#micBtn') });
  records = getPrefs().saveHistory ? store.get(KEYS.chat, []).slice(-LIMITS.chatHistory) : [];     // NFR-2.4
  renderAll();

  el.send.addEventListener('click', () => send());
  el.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  el.file.addEventListener('change', () => el.file.files[0] && setAttachment(el.file.files[0]));
  $('#chatClearBtn').addEventListener('click', () => { if (window.confirm('Clear all chat history on this device?')) { clearHistory(); showToast('Chat history cleared.', 'success'); } });
  $('#chatClearBtn').addEventListener('click', async () => {
    if (!getPrefs().cloudChatHistory || !backend.isOnline() || !currentUser()) return;
    try { await chatHistory.clearCloudChatHistory(); }
    catch (error) { showToast(`Device history cleared, but server history could not be deleted: ${error.message}`, 'warn'); }
  });
  document.querySelectorAll('.quick-chip').forEach((c) => c.addEventListener('click', () => {
    send(context ? `${c.dataset.prompt} (about ${context.name})` : c.dataset.prompt);
  }));
  el.msgs.addEventListener('click', async (e) => {
    const button = e.target.closest('button');
    const message = button?.closest('.msg.bot');
    const answer = message?.querySelector('.msg-text')?.textContent || '';
    if (button?.hasAttribute('data-play')) {
      if ('speechSynthesis' in window && window.speechSynthesis.paused) window.speechSynthesis.resume();
      else speak(answer, { lang: LANGS[message.dataset.language]?.speech || LANGS[currentLang()].speech });
    }
    else if (button?.hasAttribute('data-pause') && 'speechSynthesis' in window) window.speechSynthesis.pause();
    else if (button?.hasAttribute('data-stop')) stopSpeaking();
    else if (button?.hasAttribute('data-copy')) {
      try { await navigator.clipboard.writeText(answer); showToast('Answer copied.', 'success'); }
      catch { showToast('Copy is unavailable in this browser.', 'warn'); }
    }
  });
  $('#chatHistoryList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-history-id]');
    if (!button) return;
    el.msgs.querySelector(`[data-chat-id="${CSS.escape(button.dataset.historyId)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('#chatExportPdf').addEventListener('click', () => {
    document.body.classList.add('print-chat-only');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-chat-only'), { once: true });
    window.print();
  });
  backend.onChange(() => { restoreCloudHistory(); });
  onLangChange(() => { renderAll(); el.input.placeholder = t('chatPlaceholder'); });
  initVoice();
  restoreCloudHistory();
}

export function focusChat(prefill = '') { el.input.value = prefill; el.input.focus(); el.input.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
