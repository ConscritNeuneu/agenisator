// DOM for the liasse panel and preview. Read-only: never commits or saves anything.
// One print document: for each co-owner, convocation, agenda, pouvoir, intentions de vote, mail-in form,
// each starting on a new page. The agenda is rendered without the fixed running footer of print-frame.js
// (a fixed footer would repeat on every page of the whole print).
import { renderAgenda } from './agenda-ui.js';
import { setPrintPreview, setPreviewTitle } from './print-preview.js';
import { runningTitle } from './running-title.js';
import { liasseSource, holderDocuments, holdersWithoutAddress } from './liasse.js';
import { renderConvocation } from './liasse-convocation-ui.js';
import { renderPouvoir } from './liasse-pouvoir-ui.js';
import { renderIntentions } from './liasse-intentions-ui.js';
import { renderMailIn } from './liasse-mailin-ui.js';

export const DRAFT_NOTICE = 'Ordre du jour non notifié : la liasse est un aperçu de travail.';
export const LIASSE_HELP = 'Pour imprimer la liasse, décochez l\'option « Imprimer les en-têtes et pieds de page » de la fenêtre d\'impression de Firefox : aucune numérotation de page n\'est ajoutée par le navigateur.';

// Documents in print order. `render(target, docs, source)` fills one page-broken block.
export const LIASSE_DOCUMENTS = [
  { id: 'convocation', render: renderConvocation },
  { id: 'agenda', render: (target, docs, source) => renderAgenda(target, source.agenda) },
  { id: 'pouvoir', render: renderPouvoir },
  { id: 'intentions', render: renderIntentions },
  { id: 'mailin', render: renderMailIn },
];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export const LIASSE_LABELS = {
  convocation: 'Convocation',
  agenda: 'Ordre du jour',
  pouvoir: 'Pouvoir',
  intentions: 'Intentions de vote',
  mailin: 'Formulaire de vote par correspondance',
};
export const NO_DOCUMENT_HINT = 'Cochez au moins un document pour imprimer.';

// Documents to print, in LIASSE_DOCUMENTS order. Without docIds, every document.
export function selectDocuments(docIds) {
  if (!docIds) return LIASSE_DOCUMENTS;
  const wanted = new Set(docIds);
  return LIASSE_DOCUMENTS.filter((doc) => wanted.has(doc.id));
}

export function renderLiasse(target, dossier, holderIds, docIds) {
  const documents = selectDocuments(docIds);
  const source = liasseSource(dossier);
  target.replaceChildren();
  for (const id of holderIds) {
    const docs = holderDocuments(dossier, id, source);
    if (!docs) continue;
    const bundle = el('div', 'liasse-holder');
    bundle.dataset.holder = id;
    for (const doc of documents) {
      const page = el('div', `liasse-doc agenda-page liasse-doc-${doc.id}`);
      page.dataset.doc = doc.id;
      doc.render(page, docs, source);
      bundle.append(page);
    }
    target.append(bundle);
  }
  return source;
}

export function mountLiasse({ section, container, getDossier }) {
  const $ = (sel, root = section) => root.querySelector(sel);
  const select = $('.liasse-holder-select');
  const page = $('.liasse-page', container);
  // null = closed; otherwise 'all' or a holder id.
  let mode = null;

  // Session-only selection of documents (not saved anywhere).
  const picks = $('.liasse-picks');
  const boxes = [];
  for (const doc of LIASSE_DOCUMENTS) {
    const label = el('label', 'liasse-pick');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = true;
    box.dataset.doc = doc.id;
    label.append(box, ` ${LIASSE_LABELS[doc.id]}`);
    picks.append(label);
    boxes.push(box);
  }
  const allBox = $('.liasse-pick-all');
  const selectedIds = () => boxes.filter((b) => b.checked).map((b) => b.dataset.doc);
  const syncPicks = () => {
    const n = selectedIds().length;
    allBox.checked = n === boxes.length;
    allBox.indeterminate = n > 0 && n < boxes.length;
  };

  const warning = (dossier) => {
    const missing = holdersWithoutAddress(dossier);
    for (const box of [$('.liasse-address-warning'), $('.liasse-address-warning', container)]) {
      box.hidden = !missing.length;
      box.textContent = missing.length ? `Copropriétaires sans adresse (et aucune adresse postale par défaut dans « Immeuble ») : ${missing.map((h) => h.name).join(', ')}.` : '';
    }
  };

  const show = () => {
    const dossier = getDossier();
    const ids = mode === 'all' ? dossier.register.holders.map((h) => h.id) : [mode];
    const source = renderLiasse(page, dossier, ids, selectedIds());
    container.querySelector('.liasse-draft-mark').hidden = !source.draft;
    $('.liasse-draft-notice', container).hidden = !source.draft;
    warning(dossier);
    setPrintPreview('liasse', true);
    setPreviewTitle(runningTitle({ runningTitle: dossier.meeting.runningTitle, date: source.agenda.header.date, accountingYear: source.agenda.header.accountingYear }));
  };

  // Keeps the selection when the register changes; follows the dossier while a preview is open.
  const refresh = () => {
    const dossier = getDossier();
    const holders = dossier.register.holders;
    const kept = select.value;
    select.replaceChildren(...holders.map((h) => { const o = el('option', '', h.name); o.value = h.id; return o; }));
    if (holders.some((h) => h.id === kept)) select.value = kept;
    const none = !selectedIds().length;
    $('.liasse-print-one').disabled = !holders.length || none;
    $('.liasse-print-all').disabled = !holders.length || none;
    $('.liasse-pick-hint').hidden = !none;
    $('.liasse-draft-notice').hidden = !!dossier.publications.notified;
    warning(dossier);
    if (mode === null || container.hidden) return;
    if (mode !== 'all' && !holders.some((h) => h.id === mode)) { close(); return; }
    const y = window.scrollY;
    show();
    window.scrollTo(window.scrollX, y);
  };
  const close = () => { mode = null; setPrintPreview('liasse', false); };

  const onPick = () => { syncPicks(); refresh(); };
  for (const box of boxes) box.addEventListener('change', onPick);
  allBox.addEventListener('change', () => { for (const box of boxes) box.checked = allBox.checked; onPick(); });
  syncPicks();
  $('.liasse-print-one').addEventListener('click', () => { mode = select.value; show(); });
  $('.liasse-print-all').addEventListener('click', () => { mode = 'all'; show(); });
  $('.liasse-close', container).addEventListener('click', close);
  $('.liasse-print', container).addEventListener('click', () => window.print());
  for (const p of document.querySelectorAll('.liasse-help')) p.textContent = LIASSE_HELP;
  refresh();
  return { refresh, rebuild: refresh };
}
