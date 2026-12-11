// Liasse document: Intentions de vote. One page, more when the agenda is long (rows never split).
// `docs` is the object returned by holderDocuments() (src/liasse.js); entered text goes in with textContent only.
import { identity, frTime, meetingKind, intentionRows, INTENTIONS_CLOSING } from './liasse-proxy-text.js';
import { longDate } from './running-title.js';

export const TITLE = 'Intentions de vote';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function renderIntentions(target, docs) {
  const id = identity(docs);
  const root = el('div', 'liasse-intentions');

  const head = el('div', 'liasse-intentions-head');
  head.append(el('p', '', id.building ? `Copropriété du ${id.building}` : 'Copropriété'));
  const date = longDate(docs.meeting.date);
  const time = frTime(docs.meeting.openingTime);
  head.append(el('p', '', `Assemblée générale ${meetingKind(docs)}${date ? ` du ${date}` : ''}${time ? ` à ${time}` : ''}`));
  if (docs.meeting.accountingYear !== null && docs.meeting.accountingYear !== undefined) head.append(el('p', '', `au titre de l’année ${docs.meeting.accountingYear}`));
  root.append(head);

  const who = el('div', 'liasse-intentions-who');
  who.append(el('p', 'liasse-intentions-name', id.name), el('p', '', `Copropriétaire des lots : ${id.lots}`));
  who.append(el('p', '', 'Représentant :'));
  for (const s of id.shares) who.append(el('p', 'liasse-intentions-share', s));
  who.append(el('p', '', `dans l’immeuble sis : ${id.building}`));
  root.append(who);

  root.append(el('h1', 'liasse-intentions-title', 'INTENTIONS DE VOTE'));

  const list = el('ul', 'liasse-intentions-rows');
  for (const row of intentionRows(docs)) {
    const li = el('li', 'liasse-intentions-row');
    const text = el('span', 'liasse-intentions-text');
    text.append(el('strong', '', `Résolution n° ${row.label}`), ` – ${row.title}`);
    const boxes = el('span', 'liasse-intentions-boxes');
    for (const c of ['oui', 'non', 'abstention']) boxes.append(el('span', 'liasse-intentions-box', `${c} ☐`));
    li.append(text, boxes);
    list.append(li);
  }
  root.append(list);
  root.append(el('p', 'liasse-intentions-closing', INTENTIONS_CLOSING));
  target.replaceChildren(root);
}
