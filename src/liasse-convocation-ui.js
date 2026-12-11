// Liasse document: Convocation (ticket #80). Layout only: the wording lives in src/liasse-convocation.js.
// `docs` is the object returned by holderDocuments() (src/liasse.js); entered text goes in with textContent only.
import { convocationContent } from './liasse-convocation.js';

export const TITLE = 'Convocation';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function lineBlock(cls, lines) {
  const box = el('p', cls);
  lines.forEach((line, i) => { if (i) box.append(document.createElement('br')); box.append(document.createTextNode(line)); });
  return box;
}

export function renderConvocation(target, docs) {
  const c = convocationContent(docs);
  const top = el('div', 'liasse-convocation-top');
  top.append(lineBlock('liasse-convocation-sender', c.sender), lineBlock('liasse-convocation-recipient', c.recipient));
  const when = el('div', 'liasse-convocation-when');
  when.append(el('p', 'liasse-convocation-meeting', c.when));
  if (c.host) when.append(el('p', 'liasse-convocation-host', c.host));
  if (c.place) when.append(el('p', 'liasse-convocation-place', c.place));
  const nodes = [
    top,
    el('p', 'liasse-convocation-date', c.dateLine),
    el('h1', 'liasse-convocation-title', c.title),
    el('p', 'liasse-convocation-invitation', c.invitation.join(' ')),
    when,
    ...c.paragraphs.map((t) => el('p', 'liasse-convocation-para', t)),
  ];
  if (c.annexes) {
    const list = el('ul', 'liasse-convocation-annexes');
    for (const item of c.annexes.items) {
      const li = el('li', '', item.text);
      if (item.children.length) {
        const sub = el('ul');
        for (const child of item.children) sub.append(el('li', '', child));
        li.append(sub);
      }
      list.append(li);
    }
    nodes.push(el('h2', 'liasse-convocation-heading', c.annexes.heading), el('p', 'liasse-convocation-para', 'Sont annexés à la suite de l\'ordre du jour de l\'assemblée générale :'), list);
  }
  if (c.consultation) nodes.push(el('h2', 'liasse-convocation-heading', c.consultation.heading), lineBlock('liasse-convocation-para liasse-convocation-consultation', c.consultation.text.split('\n')));
  const table = el('table', 'liasse-convocation-majorities');
  for (const row of c.recap.rows) {
    const tr = el('tr');
    tr.dataset.rule = row.id;
    const th = el('th', '', row.heading);
    const td = el('td');
    for (const t of row.paragraphs) td.append(el('p', '', t));
    tr.append(th, td);
    table.append(tr);
  }
  nodes.push(el('h2', 'liasse-convocation-heading', c.recap.heading), el('p', 'liasse-convocation-para liasse-convocation-keep', c.recap.intro), table);
  const art10 = el('p', `liasse-convocation-para liasse-convocation-art10${c.art10.placeholder ? ' liasse-convocation-placeholder' : ''}`, c.art10.text);
  nodes.push(el('h2', 'liasse-convocation-heading', c.art10.heading), art10);
  const end = el('div', 'liasse-convocation-end');
  end.append(el('p', 'liasse-convocation-para', c.closing), el('p', 'liasse-convocation-signature', c.signature));
  nodes.push(end);
  target.replaceChildren(...nodes);
}
