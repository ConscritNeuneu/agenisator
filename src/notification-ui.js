// Layout of one post-AG letter (ticket 114). Reuses the convocation letter's classes; the wording is in
// src/notification-wording.js. Entered text goes in with textContent only.
import { notificationContent } from './notification-wording.js';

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

export function renderNotification(target, docs) {
  const c = notificationContent(docs);
  const top = el('div', 'liasse-convocation-top');
  top.append(lineBlock('liasse-convocation-sender', c.sender), lineBlock('liasse-convocation-recipient', c.recipient));
  const table = el('table', 'notification-points');
  const head = el('tr');
  for (const col of c.columns) head.append(el('th', '', col));
  const thead = el('thead');
  thead.append(head);
  table.append(thead);
  const body = el('tbody');
  for (const row of c.rows) {
    const tr = el('tr');
    const point = el('td', 'notification-point');
    point.append(el('strong', '', row.label), document.createTextNode(` ${row.title}`));
    tr.append(point, el('td', '', row.result), el('td', '', row.vote), el('td', 'notification-status', row.status));
    body.append(tr);
  }
  table.append(body);
  const nodes = [
    top,
    el('p', 'liasse-convocation-date', c.dateLine),
    el('h1', 'liasse-convocation-title', c.title),
    el('p', 'liasse-convocation-para', c.intro),
    table,
  ];
  if (c.formal) {
    const list = el('ul', 'notification-concerned');
    for (const t of c.formal.concerned) list.append(el('li', '', t));
    const box = el('div', 'notification-formal');
    const lead = el('div', 'notification-formal-lead');
    lead.append(el('h2', 'liasse-convocation-heading', c.formal.heading), el('p', 'liasse-convocation-para', c.formal.intro), list);
    box.append(
      lead,
      el('p', 'liasse-convocation-para', c.formal.reproduction),
      ...c.formal.paragraphs.map((t) => el('blockquote', 'notification-art42', t)),
      el('p', 'liasse-convocation-para', c.formal.enclosure),
    );
    nodes.push(box);
  }
  const end = el('div', 'liasse-convocation-end');
  end.append(el('p', 'liasse-convocation-para', c.closing), el('p', 'liasse-convocation-signature', c.signature));
  nodes.push(end);
  target.replaceChildren(...nodes);
}
