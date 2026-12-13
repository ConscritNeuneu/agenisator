// « Après l'AG » view: panel and print preview of the notification letters (ticket 114).
// Read-only: never commits or saves anything. The notification table and its dates come with ticket 116.
import { setPrintPreview, setPreviewTitle } from './print-preview.js';
import { runningTitle } from './running-title.js';
import { LIASSE_HELP } from './liasse-ui.js';
import { liasseSource } from './liasse.js';
import { allNotificationDocuments } from './notification.js';
import { renderNotification } from './notification-ui.js';
import { pad } from './util.js';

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

export function mountNotifications({ section, container, getDossier }) {
  const $ = (sel, root = section) => root.querySelector(sel);
  const select = $('.notification-holder-select');
  const page = $('.notification-page', container);
  // null = closed; otherwise 'all' or a holder id.
  let mode = null;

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
    if (mode === null || container.hidden) return;
    if (mode !== 'all' && !holders.some((h) => h.id === mode)) { close(); return; }
    const y = window.scrollY;
    show();
    window.scrollTo(window.scrollX, y);
  };

  $('.notification-print-one').addEventListener('click', () => { mode = select.value; show(); });
  $('.notification-print-all').addEventListener('click', () => { mode = 'all'; show(); });
  $('.notification-close', container).addEventListener('click', close);
  $('.notification-print', container).addEventListener('click', () => window.print());
  $('.notification-help', container).textContent = LIASSE_HELP;
  refresh();
  return { refresh, rebuild: refresh };
}
