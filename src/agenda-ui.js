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

// `lead` is an optional bold label (« Projet de résolution : ») kept on the same page as what follows:
// it is placed inside the first paragraph, so the paragraph's orphan rule applies to it (Firefox
// does not honour break-after: avoid between the label and the next block in the print frame).
export function renderBlocks(target, blocks, lead = '') {
  let pending = lead;
  for (const block of blocks) {
    if (block.type === 'paragraph') {
      const p = el('p');
      if (pending) { p.append(el('span', 'agenda-label', pending), document.createElement('br')); pending = ''; }
      block.lines.forEach((line, i) => {
        if (i) p.append(document.createElement('br'));
        p.append(document.createTextNode(line));
      });
      target.append(p);
    } else {
      const table = el('table', 'agenda-table');
      // The label is the table's caption so that it cannot be separated from the table by a page break.
      if (pending) { table.append(el('caption', 'agenda-label', pending)); pending = ''; }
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
  if (pending) target.append(el('p', 'agenda-label', pending));
}

export function renderAgenda(target, agenda) {
  const h = agenda.header;
  target.replaceChildren();
  target.append(el('h1', 'agenda-title', 'ORDRE DU JOUR'));
  if (h.meetingType) target.append(el('p', 'agenda-subtitle', `de l'assemblée générale ${h.meetingType}`));
  const details = el('ul', 'agenda-details');
  const rows = [
    ['Date', frDate(h.date)],
    ['Heure de convocation', h.openingTime],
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
    // Section headings go inside the keep box of the first heading that follows (Firefox ignores
    // break-after: avoid), so they never end a page.
    const sections = entryHeadings(entry).map((title) => el('div', 'agenda-section', title));
    const li = el('li', 'agenda-item');
    // Firefox does not honour break-after: avoid, so a heading, its procedure line and the first
    // paragraph that follows are wrapped in one box that is not split across pages.
    const keep = (target, headEls, preamble, blocks, lead) => {
      const rest = el('div');
      renderPreamble(rest, preamble);
      renderBlocks(rest, blocks, lead);
      const head = el('div', 'agenda-keep');
      head.append(...sections.splice(0), ...headEls);
      let first = rest.firstElementChild;
      if (first?.classList.contains('agenda-preamble')) first = first.firstElementChild;
      if (first?.tagName === 'P') head.append(first);
      target.append(head, ...rest.childNodes);
    };
    if (entry.kind === 'single') {
      const { item } = entry;
      keep(li, [heading('h2', item.label, item.title), procedureLine(item.procedure)], item.preambleBlocks, item.blocks, isInformation(item) ? '' : 'Projet de résolution :');
    } else {
      li.classList.add('agenda-group');
      // The group heading, its procedure line and label stay with the first member's heading.
      const groupHead = [heading('h2', entry.number, entry.name)];
      // A group without a name prints the first title; the secretary is told on screen only.
      if (entry.unnamed && !agenda.notified) groupHead.push(el('p', 'agenda-nudge', 'Ce groupe n\'a pas de nom : le titre de la première résolution est utilisé. Renseignez « Nom du groupe » dans la liste de travail.'));
      if (entry.procedure) groupHead.push(procedureLine(entry.procedure));
      if (!entry.members.every(isInformation)) groupHead.push(label('Projets de résolution :'));
      entry.members.forEach((m, k) => {
        const sub = el('div', 'agenda-member');
        keep(sub, [...(k === 0 ? groupHead : []), heading('h3', m.label, m.title), ...(entry.procedure ? [] : [procedureLine(m.procedure)])], m.preambleBlocks, m.blocks, '');
        li.append(sub);
      });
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
  // 'live' = built from the current dossier; 'notified' = the frozen notified snapshot, never rebuilt.
  let source = 'live';
  const show = (agenda, from = 'live') => {
    source = from;
    renderAgenda(page, agenda);
    const title = runningTitle({ runningTitle: getDossier().meeting.runningTitle, date: agenda.header.date, accountingYear: agenda.header.accountingYear, type: agenda.header.meetingType });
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
  // Refresh an open live agenda after a change; the notified snapshot is left untouched.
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
