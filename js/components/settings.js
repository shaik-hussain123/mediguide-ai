/** @file Settings, accessibility prefs (FR-10.1), AI model management (FR-9), right to delete (§8.4). */
import { $, openModal, showToast } from '../utils/helpers.js';
import * as store from '../utils/storage.js';
import * as ollamaService from '../services/ollama.js';
import { onAuthChange, isAdmin, currentUser } from './auth.js';
import { t, onLangChange } from '../i18n.js';
import { KEYS, APP } from '../config.js';
import * as backend from '../services/backend.js';
import { clearCloudChatHistory } from '../services/chatHistory.js';

const DEFAULTS = { elderly: false, contrast: false, font: 'normal', saveHistory: true, cloudChatHistory: false, voiceMode: false, speakDoseAlerts: false };
export const getPrefs = () => ({ ...DEFAULTS, ...store.get(KEYS.prefs, {}) });
const setPrefs = (patch) => { const p = { ...getPrefs(), ...patch }; store.set(KEYS.prefs, p); applyPrefs(p); return p; };

export function applyPrefs(p = getPrefs()) {
  document.documentElement.classList.toggle('elderly', p.elderly);
  document.documentElement.classList.toggle('high-contrast', p.contrast);
  document.documentElement.dataset.font = p.font;
  $('#voiceModeBtn').setAttribute('aria-pressed', String(p.voiceMode));
  $('#voiceModeBtn').classList.toggle('active', p.voiceMode);
  $('#elderlyToggle').setAttribute('aria-pressed', String(p.elderly));
  $('#elderlyToggle').classList.toggle('active', p.elderly);
  $('#settingsElderlyMode').checked = p.elderly;
  $('#settingsHighContrast').checked = p.contrast;
  $('#settingsFontSize').value = p.font;
  $('#settingsSaveHistory').checked = p.saveHistory;
  $('#settingsCloudHistory').checked = p.cloudChatHistory;
  $('#settingsCloudHistory').disabled = !backend.isOnline() || !currentUser();
  $('#settingsSpeakDoseAlerts').checked = p.speakDoseAlerts;
}

/** Chat-panel status line. The key itself is managed by the administrator (admin.js). */
export function renderKeyStatus() {
  const active = ollamaService.ollamaAvailable();
  $('#apiStatus').className = `api-status${active ? ' active' : ''}`;
  $('#apiStatus').innerHTML = `<i class="fas fa-circle" aria-hidden="true"></i> ${t(active ? 'aiReady' : 'aiNotSet')}`;
  $('#apiHint').textContent = active ? '' : isAdmin() ? 'Open Admin → Ollama Model to configure.' : 'Ask the administrator to ensure Ollama is running.';
}

export function initSettings({ onSaveHistoryOff }) {
  $('#settingsBtn').addEventListener('click', () => openModal('settingsModal'));
  $('#aboutBtn').addEventListener('click', () => openModal('aboutModal'));
  $('#appVersion').textContent = APP.version;

  $('#voiceModeBtn').addEventListener('click', () => {
    const on = !getPrefs().voiceMode; setPrefs({ voiceMode: on });
    showToast(on
      ? 'Voice mode on: replies will be read aloud. Tap the mic to speak; your question will send automatically. Allow microphone access when asked.'
      : 'Voice mode off.', 'info');
  });
  $('#elderlyToggle').addEventListener('click', () => setPrefs({ elderly: !getPrefs().elderly }));
  $('#settingsElderlyMode').addEventListener('change', (e) => setPrefs({ elderly: e.target.checked }));
  $('#settingsHighContrast').addEventListener('change', (e) => setPrefs({ contrast: e.target.checked }));
  $('#settingsFontSize').addEventListener('change', (e) => setPrefs({ font: e.target.value }));
  $('#settingsSaveHistory').addEventListener('change', (e) => {
    setPrefs({ saveHistory: e.target.checked });
    if (!e.target.checked) { store.remove(KEYS.chat); onSaveHistoryOff?.(); }
  });
  $('#settingsCloudHistory').addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    if (enabled && (!backend.isOnline() || !currentUser())) {
      e.target.checked = false;
      showToast('Sign in to the MediGuide server before enabling account chat history.', 'info');
      return;
    }
    setPrefs({ cloudChatHistory: enabled });
    if (!enabled && backend.isOnline() && currentUser()) {
      try { await clearCloudChatHistory(); showToast('Saved server chat history deleted.', 'success'); }
      catch (error) { showToast(`Could not delete server history: ${error.message}`, 'error'); }
    }
  });
  $('#settingsSpeakDoseAlerts').addEventListener('change', (e) => setPrefs({ speakDoseAlerts: e.target.checked }));


  $('#clearAllDataBtn').addEventListener('click', () => {
    if (!window.confirm('Remove your API key, chat history, profile, accounts and all settings from this device? This cannot be undone.')) return;
    store.clearAll();
    showToast('All local data removed.', 'success');
    setTimeout(() => location.reload(), 600);
  });

  ollamaService.onKeyChange(renderKeyStatus);
  onAuthChange(() => { renderKeyStatus(); applyPrefs(); });        // hint differs for admins; sync account-history availability
  onLangChange(renderKeyStatus);
  applyPrefs();
}
