// Browser UI. Voting and validation logic live in other modules.
import { bindFrDateTime } from './datetime-input.js';
import { clock, formatFrDate } from './util.js';
import { createEmptyDossier, validateDossier, prefillVenue } from './dossier.js';
import { loadDossier } from './storage.js';
import { initRegisterUi } from './register-ui.js';
import { exportDossier, parseBackup } from './backup.js';
import { initAttendanceUi } from './attendance-ui.js';
import { initCorrespondenceUi } from './correspondence-ui.js';
import { initBallotUi } from './ballot-ui.js';
import { initCouncilUi } from './council-ui.js';
import { initMinutesUi } from './pv-ui.js';
import { mountResolutions } from './resolutions-ui.js';
import { initEventUi } from './attendance-events-ui.js';
import { reanchorEvents } from './attendance.js';
import { hasRecordedBallots } from './ballots.js';
import { mountAgendaPreview } from './agenda-ui.js';
import { initPublicationUi } from './publication-ui.js';
import { mountLiasse } from './liasse-ui.js';
import { mountNotifications } from './notification-panel-ui.js';
import { mountResolutionModels } from './resolution-models-ui.js';
import { initAnnualResetUi } from './annual-reset-ui.js';
import { commitDossier } from './save.js';
import { defaultRunningTitle } from './running-title.js';
import { installPrintUrl } from './print-url.js';
import { PRINT_HELP } from './print-frame.js';
import { mountNav } from './nav-ui.js';
import { phaseWarnings, meetingPhase, PHASE_LABELS } from './phase.js';
import { showSaveProblem, hideSaveProblem, wireSaveProblem } from './save-ui.js';

const $ = (id) => document.getElementById(id);
const storage = window.localStorage;

let dossier;
let nav;
let pendingImport = null;
let resolutionsView;
let registerUi;
let attendanceUi;
let correspondenceUi;
let publicationUi;
let ballotUi;
let councilUi;
let minutesUi;
let annualResetUi;
let agendaView;
let liasseView;
let notificationView;
let unusableRaw = null; // raw stored string rejected at load; replaced by the first successful save
let unsaved = null; // edits that could not be saved; still shown in the form

const FIELDS = [
  ['building-name', 'building', 'name', 'text'],
  ['building-address', 'building', 'address', 'text'],
  ['building-preferred-place', 'building', 'preferredPlace', 'text'],
  ['building-preferred-host', 'building', 'preferredHost', 'text'],
  ['building-default-address', 'building', 'defaultAddress', 'text'],
  ['syndic-name', 'syndic', 'name', 'text'],
  ['syndic-email', 'syndic', 'email', 'text'],
  ['syndic-address', 'syndic', 'address', 'text'],
  ['syndic-volunteer', 'syndic', 'volunteer', 'bool'],
  ['syndic-sent-from', 'syndic', 'sentFrom', 'text'],
  ['meeting-type', 'meeting', 'type', 'text'],
  ['meeting-annexes', 'meeting', 'annexes', 'text'],
  ['meeting-consultation', 'meeting', 'consultationText', 'text'],
  ['meeting-date', 'meeting', 'date', 'text'],
  ['meeting-place', 'meeting', 'place', 'text'],
  ['meeting-host', 'meeting', 'host', 'text'],
  ['meeting-opening', 'meeting', 'openingTime', 'text'],
  ['meeting-session-opened', 'meeting', 'sessionOpenedAt', 'text'],
  ['meeting-closing', 'meeting', 'closingTime', 'text'],
  ['meeting-accounting-year', 'meeting', 'accountingYear', 'year'],
  ['meeting-budget-year', 'meeting', 'budgetYear', 'year'],
  ['meeting-running-title', 'meeting', 'runningTitle', 'text'],
];

function notify(messages, kind = 'error') {
  const el = $('notice');
  const list = Array.isArray(messages) ? messages : [messages];
  el.textContent = list.join(' ');
  el.className = kind === 'info' ? 'info' : '';
  el.hidden = list.length === 0;
}

// The computed default shows as a placeholder in the running-title field.
function showRunningTitleDefault() {
  $('meeting-running-title').placeholder = defaultRunningTitle(dossier.meeting);
  $('syndic-address').placeholder = dossier.building.defaultAddress;
}

// Phase nudges (ticket 74): banner for the current view and a badge on the menu entry of the current phase.
function refreshPhase() {
  if (!dossier) return;
  const view = nav?.current() ?? 'preparation';
  const msgs = phaseWarnings(dossier, view, formatFrDate);
  const box = $('phase-banner');
  box.replaceChildren(...msgs.map((m) => Object.assign(document.createElement('p'), { textContent: m })));
  box.hidden = msgs.length === 0;
  const phase = meetingPhase(dossier);
  const target = { preparation: 'preparation', notified: 'avant-ag', started: 'assemblee' }[phase];
  document.querySelectorAll('#main-nav a').forEach((a) => {
    if (a.dataset.view === target) a.dataset.phase = PHASE_LABELS[phase];
    else delete a.dataset.phase;
  });
}

function render() {
  refreshPhase();
  for (const [id, section, key, type] of FIELDS) {
    const v = dossier[section][key];
    if (type === 'bool') $(id).checked = v;
    else $(id).value = type === 'year' ? (v === null ? '' : String(v)) : v;
  }
  showRunningTitleDefault();
}

function readForm() {
  const next = structuredClone(dossier);
  for (const [id, section, key, type] of FIELDS) {
    if (type === 'bool') { next[section][key] = $(id).checked; continue; }
    const raw = $(id).value;
    next[section][key] = type === 'year' ? (raw === '' ? null : Number(raw)) : raw;
  }
  return next;
}

// Rebuild any print preview that is open, so what is printed matches the dossier.
// A closed preview stays closed; the notified agenda shown in the agenda is not rebuilt.
function refreshPreviews() {
  minutesUi?.rebuild();
  agendaView?.rebuild();
  liasseView?.rebuild();
  notificationView?.rebuild();
}

function saveBase() {
  return unusableRaw === null ? dossier.revision : { unusableRaw };
}

function hideUnusableNotice() {
  $('unusable-download').hidden = true;
}

function downloadUnusable() {
  if (unusableRaw !== null) download(unusableRaw, 'agenisator-donnees-illisibles.txt', 'text/plain');
}

function persist(next) {
  // Deleted resolutions: their events move before the next remaining resolution.
  if (next.resolutions !== dossier.resolutions && next.attendance === dossier.attendance && next.resolutions?.items) {
    next = { ...next, attendance: reanchorEvents(next.attendance, dossier.resolutions.items, next.resolutions.items) };
  }
  const candidate = { ...next, revision: dossier.revision + 1 };
  const check = validateDossier(candidate);
  if (!check.ok) {
    notify(check.errors);
    return false;
  }
  const saved = commitDossier(storage, check.dossier, saveBase());
  if (!saved.ok) {
    unsaved = check.dossier;
    showSaveProblem(saved);
    return false;
  }
  dossier = check.dossier;
  unusableRaw = null;
  hideUnusableNotice();
  unsaved = null;
  showRunningTitleDefault();
  hideSaveProblem();
  notify([]);
  refreshPhase();
  publicationUi?.refresh();
  correspondenceUi?.refresh();
  annualResetUi?.refresh();
  refreshPreviews();
  return true;
}

function onEdit(ev) {
  // Typing a usual venue prefills an empty meeting place/host; typed meeting text is never overwritten.
  const venue = ev?.target?.id?.startsWith('building-preferred');
  const saved = persist(venue ? prefillVenue(readForm()) : readForm());
  if (venue && saved) render();
}

function download(text, filename, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCurrent() {
  download(exportDossier(dossier), `agenisator-dossier-${dossier.meeting.date || 'sans-date'}.json`);
}

function closePreview() {
  pendingImport = null;
  $('import-preview').hidden = true;
  $('import-file').value = '';
}

async function onImportFile(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const result = parseBackup(await file.text());
  if (!result.ok) {
    closePreview();
    notify(['Restauration refusée : ' + result.errors.join(' '), 'Le dossier actuel est inchangé.']);
    return;
  }
  notify([]);
  pendingImport = result.dossier;
  const b = result.dossier.building.name || '(sans nom)';
  const d = result.dossier.meeting.date || '(sans date)';
  $('import-preview-text').textContent = `Dossier à restaurer : immeuble « ${b} », assemblée du ${d}.`;
  $('import-preview').hidden = false;
}

function confirmImport() {
  if (!pendingImport) return;
  // Keep revisions increasing so a stale tab can be detected later.
  const replacement = { ...pendingImport, revision: dossier.revision + 1 };
  const saved = commitDossier(storage, replacement, saveBase());
  if (!saved.ok) {
    notify([saved.error, 'Le dossier actuel est conservé.']);
    return;
  }
  dossier = replacement;
  unusableRaw = null;
  hideUnusableNotice();
  closePreview();
  render();
  resolutionsView.render();
  registerUi.refresh();
  attendanceUi.refresh();
  correspondenceUi.refresh();
  publicationUi.refresh();
  ballotUi.refresh();
  minutesUi.refresh();
  annualResetUi.refresh();
  refreshPreviews();
  notify('Dossier restauré.', 'info');
}

function retrySave() {
  persist({ ...readForm(), resolutions: (unsaved || dossier).resolutions });
}

function exportUnsaved() {
  const d = unsaved || dossier;
  download(exportDossier(d), `agenisator-dossier-${d.meeting.date || 'sans-date'}.json`);
}

function reloadStored() {
  const loaded = loadDossier(storage);
  if (loaded.status !== 'ok') {
    notify('Impossible de recharger le dossier enregistré. Exportez vos modifications avant de continuer.');
    return;
  }
  dossier = loaded.dossier;
  unusableRaw = null;
  hideUnusableNotice();
  unsaved = null;
  hideSaveProblem();
  render();
  resolutionsView.render();
  registerUi.refresh();
  attendanceUi.refresh();
  correspondenceUi.refresh();
  publicationUi.refresh();
  ballotUi.refresh();
  minutesUi.refresh();
  annualResetUi.refresh();
  refreshPreviews();
  notify('Dossier rechargé depuis l\'enregistrement.', 'info');
}

function init() {
  installPrintUrl();
  nav = mountNav({
    onChange: (view) => {
      // In the AG view the agreed date, place, convened time and host are shown read-only (tickets 73, 119; the host is corrected in Préparation); the annexes are hidden (ticket 98).
      for (const id of ['meeting-date', 'meeting-place', 'meeting-opening', 'meeting-host']) $(id).readOnly = view === 'assemblee';
      $('meeting-type').disabled = view === 'assemblee';
      resolutionsView?.render();
      refreshPhase();
    },
  });
  for (const el of document.querySelectorAll('.print-help')) el.textContent = PRINT_HELP;
  document.querySelectorAll('[data-fr]').forEach((input) => bindFrDateTime(input, input.dataset.fr));
  const loaded = loadDossier(storage);
  if (loaded.status === 'ok') {
    dossier = loaded.dossier;
  } else {
    dossier = createEmptyDossier();
    if (loaded.status === 'corrupt') {
      if (typeof loaded.raw === 'string') {
        unusableRaw = loaded.raw;
        $('unusable-download').hidden = false;
      }
      // Do not overwrite the unreadable data until the secretary edits something.
      notify(['Le dossier enregistré est inutilisable : ' + loaded.errors.join(' '), 'Un dossier vide est affiché ; il remplacera les données illisibles à la première modification.']);
    }
  }
  $('unusable-download').addEventListener('click', downloadUnusable);
  render();
  const eventUi = initEventUi({ getDossier: () => dossier, commit: (next) => { const ok = persist(next); if (ok) attendanceUi?.refresh(); return ok; }, refresh: () => resolutionsView?.render() });
  resolutionsView = mountResolutions({
    container: $('resolutions'),
    getList: () => dossier.resolutions,
    commit: (list) => persist({ ...dossier, resolutions: list }),
    getKeys: () => (dossier.register?.keys ?? []).map((k) => ({ id: k, label: k })),
    hasBallots: (id) => hasRecordedBallots(dossier, id),
    getBallots: () => dossier.ballots.items,
    renderVote: (r, slot) => { ballotUi?.renderSlot(r, slot); if (r.kind === 'council' && r.rule !== 'information') councilUi?.renderSlot(r, slot); },
    eventRows: (id) => eventUi.rowsBefore(id),
    openEvent: (id) => eventUi.open(id),
  });
  const getKeys = () => (dossier.register?.keys ?? []).map((k) => ({ id: k, label: k }));
  mountResolutionModels({
    container: $('resolution-models'),
    getList: () => dossier.resolutions,
    commit: (list) => persist({ ...dossier, resolutions: list }),
    getKeys,
    onChange: () => resolutionsView.render(),
  });
  attendanceUi = initAttendanceUi({ getDossier: () => dossier, commit: (next) => persist(next) });
  correspondenceUi = initCorrespondenceUi({ container: $('correspondence-section'), getDossier: () => dossier, commit: (next) => persist(next) });
  ballotUi = initBallotUi({ getDossier: () => dossier, commit: (next) => { const ok = persist(next); if (ok) resolutionsView?.render(); return ok; } });
  resolutionsView.render();
  councilUi = initCouncilUi({
    getDossier: () => dossier,
    commit: (next) => { const ok = persist(next); if (ok) resolutionsView?.render(); return ok; },
    openBallot: (rid, cid) => ballotUi.openCandidate(rid, cid),
  });
  resolutionsView.render(); // council panels need councilUi
  registerUi = initRegisterUi({
    getDossier: () => dossier,
    commit: (next) => {
      const result = persist(next);
      resolutionsView.render(); // key options follow the register
      attendanceUi.refresh();
      correspondenceUi.refresh();
      ballotUi.refresh();
      return result;
    },
    notify,
  });
  annualResetUi = initAnnualResetUi({
    getDossier: () => dossier,
    commit: (next) => { const ok = persist(next); annualResetUi.refresh(); return ok; },
    exportCurrent,
    afterReset: () => {
      render();
      resolutionsView.render();
      registerUi.refresh();
      attendanceUi.refresh();
      correspondenceUi.refresh();
      publicationUi.refresh();
      ballotUi.refresh();
      minutesUi.refresh();
      refreshPreviews();
    },
  });
  minutesUi = initMinutesUi({ getDossier: () => dossier, commit: (next) => persist(next), afterFix: () => resolutionsView?.render() });
  agendaView = mountAgendaPreview({
    container: $('agenda-preview'), openButton: $('agenda-open'), closeButton: $('agenda-close'),
    printButton: $('agenda-print'), getDossier: () => dossier,
  });
  liasseView = mountLiasse({ section: $('liasse-section'), container: $('liasse-preview'), getDossier: () => dossier });
  notificationView = mountNotifications({ section: $('notification-section'), container: $('notification-preview'), getDossier: () => dossier, commit: (next) => persist(next) });
  publicationUi = initPublicationUi({
    container: $('publication-section'), getDossier: () => dossier,
    commit: (next) => { const ok = persist(next); registerUi.refresh(); return ok; }, showAgenda: (agenda) => agendaView.show(agenda, 'notified'),
  });
  $('dossier-form').addEventListener('input', onEdit);
  $('meeting-session-now').addEventListener('click', () => {
    const input = $('meeting-session-opened');
    input.value = clock(new Date());
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  wireSaveProblem({ onRetry: retrySave, onExport: exportUnsaved, onReload: reloadStored });
  $('export-button').addEventListener('click', exportCurrent);
  $('import-file').addEventListener('change', onImportFile);
  $('import-export-current').addEventListener('click', exportCurrent);
  $('import-confirm').addEventListener('click', confirmImport);
  $('import-cancel').addEventListener('click', closePreview);
  // Safety net for Ctrl+P: the printed page must reflect the current dossier.
  window.addEventListener('beforeprint', refreshPreviews);
}

init();
