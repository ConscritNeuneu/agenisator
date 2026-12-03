// DOM for the agenda preview/print. Read-only: never commits or saves anything.
// Entered content is only put into the page with textContent.
import { buildAgenda, draftsNote, agendaEntries, entryHeadings, isInformation } from './agenda.js';
import { printLabel } from './resolutions.js';
import { setPrintPreview, setPreviewTitle } from './print-preview.js';
import { wrapInFrame } from './print-frame.js';
import { runningTitle } from './running-title.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function frDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

// Optional context printed before the draft resolution; nothing at all when empty.
function renderPreamble(target, blocks) {
  if (!blocks?.length) return;
  const box = el('div', 'agenda-preamble');
  renderBlocks(box, blocks);
  target.append(box);
}

export function renderBlocks(target, blocks) {
  for (const block of blocks) {
    if (block.type === 'paragraph') {
      const p = el('p');
      block.lines.forEach((line, i) => {
        if (i) p.append(document.createElement('br'));
        p.append(document.createTextNode(line));
      });
      target.append(p);
    } else {
      const table = el('table', 'agenda-table');
      const head = el('tr');
      for (const c of block.header) head.append(el('th', '', c));
      table.append(el('thead', '', ''), el('tbody'));
      table.tHead.append(head);
      for (const row of block.rows) {
        const tr = el('tr');
        for (const c of row) tr.append(el('td', '', c));
        table.tBodies[0].append(tr);
      }
      target.append(table);
    }
  }
}

export function renderAgenda(target, agenda) {
  const h = agenda.header;
  target.replaceChildren();
  target.append(el('h1', 'agenda-title', 'ORDRE DU JOUR'));
  if (agenda.edition) target.append(el('p', 'agenda-edition', `Édition ${agenda.edition.number} notifiée le ${frDate(agenda.edition.notifiedAt)}`));
  target.append(el('p', 'agenda-building', [h.buildingName, h.buildingAddress].filter(Boolean).join(' — ')));
  const details = el('ul', 'agenda-details');
  const rows = [
    ['Date', frDate(h.date)],
    ['Heure', h.openingTime],
    ['Lieu', h.place],
    ['Hôte', h.host],
    ['Exercice comptable', h.accountingYear === null ? '' : String(h.accountingYear)],
    ['Budget', h.budgetYear === null ? '' : String(h.budgetYear)],
  ];
  for (const [k, v] of rows) if (v) details.append(el('li', '', `${k} : ${v}`));
  target.append(details);
  const list = el('ol', 'agenda-items');
  const heading = (tag, label, title) => el(tag, '', `${printLabel(label)} –  ${title}`);
  const procedureLine = (text) => el('p', 'agenda-procedure', text);
  const label = (text) => el('p', 'agenda-label', text);
  for (const entry of agendaEntries(agenda.items)) {
    for (const title of entryHeadings(entry)) list.append(el('li', 'agenda-section', title));
    const li = el('li', 'agenda-item');
    if (entry.kind === 'single') {
      const { item } = entry;
      li.append(heading('h2', item.label, item.title), procedureLine(item.procedure));
      renderPreamble(li, item.preambleBlocks);
      if (!isInformation(item)) li.append(label('Projet de résolution :'));
      renderBlocks(li, item.blocks);
    } else {
      li.classList.add('agenda-group');
      li.append(heading('h2', entry.number, entry.name));
      // A group without a name prints the first title; the secretary is told on screen only.
      if (entry.unnamed && !agenda.edition) li.append(el('p', 'agenda-nudge', 'Ce groupe n\'a pas de nom : le titre de la première résolution est utilisé. Renseignez « Nom du groupe » dans la liste de travail.'));
      if (entry.procedure) li.append(procedureLine(entry.procedure));
      if (!entry.members.every(isInformation)) li.append(label('Projets de résolution :'));
      for (const m of entry.members) {
        const sub = el('div', 'agenda-member');
        sub.append(heading('h3', m.label, m.title));
        if (!entry.procedure) sub.append(procedureLine(m.procedure));
        renderPreamble(sub, m.preambleBlocks);
        renderBlocks(sub, m.blocks);
        li.append(sub);
      }
    }
    list.append(li);
  }
  target.append(list);
}

// Toggling the preview only shows or hides the page; the dossier is never touched.
export function mountAgendaPreview({ container, openButton, closeButton, printButton, getDossier }) {
  const page = container.querySelector('.agenda-page');
  const setOpen = (open) => {
    setPrintPreview('agenda', open);
  };
  const note = container.querySelector('.agenda-drafts-note');
  // 'live' = built from the current dossier; 'edition' = a frozen published edition, never rebuilt.
  let source = 'live';
  const show = (agenda, from = 'live') => {
    source = from;
    renderAgenda(page, agenda);
    const title = runningTitle({ runningTitle: getDossier().meeting.runningTitle, date: agenda.header.date, accountingYear: agenda.header.accountingYear });
    wrapInFrame(page, title);
    // Screen-only note (it sits in the actions bar, which is not printed).
    const omitted = agenda.omittedDrafts ?? [];
    note.hidden = !omitted.length;
    note.textContent = omitted.length ? draftsNote(omitted) : '';
    const warns = agenda.warnings ?? [];
    const list = container.querySelector('.agenda-warnings');
    list.hidden = !warns.length;
    list.replaceChildren(...warns.map((w) => el('li', '', w)));
    setOpen(true);
    setPreviewTitle(title);
  };
  // Refresh an open live agenda after a change; a published edition is left untouched.
  const rebuild = () => {
    if (container.hidden || source !== 'live') return;
    const y = window.scrollY;
    show(buildAgenda(getDossier()), 'live');
    window.scrollTo(window.scrollX, y);
  };
  openButton.addEventListener('click', () => show(buildAgenda(getDossier())));
  closeButton.addEventListener('click', () => setOpen(false));
  printButton.addEventListener('click', () => window.print());
  return { show, rebuild };
}
