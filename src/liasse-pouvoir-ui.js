// Liasse document: Pouvoir (one A4 page, compact sizes, see print.css). Wording in liasse-proxy-text.js.
// `docs` is the object returned by holderDocuments() (src/liasse.js); entered text goes in with textContent only.
import { identity, whenText, hostText, meetingKind, POUVOIR_LAW, POUVOIR_FOOTNOTES } from './liasse-proxy-text.js';

export const TITLE = 'Pouvoir';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// « Label : value » where value may be bold text; a missing value leaves a dotted gap.
function field(label, value) {
  const p = el('p', 'liasse-pouvoir-line');
  p.append(`${label} `);
  if (value) p.append(el('strong', '', value));
  else p.append(el('span', 'liasse-pouvoir-dots'));
  return p;
}

// Label followed by a dotted line to fill by hand.
function blank(label) {
  const p = el('p', 'liasse-pouvoir-blank');
  p.append(el('span', '', label), el('span', 'liasse-pouvoir-dots'));
  return p;
}

export function renderPouvoir(target, docs) {
  const id = identity(docs);
  const root = el('div', 'liasse-pouvoir');
  root.append(el('h1', 'liasse-pouvoir-title', 'POUVOIR POUR ASSEMBLÉE'));

  const who = el('div', 'liasse-pouvoir-who');
  const p1 = el('p', 'liasse-pouvoir-line');
  p1.append('Je soussigné(e) ', el('strong', '', id.name));
  who.append(p1, field('Demeurant à :', id.address), field('Copropriétaire des lots :', id.lots));
  const rep = el('div', 'liasse-pouvoir-line');
  rep.append('Représentant :');
  const shares = el('ul', 'liasse-pouvoir-shares');
  for (const s of id.shares) shares.append(el('li', '', s));
  rep.append(shares);
  who.append(rep, field('dans l’immeuble sis :', id.building));
  root.append(who);

  const mandataire = el('div', 'liasse-pouvoir-mandataire');
  mandataire.append(blank('Constitue pour mandataire :'), blank('Demeurant à :'), blank(''), blank('Ou à son défaut :'), blank('Demeurant à :'), blank(''));
  root.append(mandataire);

  const give = el('p', 'liasse-pouvoir-give');
  give.append(`À qui je donne tous pouvoirs pour me représenter à l’assemblée générale ${meetingKind(docs)} convoquée pour le `);
  const when = whenText(docs);
  give.append(when ? el('strong', '', when) : el('span', 'liasse-pouvoir-dots'));
  const host = hostText(docs);
  give.append(', qui siégera ');
  give.append(host ? el('strong', '', host) : el('span', 'liasse-pouvoir-dots'));
  give.append(', dont l’ordre du jour est joint au présent pouvoir.');
  root.append(give);

  root.append(
    el('p', 'liasse-pouvoir-text', 'En conséquence, pour assister à l’assemblée, signer les feuilles de présence et toutes autres pièces, prendre part à toutes délibérations, émettre tous votes, et généralement faire tout ce qui sera utile et nécessaire.'),
    el('p', 'liasse-pouvoir-text', 'Le présent pouvoir conservera tous ses effets pour toutes assemblées successivement réunies et à l’effet de délibérer sur les mêmes questions en cas de remise pour défaut du quorum ou toute autre cause.'),
  );

  const fait = el('div', 'liasse-pouvoir-fait');
  fait.append(blank('Fait à'), blank('Le'));
  root.append(fait);

  const sigs = el('div', 'liasse-pouvoir-signatures');
  const left = el('p', 'liasse-pouvoir-sig', 'Signature du Mandataire');
  left.append(el('sup', '', '1'));
  const right = el('p', 'liasse-pouvoir-sig', 'Signature du Mandant');
  right.append(el('sup', '', '2'));
  sigs.append(left, right);
  root.append(sigs);

  const nota = el('div', 'liasse-pouvoir-nota');
  nota.append(el('p', 'liasse-pouvoir-nota-title', 'Nota :'), el('p', 'liasse-pouvoir-nota-head', `– ${POUVOIR_LAW.heading}`));
  for (const t of POUVOIR_LAW.paragraphs) nota.append(el('p', 'liasse-pouvoir-nota-text', t));
  nota.append(el('p', 'liasse-pouvoir-nota-text', POUVOIR_LAW.syndicIntro));
  for (const t of POUVOIR_LAW.syndicList) nota.append(el('p', 'liasse-pouvoir-nota-item', t));
  root.append(nota);

  const notes = el('ol', 'liasse-pouvoir-footnotes');
  for (const t of POUVOIR_FOOTNOTES) notes.append(el('li', '', t));
  root.append(notes);

  target.replaceChildren(root);
}
