// Liasse document: Formulaire de vote par correspondance (ticket 81).
// `docs` is the object returned by holderDocuments() (src/liasse.js); entered text goes in with textContent only.
// Layout: page 1 identification and signature; then a table (identification block and header row repeated
// on every page, rows never split); a final page with the legal recap (src/liasse-mailin-legal.js).
import { printLabel } from './resolutions.js';
import { longDate } from './running-title.js';
import { holderWording } from './liasse-proxy-text.js';
import { LEGAL_INTRO, LEGAL_TEXTS } from './liasse-mailin-legal.js';

export const TITLE = 'FORMULAIRE DE VOTE PAR CORRESPONDANCE';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// « 18 h 45 » from "18:45"; empty when unknown.
const frTime = (iso) => { const m = /^(\d{2}):(\d{2})$/.exec(iso ?? ''); return m ? `${Number(m[1])} h ${m[2]}` : ''; };

// Lines with a bold label, e.g. « Objet : » followed by a value.
function field(box, label, ...values) {
  box.append(el('p', 'liasse-mailin-label', label));
  for (const v of values) if (v) box.append(el('p', '', v));
}

function frontPage(target, docs) {
  const m = docs.meeting;
  const kind = m.type === 'extraordinaire' ? 'extraordinaire' : 'ordinaire';
  target.append(el('h1', 'liasse-mailin-title', TITLE));
  const box = el('div', 'liasse-mailin-box');
  field(box, 'Objet :', `Assemblée générale ${kind} des copropriétaires de ${docs.building.name || '(immeuble non renseigné)'}`);
  field(box, 'Date et lieu :', longDate(m.date) ? `Le ${longDate(m.date)}` : '(date non renseignée)', frTime(m.openingTime) && `À ${frTime(m.openingTime)}`, [m.host, m.place].filter(Boolean).join(', '));
  target.append(box);

  const to = el('div', 'liasse-mailin-to');
  to.append(el('p', 'liasse-mailin-label', 'Ce formulaire doit être adressé à :'));
  for (const line of [docs.syndic.name, ...docs.syndic.address, docs.syndic.email]) if (line) to.append(el('p', '', line));
  to.append(el('p', '', 'par voie postale ou par courriel'));
  const deadline = el('p', 'liasse-mailin-deadline');
  deadline.append(el('strong', '', 'AVANT la date limite de réception du '));
  deadline.append(el('strong', 'liasse-mailin-deadline-date', longDate(docs.mailInDeadline) || '(date non calculable : date de l\'assemblée non renseignée)'));
  to.append(deadline);
  target.append(to);

  const who = el('div', 'liasse-mailin-who');
  const w = holderWording(docs.holder.grammaticalForm);
  field(who, w.soussigneColon, docs.holder.formalName ?? docs.holder.name);
  who.append(el('p', '', `${w.lotsLabel} : ${docs.lots.join(', ')}`));
  if (docs.shares.length) {
    who.append(el('p', '', 'Représentant :'));
    const ul = el('ul', 'liasse-mailin-shares');
    for (const s of docs.shares) ul.append(el('li', '', `${s.weight} tantièmes sur ${s.total} (${s.key})`));
    who.append(ul);
  }
  who.append(el('p', '', `dans l'immeuble sis : ${[docs.building.name, ...docs.building.address].filter(Boolean).join(', ')}`));
  who.append(el('p', '', 'après avoir pris connaissance de l\'ordre du jour et des documents annexés à la convocation'));
  who.append(el('p', '', `${w.wishes} sur chacune des questions soumises à la délibération de l'assemblée générale ${kind} des copropriétaires${longDate(m.date) ? ` convoquée le ${longDate(m.date)}` : ''}, le vote exprimé dans le tableau ci-joint.`));
  target.append(who);
  target.append(signature());
}

function signature() {
  const sig = el('div', 'liasse-mailin-signature');
  sig.append(el('p', 'liasse-mailin-fait', 'Fait à ………………………………………… le …………………………………'));
  sig.append(el('p', 'liasse-mailin-sign-space'));
  sig.append(el('p', '', 'Signature du copropriétaire, de l\'associé ou du mandataire commun'));
  sig.append(el('p', '', '(Parapher les pages intermédiaires et signer la dernière page)'));
  return sig;
}

function voteTable(target, docs) {
  const table = el('table', 'liasse-mailin-table');
  const head = el('thead');
  const ident = el('tr', 'liasse-mailin-ident');
  const cell = el('th');
  cell.colSpan = 5;
  cell.append(
    el('div', '', `Adresse de l'immeuble : ${[docs.building.name, ...docs.building.address].filter(Boolean).join(', ')}`),
    el('div', 'liasse-mailin-ident-holder', `${holderWording(docs.holder.grammaticalForm).nameLabel} : ${docs.holder.formalName ?? docs.holder.name}`),
    el('div', '', `Date de l'assemblée : ${longDate(docs.meeting.date) || '(non renseignée)'}`),
  );
  ident.append(cell);
  const cols = el('tr', 'liasse-mailin-cols');
  for (const t of ['Identification de l\'objet', 'Question', 'Pour*', 'Contre*', 'Abstention*']) {
    cols.append(el('th', '', t));
  }
  cols.firstElementChild.className = 'liasse-mailin-c-group';
  head.append(ident, cols);
  table.append(head);
  const body = el('tbody');
  for (const row of docs.voteRows) {
    const tr = el('tr', row.struck ? 'liasse-mailin-row liasse-mailin-struck' : 'liasse-mailin-row');
    tr.dataset.row = row.candidateId ? `${row.id}:${row.candidateId}` : row.id;
    const group = el('td', `liasse-mailin-group${row.headings.length ? ' liasse-mailin-group-start' : ''}`, row.headings.join(' – '));
    tr.append(group, el('td', 'liasse-mailin-question', `${printLabel(row.label)} – ${row.title}`));
    for (const c of ['pour', 'contre', 'abstention']) tr.append(el('td', `liasse-mailin-choice liasse-mailin-${c}`, row.struck ? 'X' : ''));
    body.append(tr);
  }
  table.append(body);
  target.append(table);
  target.append(el('p', 'liasse-mailin-note', '*Cocher la case correspondante. Les questions barrées ne donnent pas lieu à un vote par correspondance.'));
  const end = signature();
  end.classList.add('liasse-mailin-signature-end');
  target.append(end);
}

function legalPage(target) {
  const page = el('div', 'liasse-mailin-legal');
  page.append(el('h2', 'liasse-mailin-legal-title', 'RAPPEL DES DISPOSITIONS LÉGALES ET RÉGLEMENTAIRES'));
  for (const p of LEGAL_INTRO) page.append(el('p', '', p));
  for (const t of LEGAL_TEXTS) {
    const block = el('div', 'liasse-mailin-legal-block');
    block.dataset.status = t.status;
    block.append(el('h3', '', `${t.ref} :`));
    for (const p of t.text) block.append(el('p', 'liasse-mailin-quote', p));
    page.append(block);
  }
  target.append(page);
}

export function renderMailIn(target, docs) {
  target.replaceChildren();
  const front = el('div', 'liasse-mailin-front');
  frontPage(front, docs);
  const tablePage = el('div', 'liasse-mailin-tablepage');
  voteTable(tablePage, docs);
  target.append(front, tablePage);
  legalPage(target);
}
