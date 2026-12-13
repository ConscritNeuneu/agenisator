// « Après l'AG » view: panel and print preview of the notification letters (ticket 114).
// Ticket 116 adds the notification table (dates and formal override, saved in dossier.notifications).
// The first browser print (beforeprint) fills the empty dates of the previewed holders; opening alone records nothing.
import { setPrintPreview, setPreviewTitle } from './print-preview.js';
import { runningTitle } from './running-title.js';
import { LIASSE_HELP } from './liasse-ui.js';
import { liasseSource } from './liasse.js';
import { allNotificationDocuments } from './notification.js';
import { renderNotification } from './notification-ui.js';
import { pad } from './util.js';
import { bindFrDateTime } from './datetime-input.js';
import { channelDisplay } from './register.js';
import { setNotifiedOn, setForceFormal, stampPrintDate } from './notification-record.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Local calendar day, ISO.
export const todayIso = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export function renderNotifications(target, dossier, holderIds, today = todayIso()) {
  const source = liasseSource(dossier);
  const wanted = new Set(holderIds);
  const letters = allNotificationDocuments(dossier, { today, source }).filter((d) => wanted.has(d.holder.id));
  target.replaceChildren();
  for (const docs of letters) {
    const page = el('div', 'agenda-page notification-letter');
    page.dataset.holder = docs.holder.id;
    renderNotification(page, docs);
    target.append(page);
  }
  return source;
}

export function mountNotifications({ section, container, getDossier, commit = () => true }) {
  const $ = (sel, root = section) => root.querySelector(sel);
  const select = $('.notification-holder-select');
  const page = $('.notification-page', container);
  // null = closed; otherwise 'all' or a holder id.
  let mode = null;
  let stamping = false;

  const save = (notifications) => commit({ ...getDossier(), notifications });
  const previewIds = () => (mode === null ? [] : mode === 'all' ? getDossier().register.holders.map((h) => h.id) : [mode]);

  // One row per holder, kept between refreshes so typing and focus survive a save.
  const rows = new Map();
  const makeRow = (h) => {
    const tr = el('tr'); tr.dataset.holder = h.id;
    const cells = {};
    for (const k of ['name', 'email', 'channel', 'kind']) { cells[k] = el('td', `notification-cell-${k}`); }
    const forceBox = el('input'); forceBox.type = 'checkbox'; forceBox.className = 'notification-force';
    const forceTd = el('td'); const forceLabel = el('label'); forceLabel.append(forceBox, document.createTextNode(' Notification formelle'));
    forceTd.append(forceLabel);
    const date = el('input', 'notification-date');
    date.setAttribute('aria-label', 'Date de notification');
    bindFrDateTime(date, 'date');
    const dateTd = el('td'); dateTd.append(date);
    const today = el('button', 'notification-today', "Aujourd'hui"); today.type = 'button';
    const print = el('button', 'notification-row-print', 'Imprimer'); print.type = 'button';
    const todayTd = el('td'); todayTd.append(today);
    const printTd = el('td'); printTd.append(print);
    forceBox.addEventListener('change', () => { save(setForceFormal(getDossier().notifications ?? {}, h.id, forceBox.checked)); });
    date.addEventListener('change', () => { save(setNotifiedOn(getDossier().notifications ?? {}, h.id, date.value || null)); });
    today.addEventListener('click', () => { save(setNotifiedOn(getDossier().notifications ?? {}, h.id, todayIso())); });
    print.addEventListener('click', () => { select.value = h.id; mode = h.id; show(); });
    tr.append(cells.name, cells.email, cells.channel, cells.kind, forceTd, dateTd, todayTd, printTd);
    return { tr, cells, forceBox, date };
  };
  const renderTable = () => {
    const dossier = getDossier();
    const letters = new Map(allNotificationDocuments(dossier, { today: null }).map((d) => [d.holder.id, d]));
    const body = $('.notification-rows');
    const wanted = [];
    for (const h of dossier.register.holders) {
      if (!rows.has(h.id)) rows.set(h.id, makeRow(h));
      const r = rows.get(h.id);
      const entry = dossier.notifications?.[h.id];
      r.cells.name.textContent = h.name;
      r.cells.email.textContent = h.email ?? '';
      r.cells.channel.textContent = channelDisplay(h);
      r.cells.kind.textContent = letters.get(h.id)?.formal ? 'Notification formelle' : "Lettre d'information";
      r.forceBox.checked = Boolean(entry?.forceFormal);
      if (document.activeElement !== r.date && r.date.value !== (entry?.notifiedOn ?? '')) r.date.value = entry?.notifiedOn ?? '';
      wanted.push(r.tr);
    }
    for (const id of [...rows.keys()]) if (!dossier.register.holders.some((h) => h.id === id)) rows.delete(id);
    if (body.children.length !== wanted.length || wanted.some((tr, i) => body.children[i] !== tr)) body.replaceChildren(...wanted);
  };

  const show = () => {
    const dossier = getDossier();
    const ids = mode === 'all' ? dossier.register.holders.map((h) => h.id) : [mode];
    const source = renderNotifications(page, dossier, ids);
    setPrintPreview('notification', true);
    setPreviewTitle(runningTitle({ runningTitle: dossier.meeting.runningTitle, date: source.agenda.header.date, accountingYear: source.agenda.header.accountingYear }));
  };
  const close = () => { mode = null; setPrintPreview('notification', false); };

  const refresh = () => {
    const dossier = getDossier();
    const holders = dossier.register.holders;
    const kept = select.value;
    select.replaceChildren(...holders.map((h) => { const o = el('option', '', h.name); o.value = h.id; return o; }));
    if (holders.some((h) => h.id === kept)) select.value = kept;
    $('.notification-print-one').disabled = !holders.length;
    $('.notification-print-all').disabled = !holders.length;
    renderTable();
    if (mode === null || container.hidden || stamping) return;
    if (mode !== 'all' && !holders.some((h) => h.id === mode)) { close(); return; }
    const y = window.scrollY;
    show();
    window.scrollTo(window.scrollX, y);
  };

  $('.notification-print-one').addEventListener('click', () => { mode = select.value; show(); });
  $('.notification-print-all').addEventListener('click', () => { mode = 'all'; show(); });
  $('.notification-close', container).addEventListener('click', close);
  // The browser print (also Ctrl+P) fills the empty dates of the holders in the open preview.
  window.addEventListener('beforeprint', () => {
    if (mode === null || container.hidden) return;
    const dossier = getDossier();
    const next = stampPrintDate(dossier.notifications ?? {}, previewIds(), todayIso());
    if (next === dossier.notifications) return;
    stamping = true;
    try { save(next); } finally { stamping = false; }
  });
  $('.notification-print', container).addEventListener('click', () => window.print());
  $('.notification-help', container).textContent = LIASSE_HELP;
  refresh();
  return { refresh, rebuild: refresh };
}
