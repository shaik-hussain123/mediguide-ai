/** @file Entry point: bootstraps modules and owns the search → detail data flow (SRS §6.3). */
import { $, $$, initModals, showToast } from './utils/helpers.js';
import * as db from './data/medicineDB.js';
import * as backend from './services/backend.js';
import { initI18n, onLangChange, t } from './i18n.js';
import { initSearch } from './components/search.js';
import { renderResults, renderMedicine, renderStoreLinks, initDetail, ageGroupFor } from './components/medicineDetail.js';
import { initCompanies, renderCompanies, openCompany } from './components/companyList.js';
import { initChat, setContext, focusChat } from './components/chatBot.js';
import { initAuth, onAuthChange, currentUser } from './components/auth.js';
import { initSettings } from './components/settings.js';
import { initConsent } from './components/consent.js';
import { initScanners } from './components/scanner.js';
import { initAdmin } from './components/admin.js';
import { initReminders } from './components/reminders.js';
import { initAppointments } from './components/appointments.js';
import { initHealthDashboard } from './components/healthDashboard.js';
import { initClinicFinder, destroyClinicFinder } from './components/clinicFinder.js';
import { initMedicationTracker, initScheduleAlerts, loadSchedules } from './components/medicationTracker.js';
import { speak, stopSpeaking, plainText } from './services/voice.js';
import { renderClinicalFindings } from './components/clinicalFindings.js';
import { debounce } from './utils/helpers.js';
import { recordMedicineSearch, getADRAnalytics } from './services/analytics.js';
import * as store from './utils/storage.js';
import { KEYS } from './config.js';
import { avatarMarkup } from './utils/profilePhoto.js';

const state = { query: '', category: '', company: '', selectedId: null, age: 'adult' };
const PAGES = ['pageMedicine', 'pageScanner', 'pagePrescription', 'pageCare', 'pageReminders', 'pageClinic', 'pageTracker', 'pageHealth'];
let search;
let lastRecordedSearch = '';
const recordSearchAnalytics = debounce((query) => {
  const term = query.trim();
  if (!backend.isOnline() || term.length < 2 || term.toLowerCase() === lastRecordedSearch) return;
  lastRecordedSearch = term.toLowerCase();
  recordMedicineSearch(term).catch((error) => console.warn('Medicine search analytics unavailable:', error.message));
}, 1000);

async function refresh() {
  const results = db.search(state.query, { category: state.category, company: state.company });
  if (!results.some((m) => m.id === state.selectedId)) state.selectedId = results[0]?.id ?? null;   // data-flow step 2
  const med = db.getById(state.selectedId);

  // Fetch safety assessment for dosage charts if backend is online
  let assessment = null;
  if (med && med.doseVerified !== false && backend.isOnline()) {
    try {
      // Prefer an explicitly stated mass; otherwise use the product's strength, not a tablet count.
      const doseMatch = (med.dose || '').match(/(\d+(?:\.\d+)?)\s*(mg|mcg|g)\b/i);
      const dose = doseMatch
        ? Number(doseMatch[1]) * ({ mg: 1, mcg: 0.001, g: 1000 }[doseMatch[2].toLowerCase()])
        : Number(med.mg);
      const freq = med.frequency || 'OD';

      // Try to get patient profile for more accurate assessment
      const u = backend.getUser();
      let patient = null;
      if (u?.profile) {
        patient = {
          age: u.profile.age || null,
          weight: u.profile.weight || null,
          conditions: u.profile.conditions ? u.profile.conditions.split(',').map(s => s.trim()) : [],
          pregnant: u.profile.pregnant || false
        };
      }

      if (Number.isFinite(dose) && dose > 0) {
        const response = await backend.api('/api/safety/dosage-check', {
          method: 'POST',
          body: { med_id: med.id, dosage: dose, frequency: freq, patient }
        });
        if (response.medication === med.name) assessment = response;
        else console.warn(`Dosage assessment returned ${response.medication} for ${med.name}; ignoring mismatched result.`);
      }
    } catch (e) {
      // Silently fail - charts will render without assessment
      console.debug('Could not fetch safety assessment for charts:', e);
    }
  }

  $('#medDetail').innerHTML = renderResults(results, state.selectedId, state.query) + renderMedicine(med, state.age, assessment);
  if (med && assessment) renderClinicalFindings('clinicalFindings', assessment);
  $('#globalStoreLinks').innerHTML = renderStoreLinks(med, state.query);
  $('#medicineCount').textContent = db.getAll().length;
  renderCompanies(state.company);
  setContext(med || null);
}

function activateTab(pageId) {
  $$('.page-tab').forEach((tab) => { const on = tab.dataset.page === pageId; tab.classList.toggle('active', on); tab.setAttribute('aria-current', on ? 'page' : 'false'); tab.tabIndex = on ? 0 : -1; });
  $$('.mobile-nav-link[data-home-page]').forEach((tab) => {
    const on = tab.dataset.homePage === pageId;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-current', on ? 'page' : 'false');
  });
  PAGES.forEach((id) => { $(`#${id}`).hidden = id !== pageId; });
}

function initTabs() {
  const navigation = $('#primaryNavShell');
  if (navigation && $('#sidebarNavigationMount')) $('#sidebarNavigationMount').append(navigation);
  const tabs = $$('.page-tab');
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      activateTab(tab.dataset.page);
      document.dispatchEvent(new CustomEvent('mg:goto-tab', { detail: tab.dataset.page }));
      setSidebarOpen(false);
    });
    tab.addEventListener('keydown', (e) => {                                  // arrow-key tab navigation (FR-10.4)
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length]; next.focus(); next.click();
    });
  });
  $$('[data-home-page]').forEach((button) => {
    button.addEventListener('click', () => {
      tabs.find((tab) => tab.dataset.page === button.dataset.homePage)?.click();
      if (button.dataset.homeFocus) document.getElementById(button.dataset.homeFocus)?.focus({ preventScroll: true });
    });
  });
  $$('[data-ui-action]').forEach((button) => button.addEventListener('click', () => {
    const action = button.dataset.uiAction;
    if (action === 'assistant' || action === 'interactions') return navigateTo('pageMedicine', 'chatInput');
    if (action === 'library') return navigateTo('pageMedicine', 'medicineSearch');
    if (action === 'safety') return navigateTo('pageMedicine', 'medDetail');
    if (action === 'voice') {
      navigateTo('pageMedicine', 'chatInput');
      if ($('#voiceModeBtn').getAttribute('aria-pressed') !== 'true') $('#voiceModeBtn').click();
      window.setTimeout(() => $('#micBtn')?.focus(), 150);
      return;
    }
    if (action === 'reports' || action === 'exportData') {
      return navigateTo('pageHealth', action === 'reports' ? 'healthReportTitle' : 'generateHealthReport');
    }
    if (action === 'logout') {
      setSidebarOpen(false);
      if (!currentUser()) return $('#loginBtn').click();
      $('#profileBtn').click();
      window.setTimeout(() => $('#logoutBtn').click(), 0);
      return;
    }
    if (action === 'profile') {
      setSidebarOpen(false);
      (currentUser() ? $('#profileBtn') : $('#loginBtn')).click();
      return;
    }
    if (!['admin', 'analytics', 'adr', 'adminUsers', 'adminAudit', 'adminSettings', 'adminDatabase'].includes(action)) return;
    setSidebarOpen(false);
    if ($('#adminPanelBtn').hidden) return $('#loginBtn').click();
    $('#adminPanelBtn').click();
    if (action !== 'admin') window.setTimeout(() => {
      const targetPanel = ({ adminUsers: 'adminPanelUsers', adminAudit: 'adminPanelAudit', adminSettings: 'adminPanelKeys', adminDatabase: 'adminPanelMeds' })[action] || 'adminPanelStats';
      document.querySelector(`.admin-tab[data-panel="${targetPanel}"]`)?.click();
      if (action === 'adr') $('#adminAdrChart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 500);
  }));
  document.addEventListener('mg:goto-tab', (e) => activateTab(e.detail));
  $('#sidebarToggle').addEventListener('click', () => setSidebarOpen(!$('#appFrame').classList.contains('sidebar-open')));
  $('#sidebarScrim').addEventListener('click', () => setSidebarOpen(false));
  const applySidebarCollapsed = (collapsed) => {
    $('#appFrame').classList.toggle('sidebar-collapsed', collapsed);
    $('#sidebarCollapseBtn').setAttribute('aria-pressed', String(collapsed));
    $('#sidebarCollapseBtn').setAttribute('aria-label', collapsed ? 'Expand navigation' : 'Collapse navigation');
    $('#sidebarCollapseBtn').title = collapsed ? 'Expand navigation' : 'Collapse navigation';
    $('#sidebarCollapseBtn i').className = `fas ${collapsed ? 'fa-angles-right' : 'fa-angles-left'}`;
    $$('#appSidebar .sidebar-link').forEach((link) => {
      const label = link.querySelector('span')?.textContent?.trim();
      if (label) link.title = label;
    });
  };
  applySidebarCollapsed(store.get('mg_sidebar_collapsed', false));
  $('#sidebarCollapseBtn').addEventListener('click', () => {
    const collapsed = !$('#appFrame').classList.contains('sidebar-collapsed');
    store.set('mg_sidebar_collapsed', collapsed);
    applySidebarCollapsed(collapsed);
  });
  $('#notificationsBtn').addEventListener('click', () => navigateTo('pageReminders'));
  const reminderBadge = $('#sidebarReminderCount');
  reminderBadge?.setAttribute('aria-label', 'Active reminders');
  const updateReminderCount = () => {
    const count = $$('#remList .rem-item:not(.paused)').length;
    [reminderBadge, $('#sidebarNotificationCount'), $('#sidebarActiveReminders')].forEach((badge) => {
      if (!badge) return;
      badge.textContent = String(count);
      badge.hidden = badge.classList.contains('sidebar-count-badge') && !count;
      badge.setAttribute('aria-label', `${count} active reminder${count === 1 ? '' : 's'}`);
    });
  };
  const reminderList = $('#remList');
  if (reminderList) new MutationObserver(updateReminderCount).observe(reminderList, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  updateReminderCount();
  onAuthChange((user) => {
    $$('.admin-nav-items').forEach((group) => { group.hidden = user?.role !== 'admin'; });
    $('#sidebarProfileAction').hidden = !user;
    $('#sidebarAvatar').innerHTML = avatarMarkup(user?.photo || '', user?.name || 'Guest', 'sidebar-profile-photo');
    $('#sidebarUserName').textContent = user?.name || 'Welcome to MediGuide';
    $('#sidebarUserRole').textContent = user?.role === 'admin' ? 'ADMIN' : user?.role === 'doctor' ? 'DOCTOR' : user ? 'PATIENT' : 'Sign in for your care workspace';
    $('#sidebarPresence').textContent = user ? 'Signed in' : 'Guest access';
    $('#sidebarLogoutBtn').dataset.uiAction = user ? 'logout' : 'profile';
    $('#sidebarLogoutBtn').hidden = !user;
    $('#sidebarLogoutBtn').querySelector('span').textContent = 'Sign out';
    refreshSidebarHealth(user);
    const adrBadge = $('#sidebarAdrCount');
    if (user?.role === 'admin' && backend.isOnline()) {
      getADRAnalytics().then((data) => {
        if (currentUser()?.id !== user.id) return;
        const count = ['mild', 'moderate', 'severe', 'critical'].reduce((sum, key) => sum + (Number(data?.[key]) || 0), 0);
        adrBadge.textContent = String(count);
        adrBadge.hidden = count === 0;
      }).catch((error) => console.info('[sidebar] ADR count unavailable:', error.message));
    } else if (adrBadge) { adrBadge.textContent = ''; adrBadge.hidden = true; }
  });
  activateTab('pageMedicine');
}

function navigateTo(pageId, focusId = '') {
  document.querySelector(`.page-tab[data-page="${pageId}"]`)?.click();
  if (focusId) window.setTimeout(() => {
    const target = document.getElementById(focusId);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target?.focus?.({ preventScroll: true });
  }, 120);
}

function setSidebarOpen(open) {
  $('#appFrame').classList.toggle('sidebar-open', open);
  $('#sidebarToggle').setAttribute('aria-expanded', String(open));
  $('#sidebarToggle').setAttribute('aria-label', open ? t('closeNavigation') : t('openNavigation'));
  $('#sidebarScrim').hidden = !open;
  if (open) $('#appSidebar').querySelector('.sidebar-profile-action, .sidebar-tools .nav-btn:not([hidden])')?.focus();
}

function resetSidebarHealth(note) {
  $('#sidebarSafetyScore').textContent = '—';
  $('#sidebarNextDose').textContent = '—';
  $('#sidebarActiveReminders').textContent = '0';
  $('#sidebarHealthNote').textContent = note;
}

async function refreshSidebarHealth(user) {
  if (!user || user.role !== 'user' || !backend.isOnline()) {
    resetSidebarHealth(user?.role === 'user'
      ? 'Connect to your account to load private care data.'
      : user ? 'Your patient care summary is not available for this account.' : 'Sign in to see your private care summary.');
    return;
  }
  try {
    const [summary, reminderData] = await Promise.all([
      backend.api('/api/health/summary'),
      backend.api('/api/reminders'),
    ]);
    if (currentUser()?.id !== user.id) return;
    const reminderCount = (reminderData.reminders || []).filter((item) => item.active).length;
    $('#sidebarActiveReminders').textContent = String(reminderCount);
    [$('#sidebarReminderCount'), $('#sidebarNotificationCount')].forEach((badge) => {
      if (!badge) return;
      badge.textContent = reminderCount ? String(reminderCount) : '';
      badge.hidden = !reminderCount;
      badge.setAttribute('aria-label', `${reminderCount} active reminder${reminderCount === 1 ? '' : 's'}`);
    });
    const adherence = summary.medications?.adherencePercentage;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayStart = new Date(`${today}T00:00:00`);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const next = (reminderData.reminders || []).filter((item) => {
      if (!item.active || item.startDate > today) return false;
      if (!item.days) return true;
      return (todayStart - new Date(`${item.startDate}T00:00:00`)) / 86400000 < item.days;
    }).flatMap((item) => (item.times || []).map((time) => ({ time, minutes: Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) })))
      .filter((item) => item.minutes >= nowMinutes).sort((a, b) => a.minutes - b.minutes)[0];
    $('#sidebarNextDose').textContent = next
      ? new Date(2000, 0, 1, Number(next.time.slice(0, 2)), Number(next.time.slice(3, 5))).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : '—';
    $('#sidebarHealthNote').textContent = 'Safety score is not available yet.';
  } catch (error) {
    if (currentUser()?.id === user.id) resetSidebarHealth('Your care data could not be loaded right now.');
    console.info('[sidebar] Patient summary unavailable:', error.message);
  }
}

function initUiChrome() {
  const applyTheme = (theme) => {
    const dark = theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('#themeToggle').setAttribute('aria-pressed', String(dark));
    $('#themeToggle').setAttribute('aria-label', t(dark ? 'switchToLight' : 'switchToDark'));
    $('#themeToggleIcon').className = `fas ${dark ? 'fa-sun' : 'fa-moon'}`;
  };
  applyTheme(store.get(KEYS.theme, 'light'));
  $('#themeToggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set(KEYS.theme, theme); applyTheme(theme);
  });
  onLangChange(() => applyTheme(document.documentElement.dataset.theme));
}

function selectMedicine(id) {
  state.selectedId = id;
  const rec = db.getById(id);
  if (rec && !db.search(state.query, { category: state.category, company: state.company }).includes(rec)) {
    Object.assign(state, { query: '', category: '', company: '' });   // selected item is hidden by filters: reset them
    search.reset();
  }
  refresh();
  $('#medDetail').querySelector('.med-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Read-aloud summary of a medicine card. Card text is English, so it is read with an English voice. */
function speakMedicine(m) {
  stopSpeaking();
  const text = `${m.name}, ${m.generic || ''}. ${m.description} Commonly used for ${m.uses.join(', ')}. ${m.dose} ${(m.cautions || []).join(' ')}`;
  if (!speak(plainText(text), { lang: 'en-IN' })) showToast('Read-aloud is not supported in this browser.', 'warn');
}

const SLOT_TIME = { morning: '08:00', afternoon: '14:00', evening: '18:00', night: '21:00' };
function remindFor(m) {
  const notes = [];
  if (m.frequency) notes.push(m.frequency);
  if (m.meal && m.meal !== 'any') notes.push(`Take ${m.meal === 'after' ? 'after' : 'before'} food`);
  document.dispatchEvent(new CustomEvent('mg:add-reminder', { detail: {
    medicine: m.name, dose: `${m.pills || 1} ${m.form === 'Capsule' ? 'capsule' : 'tablet'}`,
    times: m.prn ? [] : m.schedule.map((s) => SLOT_TIME[s]), days: '',
    notes: notes.join('. '),
  } }));
}

function initInstall() {
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; });
  window.addEventListener('appinstalled', () => { $('#installBtn').hidden = true; });
}

async function boot() {
  initModals();
  initI18n();
  await backend.detect();                                                                     // server mode or local mode
  if (backend.isOnline()) {
    try { db.applyRemoteUses(await backend.api('/api/medicines/uses', { auth: false })); } catch { /* keep bundled lists */ }
  }
  initSettings({ onSaveHistoryOff: () => {} });
  initConsent();
  initChat();
  initScanners();
  initAdmin();
  initUiChrome();
  initTabs();
  initInstall();
  initReminders();
  initAppointments();
  initHealthDashboard();
  initClinicFinder();
  initMedicationTracker();

  $('#dismissBanner').addEventListener('click', () => { $('#disclaimerBanner').hidden = true; });
  search = initSearch({
    onChange: ({ query, category }) => { Object.assign(state, { query, category }); refresh(); recordSearchAnalytics(query); },
    onClear: () => { Object.assign(state, { query: '', category: '', company: '' }); refresh(); },
  });
  initCompanies({ onFilter: (name) => { state.company = name; refresh(); }, onPick: selectMedicine });
  initDetail($('#medDetail'), {
    onSelect: selectMedicine, onCompany: openCompany,
    onAsk: (id) => { const m = db.getById(id); setContext(m); focusChat(`${t('tellMeAbout')} ${m.name}`); },
    onListen: (id) => speakMedicine(db.getById(id)),
    onRemind: (id) => remindFor(db.getById(id)),
  });
  document.addEventListener('mg:data-changed', refresh);
  document.addEventListener('mg:open-medicine', (e) => { activateTab('pageMedicine'); selectMedicine(e.detail); });
  onLangChange(() => { search.setCategories(db.categories()); refresh(); });
  onAuthChange((u) => {
    const age = ageGroupFor(u?.profile?.age);
    if (search && age !== state.age) { state.age = age; refresh(); }
    loadSchedules();
  });

  search.setCategories(db.categories());
  refresh();                                                                                  // instant first paint from bundled data
  initAuth();                                                                                 // may resume a session (network); does not block paint
  initScheduleAlerts();
  document.documentElement.dataset.appReady = 'true';                                          // core controls are wired before optional data finishes loading
  const added = await db.loadExtra();                                                         // optional larger dataset
  if (added) { search.setCategories(db.categories()); refresh(); showToast(`${added} more medicines loaded.`, 'info', 2500); }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });   // NFR-6.3
  }

  // Initialize clinic finder when clinic tab is activated
  document.addEventListener('mg:goto-tab', (e) => {
    if (e.detail === 'pageClinic') {
      initClinicFinder();
    }
    if (e.detail === 'pageTracker') {
      initMedicationTracker();
    }
  });

  // Clean up clinic finder when leaving the page
  const originalActivateTab = activateTab;
  activateTab = (pageId) => {
    if (pageId !== 'pageClinic') {
      destroyClinicFinder();
    }
    originalActivateTab(pageId);
  };
}

boot();
