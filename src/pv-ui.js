// DOM for the minutes (PV): editing form and read-only print preview.
// Entered content is only put into the page with textContent. Preview never saves anything.
import { buildMinutes } from './pv.js';
import { pvVoteLines, nf } from './vote-wording.js';
import { completeVotedDrafts } from './ballots.js';
import { setPrintPreview, setPreviewTitle } from './print-preview.js';
import { wrapInFrame } from './print-frame.js';
import { runningTitle } from './running-title.js';
import { renderBlocks } from './agenda-ui.js';
import { createEmptyMinutes } from './minutes.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const holderList = (list) => list.map((h) => `${h.name} (${nf(h.weight)})`).join(', ');

// "Vote POUR : 3 copropriétaires ..." -> bold label in a fixed-width column, then the value.
function voteLine(line) {
  const row = el('p', 'pv-count pv-vote-line');
  const at = line.text.indexOf(' : ');
  if (at < 0) { row.append(el('span', 'pv-vote-value', line.text)); return row; }
  row.append(el('span', 'pv-vote-label', `${line.text.slice(0, at)} :`), document.createTextNode(' '), el('span', 'pv-vote-value', line.text.slice(at + 3)));
  return row;
}

function voteLinesOf(b) {
  const box = el('div', 'pv-vote-lines');
  for (const line of pvVoteLines(b)) box.append(voteLine(line));
  if (b.correspondence.voters.count) {
    const n = b.correspondence.voters;
    box.append(el('p', 'pv-correspondence', `Dont ${n.count} copropriétaire${n.count > 1 ? 's' : ''} ayant voté par correspondance, représentant ${nf(n.weight)} tantièmes.`));
  }
  if (b.defaillants.length) {
    box.append(el('p', 'pv-named pv-defaillants', `Copropriétaires assimilés à défaillants (article 17-1 A, vote favorable par correspondance sur une résolution amendée) : ${holderList(b.defaillants)}.`));
  }
  return box;
}

// Bordered centred box: requirement then outcome. Never carries override data.
function resultBox(lines) {
  const box = el('div', 'pv-result-box');
  for (const [cls, text] of lines) if (text) box.append(el('p', cls, text));
  return box;
}

// Vote lines and box kept together on one page.
function renderBallot(li, b) {
  const wrap = el('div', 'pv-ballot');
  wrap.append(voteLinesOf(b), resultBox([['pv-requirement', b.requirement], ['pv-outcome', b.outcomeLabel]]));
  li.append(wrap);
}

const INFO_SINGULAR = 'Résolution n\'ayant pas fait l\'objet d\'un vote';
const INFO_PLURAL = 'Résolutions n\'ayant pas fait l\'objet d\'un vote';

function candidateList(li, cls, heading, candidates) {
  // The heading is kept with the first candidate: Firefox ignores break-after on its own.
  const keep = el('div', 'pv-keep');
  keep.append(el('p', 'pv-council-heading', heading));
  let ul = el('ul', cls);
  keep.append(ul);
  li.append(keep);
  candidates.forEach((cand, i) => {
    const item = el('li', 'pv-candidate');
    item.append(el('p', 'pv-candidate-name', cand.reason === 'Non éligible' ? `${cand.name} (non éligible)` : cand.name));
    for (const rd of cand.rounds) {
      if (rd.roundLabel) item.append(el('p', 'pv-round', rd.roundLabel));
      item.append(voteLinesOf(rd.ballot));
    }
    if (i === 1) { ul = el('ul', cls); li.append(ul); }
    ul.append(item);
  });
}

// Council: text, one box, the elected candidates then the others, then the closing sentence of the text.
function renderCouncil(li, c, blocks) {
  const closing = blocks.length > 1 && blocks[blocks.length - 1].type === 'paragraph' ? blocks[blocks.length - 1] : null;
  renderBlocks(li, closing ? blocks.slice(0, -1) : blocks);
  const adopted = c.candidates.filter((x) => x.ballot.adopted).length;
  const last = c.candidates[0]?.ballot;
  li.append(resultBox([['pv-requirement', last?.requirement], ['pv-outcome', adopted > 1 ? 'Résolutions adoptées' : adopted === 1 ? 'Résolution adoptée' : 'Résolution rejetée']]));
  const inList = (x) => (c.reviewed ? x.status === 'elected' : x.status === 'adopted');
  const yes = c.candidates.filter(inList);
  const no = c.candidates.filter((x) => !inList(x));
  if (yes.length) candidateList(li, 'pv-council-list pv-council-elected', c.reviewed ? 'Sont élus :' : 'Ont réuni la majorité requise :', yes);
  if (no.length) candidateList(li, 'pv-council-list pv-council-not-elected', c.reviewed ? 'Ne sont pas élus :' : 'N\'ont pas réuni la majorité requise :', no);
  if (c.reviewed) {
    // Internal verification: on screen only.
    li.append(el('p', 'pv-council-seats pv-screen-only', `Nombre de sièges : ${c.seats}. Éligibilité et sièges vérifiés par le secrétaire.`));
    if (c.noMember) li.append(el('p', 'pv-council-none', 'Aucun membre du conseil syndical n\'a pu être désigné.'));
    if (c.notes) li.append(el('p', 'pv-council-notes', c.notes));
  }
  if (closing) renderBlocks(li, [closing]);
}

function para(target, cls, text) {
  for (const line of text.split('\n')) if (line.trim()) target.append(el('p', cls, line));
}

const holderNames = (holders) => holders.map((x) => `${x.name} (${nf(x.weight)})${x.proxy ? ` (représenté par ${x.proxy})` : ''}`).join(', ');

export function renderMinutes(target, pv) {
  target.replaceChildren();
  const title = el('div', 'pv-title');
  for (const line of pv.intro.title) title.append(el('p', '', line));
  target.append(title);
  para(target, 'pv-intro', pv.intro.paragraph);
  target.append(el('p', 'pv-intro', 'Après vérification de la feuille de présence signée en entrant en séance, il est constaté que :'));

  const a = pv.attendance;
  const countText = (n, w) => `${nf(n)}/${nf(a.total.count)} copropriétaires représentant ${nf(w)}/${nf(a.total.weight)} tantièmes`;
  const groupLine = (g) => {
    const p = el('p', 'pv-attendance');
    p.append(el('strong', '', `${g.label} : `));
    p.append(document.createTextNode(`${countText(g.count, g.weight)}${g.holders.length ? ` : ${holderNames(g.holders)}` : ''}${g.holders.length ? '' : '.'}`));
    target.append(p);
  };
  for (const g of a.groups) {
    if (g.kind === 'correspondence' && !g.holders.length) continue;
    if (g.kind === 'absent') target.append(el('p', 'pv-attendance pv-participating', `Sont présents ou représentés : ${countText(a.participating.count, a.participating.weight)}.`));
    groupLine(g);
  }
  if (a.blankProxyAllocator) target.append(el('p', '', `Pouvoirs en blanc attribués par : ${a.blankProxyAllocator}.`));
  target.append(el('p', 'pv-attendance pv-constitution', `L'assemblée générale, se trouvant régulièrement constituée avec ${nf(a.participating.weight)}/${nf(a.total.weight)} tantièmes généraux et ${nf(a.participating.count)}/${nf(a.total.count)} copropriétaires présents ou représentés, peut valablement délibérer.`));
  if (pv.lateArrivals.length) {
    target.append(el('p', 'pv-attendance pv-late-title', 'Copropriétaires arrivés en cours d\'assemblée :'));
    for (const l of pv.lateArrivals) target.append(el('p', 'pv-attendance pv-late', `${l.label} : ${holderNames(l.people)}`));
  }

  const list = el('div', 'pv-items');
  for (const item of pv.items) {
    const li = el('div', `pv-item pv-${item.kind}`);
    if (item.kind === 'event') {
      li.append(el('p', 'pv-event-prose', item.prose));
      list.append(li);
      continue;
    }
    const second = item.round === 2;
    const title = item.letter ? `${item.printLabel} – ${item.title}` : item.title;
    // Keep the heading with the first paragraph: Firefox ignores break-after on its own.
    const head = el('div', 'pv-head');
    if (item.band) head.append(el('div', 'pv-band', `Résolution n°${String(item.number).padStart(2, '0')}`));
    if (second) head.append(el('h4', 'pv-round', item.letter ? `${item.printLabel} – ${item.roundHeading}` : item.roundHeading));
    else {
      head.append(el('h3', item.letter ? 'pv-sub' : 'pv-title-line', title));
      if (item.agendaReference) head.append(el('p', 'pv-agenda-reference', item.agendaReference));
    }
    const blocks = item.kind === 'council' ? [] : item.blocks;
    const firstIsParagraph = blocks[0]?.type === 'paragraph';
    if (firstIsParagraph) renderBlocks(head, blocks.slice(0, 1));
    li.append(head);
    renderBlocks(li, firstIsParagraph ? blocks.slice(1) : blocks);
    if (!second && item.roundLabel) li.append(el('h4', 'pv-round', item.roundLabel));
    // Vote time: kept in the data and visible on screen, not printed.
    if (item.time) li.append(el('p', 'pv-time pv-screen-only', `À ${item.time.replace(':', ' h ')}.`));
    if (item.kind === 'dismissed') li.append(el('p', 'pv-outcome pv-withdrawn', item.withdrawal));
    else if (item.kind === 'information') { if (item.infoBox) li.append(resultBox([['pv-outcome', item.infoBox === 'plural' ? INFO_PLURAL : INFO_SINGULAR]])); }
    else if (item.kind === 'council') renderCouncil(li, item.council, item.blocks);
    else if (item.kind === 'no-decision') {
      if (item.noDecision.firstRound) {
        li.append(el('p', 'pv-count', 'Un premier tour a eu lieu avant que la question ne soit retirée ou reportée :'));
        renderBallot(li, item.noDecision.firstRound);
      }
      li.append(el('p', 'pv-outcome', `Aucune décision n'a été prise sur cette question. Motif : ${item.noDecision.reason}`));
    } else renderBallot(li, item.ballot);
    if (item.bureauSentence) li.append(el('p', 'pv-bureau-sentence', item.bureauSentence));
    if (item.passerelleNote) li.append(el('p', 'pv-passerelle', item.passerelleNote));
    list.append(li);
  }
  target.append(list);
  if (!pv.items.length) target.append(el('p', '', 'Aucune délibération enregistrée.'));

  // The heading is kept with the first entry: Firefox ignores break-after on its own.
  const noteList = (title, texts) => {
    if (!texts.length) return;
    const keep = el('div', 'pv-keep');
    keep.append(el('h2', 'pv-section', title));
    const ul = el('ul');
    texts.forEach((t, i) => {
      const li = el('li', '', t);
      if (i === 0) { const first = el('ul'); first.append(li); keep.append(first); } else ul.append(li);
    });
    target.append(keep);
    if (texts.length > 1) target.append(ul);
  };
  noteList('Réserves', pv.reservations);
  noteList('Incidents', pv.incidents);
  target.append(el('p', 'pv-feuille', pv.feuille));
  if (pv.closingSentence) para(target, 'pv-closing', pv.closingSentence);
  const sig = pv.signatures;
  const sigs = el('div', 'pv-signatures');
  const block = (cls, role, names) => {
    const b = el('div', `pv-signature ${cls}`);
    b.append(el('p', 'pv-signature-role', role));
    for (const n of names) b.append(el('p', 'pv-signature-name', n));
    b.append(el('div', 'pv-signature-space'));
    return b;
  };
  sigs.append(block('pv-sig-left', sig.president.role, [sig.president.name].filter(Boolean)));
  sigs.append(block('pv-sig-centre', sig.scrutateurs.role, sig.scrutateurs.names));
  sigs.append(block('pv-sig-right', sig.secretary.role, [sig.secretary.name].filter(Boolean)));
  if (sig.syndic) sigs.append(block('pv-sig-syndic', sig.syndic.role, [sig.syndic.name].filter(Boolean)));
  target.append(sigs);
  if (pv.legalRemarks) {
    const legal = el('div', 'pv-legal');
    const first = el('p', 'pv-legal-first');
    first.append(el('strong', '', 'Important : '));
    const lines = pv.legalRemarks.split('\n').filter((l) => l.trim());
    first.append(document.createTextNode(lines[0] ?? ''));
    legal.append(first);
    for (const l of lines.slice(1)) legal.append(el('p', '', l));
    target.append(legal);
  }
  if (pv.closingRemarks) para(target, 'pv-remarks', pv.closingRemarks);
}

function renderWarnings(target, warnings, draftVotedCount = 0, onFixDrafts = null) {
  target.replaceChildren();
  target.hidden = warnings.length === 0;
  if (!warnings.length) return;
  if (draftVotedCount > 0 && onFixDrafts) {
    const fix = el('p', 'pv-fix-drafts', `${draftVotedCount} résolution(s) votée(s) mais en brouillon : `);
    const btn = el('button', 'pv-fix-drafts-btn', 'Les passer en Terminée');
    btn.type = 'button';
    btn.addEventListener('click', onFixDrafts);
    fix.append(btn);
    target.append(fix);
  }
  target.append(el('strong', '', 'Points à vérifier avant impression :'));
  const ul = el('ul');
  for (const w of warnings) ul.append(el('li', '', w));
  target.append(ul);
}

const TEXT_IDS = {
  'pv-president': ['roles', 'president'], 'pv-scrutateur1': ['roles', 'scrutateur1'], 'pv-scrutateur2': ['roles', 'scrutateur2'],
  'pv-secretary': ['roles', 'secretary'], 'pv-syndic': ['roles', 'syndic'],
  'pv-reservations': ['reservations'], 'pv-incidents': ['incidents'], 'pv-legal': ['legalRemarks'],
  'pv-opening-text': ['openingText'], 'pv-closing-text': ['closingText'], 'pv-closing-remarks': ['closingRemarks'],
};
const BOOL_IDS = { 'pv-syndic-is-secretary': ['roles', 'syndicIsSecretary'], 'pv-additional-syndic': ['roles', 'additionalSyndicBlock'], 'pv-feuille-external': ['feuilleExternal'], 'pv-bureau-sentence': ['bureauCorrespondenceSentence'] };

// Editing form and preview. Handlers read fresh state at event time (getDossier).
export function initMinutesUi({ getDossier, commit, afterFix = () => {} }) {
  const $ = (id) => document.getElementById(id);
  const get = (m, path) => path.reduce((o, k) => o[k], m);
  const set = (m, path, v) => { const o = path.slice(0, -1).reduce((x, k) => x[k], m); o[path[path.length - 1]] = v; };

  function refresh() {
    const m = getDossier().minutes ?? createEmptyMinutes();
    for (const [id, path] of Object.entries(TEXT_IDS)) $(id).value = get(m, path);
    for (const [id, path] of Object.entries(BOOL_IDS)) $(id).checked = get(m, path);
    $('pv-secretary-row').hidden = m.roles.syndicIsSecretary;
  }
  function onEdit() {
    const d = getDossier();
    const m = structuredClone(d.minutes);
    for (const [id, path] of Object.entries(TEXT_IDS)) set(m, path, $(id).value);
    for (const [id, path] of Object.entries(BOOL_IDS)) set(m, path, $(id).checked);
    $('pv-secretary-row').hidden = m.roles.syndicIsSecretary;
    commit({ ...d, minutes: m });
  }
  $('minutes-section').addEventListener('input', onEdit);
  $('minutes-section').addEventListener('change', onEdit);

  const container = $('pv-preview');
  const page = container.querySelector('.pv-page');
  const setOpen = (open) => {
    setPrintPreview('pv', open);
  };
  function showPreview() {
    const pv = buildMinutes(getDossier());
    renderWarnings($('pv-warnings'), pv.warnings, pv.draftVotedIds.length, () => {
      if (commit(completeVotedDrafts(getDossier()))) afterFix();
    });
    renderMinutes(page, pv);
    const title = runningTitle({ runningTitle: getDossier().meeting.runningTitle, date: pv.header.date, accountingYear: pv.header.accountingYear, type: pv.header.meetingType });
    wrapInFrame(page, title);
    return title;
  }
  // Rebuild only a preview that is already open, keeping the scroll position.
  function rebuild() {
    if (container.hidden) return;
    const y = window.scrollY;
    setPreviewTitle(showPreview());
    window.scrollTo(window.scrollX, y);
  }
  $('pv-open').addEventListener('click', () => {
    const title = showPreview();
    setOpen(true);
    setPreviewTitle(title);
  });
  $('pv-close').addEventListener('click', () => setOpen(false));
  $('pv-print').addEventListener('click', () => window.print());
  refresh();
  return { refresh, rebuild };
}
