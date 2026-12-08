// Ticket 55: closing verification of epic #42. One long synthetic dossier (never real data) is
// loaded in Firefox over file://, then the agenda, a frozen edition and the minutes are printed to
// A4 PDF and checked with poppler (pdftotext -layout / -bbox, pdffonts, pdftoppm).
// Set PRINTOUTS_DIR=some/dir to keep the three PDFs and their text for visual review.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance, recordAttendanceEvent } from '../../src/attendance.js';
import { startDraft, startSecondRound, setChoice, confirmCollege, recordBallot, markDiscussed } from '../../src/ballots.js';
import { groupWithNext, setGroupTitle, insertSection, updateSection } from '../../src/resolutions.js';
import { addCandidate, recordCouncilReview } from '../../src/council.js';
import { publishAgenda } from '../../src/publications.js';
import { addForm } from '../../src/correspondence.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = process.env.PRINTOUTS_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), 'printouts-'));
fs.mkdirSync(tmp, { recursive: true });
let ff;
before(async () => {
  ff = await Firefox.launch();
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});
after(async () => { await ff.quit(); });

const G = 'Tantièmes Généraux';
const L = 'Tantièmes Ascenseur';
const NOW = new Date(2026, 2, 10, 19, 5);
const TITLE = 'Assemblée générale 2025 (10 mars 2026)';
const fillerOf = (n) => 'Un paragraphe de texte synthétique pour allonger le document. '.repeat(n);
let FILLER = fillerOf(14);
const res = (id, title, o = {}) => ({ id, title, text: `Texte ${title}.\n\n${FILLER}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });

// 12 holders with irregular weights (general total 10 024). Present: h1-h5; represented: h6 by h1;
// correspondence: h7 and h8 (absent otherwise); absent: h9-h11; h12 arrives before r13.
const WEIGHTS = [1250, 980, 1100, 760, 940, 811, 900, 1007, 770, 640, 560, 306];
function dossier() {
  let d = createEmptyDossier();
  d.building = { name: 'Résidence Exemple', address: '12 rue des Tests, 75000 Ville' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'la salle commune', host: 'Mme Hôte', openingTime: '18:00', sessionOpenedAt: '18:30', closingTime: '21:15', accountingYear: 2025, budgetYear: 2026 };
  d.register = { keys: [G, L], holders: WEIGHTS.map((w, i) => ({ id: `h${i + 1}`, name: `COPRO${i + 1}`, lots: [String(i + 1)], weights: { [G]: w, [L]: i < 8 ? 1000 : 0 } })) };
  const rows = Array.from({ length: 40 }, (_, i) => `| Poste ${i + 1} | ${i * 10 + 5} euros |`).join('\n');
  const items = [
    res('r1', 'Rapport du conseil syndical', { rule: 'information' }),
    res('r2', 'Désignation du président de séance'),
    res('r3', 'Désignation du secrétaire'),
    res('r4', 'Approbation des comptes', { text: `Tableau :\n\n| Poste | Montant |\n|---|---|\n${rows}\n\nFin du tableau.` }),
    res('r5', 'Quitus au syndic'),
    res('r6', 'Travaux de la cour : devis'), res('r7', 'Travaux de la cour : financement'), res('r8', 'Travaux de la cour : calendrier'),
    res('r9', 'Remplacement de l\'ascenseur', { rule: 'art25', keyId: L }),
    res('r10', 'Travaux de toiture', { rule: 'art25' }),
    res('r11', 'Point d\'information sur le contentieux', { rule: 'information' }),
    res('r12', 'Budget prévisionnel'),
    res('r13', 'Fonds de travaux'),
    res('r14', 'Contrat de maintenance'), res('r15', 'Contrat de nettoyage'), res('r16', 'Assurance de l\'immeuble'),
    res('r17', 'Ravalement de façade'), res('r18', 'Local à vélos'), res('r19', 'Règlement intérieur'),
    res('r20', 'Désignation du conseil syndical', { rule: 'art25', templateId: 'conseil-syndical', text: 'L\'assemblée générale désigne les membres du conseil syndical.\n\nLa durée du mandat est de trois ans.' }),
    res('r21', 'Brouillon jamais imprimé', { completion: 'draft', text: 'TEXTE-BROUILLON' }),
    res('r22', 'Questions diverses', { rule: 'art24' }),
    res('r23', 'Date de la prochaine assemblée'),
  ];
  items.find((r) => r.id === 'r2').preamble = 'CONTEXTE-PRESIDENT rappel synthétique.';
  items.find((r) => r.id === 'r9').preamble = 'CONTEXTE-ASCENSEUR historique du devis.';
  d.resolutions = { nextId: 30, items };
  for (const id of ['r6', 'r7']) d.resolutions = groupWithNext(d.resolutions, id).list;
  d.resolutions = setGroupTitle(d.resolutions, d.resolutions.items.find((r) => r.id === 'r6').groupId, 'Travaux de la cour intérieure');
  for (const [at, title] of [[0, 'bilan de la copropriété'], [1, 'organisation'], [11, 'divers']]) {
    const s = insertSection(d.resolutions, [0, 1, 11].includes(at) ? at : 0, '');
    d.resolutions = updateSection(s.list, s.id, title);
  }
  let a = createEmptyAttendance();
  for (let i = 1; i <= 5; i++) a = setEntry(a, `h${i}`, { status: 'present' });
  a = setEntry(a, 'h6', { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } });
  a = { ...a, blankProxyAllocator: 'Mme Hôte' };
  d.attendance = a;
  // Notified edition 1, then correspondence forms on it, then an amendment to a text not yet voted.
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-02-01', now: '2026-02-01T10:00:00Z' }).publications;
  for (const [h, r, c] of [['h7', 'r4', 'pour'], ['h7', 'r12', 'contre'], ['h8', 'r4', 'pour'], ['h8', 'r12', 'pour']]) {
    const f = addForm(d.correspondence, d, { holderId: h, receivedOn: '2026-02-20', channel: 'post', sentOn: '', presumeSendDate: false, resolutionId: r, round: 1, choice: c, note: '' });
    assert.equal(f.ok, true, f.error);
    d.correspondence = f.correspondence;
  }
  d.resolutions.items.find((r) => r.id === 'r18').text = `Texte Local à vélos MODIFIE-APRES-NOTIFICATION.`;
  const rec = (r) => { assert.equal(r.ok, true, r.error); d = r.dossier; };
  const cast = (id, pours, opts = {}) => {
    const s = opts.round === 2 ? startSecondRound(d, id) : startDraft(d, id, opts.candidateId ? { candidateId: opts.candidateId } : {});
    assert.equal(s.ok, true, id + ': ' + s.error);
    let draft = s.draft;
    draft.entries.forEach((e, k) => { draft = setChoice(draft, e.holderId, k < pours ? 'pour' : 'contre'); });
    rec(recordBallot(d, confirmCollege(draft), { now: NOW }));
  };
  // Recorded out of agenda order on purpose: r14 and r5 before r4, r23 before r12.
  d = markDiscussed(d, 'r1', { now: NOW }).dossier;
  cast('r2', 6); cast('r3', 6);
  cast('r14', 5);
  cast('r5', 6);
  cast('r4', 6);
  cast('r6', 6); cast('r7', 6); cast('r8', 3);
  cast('r9', 3);
  cast('r10', 4); cast('r10', 6, { round: 2 }); // art 25 fails, art 25-1 second vote
  d = markDiscussed(d, 'r11', { now: NOW }).dossier;
  // Arrival of COPRO12 before r13.
  const ev = recordAttendanceEvent(d.attendance, d.register, { kind: 'arrival', subject: { type: 'holder', holderId: 'h12' }, time: '19:40', beforeResolutionId: 'r13', changes: [{ holderId: 'h12', after: { status: 'present' } }] });
  assert.equal(ev.ok, true, ev.error);
  d.attendance = ev.attendance;
  cast('r23', 8);
  cast('r12', 7);
  for (const id of ['r13', 'r15', 'r16', 'r17', 'r18', 'r19', 'r22']) cast(id, 7);
  for (const n of ['Alice', 'Bob', 'Chloé', 'Dan']) { const r = addCandidate(d.council, d.register, { name: n }); assert.equal(r.ok, true); d.council = r.council; }
  [8, 7, 7, 1].forEach((p, i) => cast('r20', p, { candidateId: `c${i + 1}` }));
  rec(recordCouncilReview(d, 'r20', { seats: 2, electedIds: ['c1', 'c2'], ineligibleIds: [], confirmed: true }, { now: NOW }));
  const b3 = d.ballots.items.find((b) => b.resolutionId === 'r8');
  b3.override = { adopted: !b3.adopted, reason: 'MOTIF-INTERNE-SECRET', calculatedAdopted: b3.adopted, at: '2026-03-10T19:00:00.000Z' };
  d.minutes = { ...d.minutes, roles: { president: 'Mme Présidente', scrutateur1: 'M. Premier', scrutateur2: 'Mme Seconde', secretary: '', syndic: 'M. Syndic', syndicIsSecretary: true, additionalSyndicBlock: false } };
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, v.errors?.join());
  return v.dossier;
}

const flatten = (s) => s.replace(/‐\s*/g, '').replace(/[\s  ]+/g, ' ');
const orderOf = (flat, regexes, from = 0) => {
  let last = from;
  for (const re of regexes) {
    const i = flat.slice(last).search(re);
    assert.ok(i >= 0, `missing or out of order: ${re}`);
    last += i + 1;
  }
};

function pages(pdf) {
  const html = execFileSync('pdftotext', ['-bbox', pdf, '-'], { encoding: 'utf8' });
  return html.split('<page ').slice(1).map((chunk) => [...chunk.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)]
    .map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], text: m[5] })));
}

// Footer words sit below y 750; the body must end at least 15 mm (about 42 pt) above them.
function checkFrame(pdf, label) {
  const all = pages(pdf);
  assert.ok(all.length >= 3, `${label}: ${all.length} pages`);
  all.forEach((words, i) => {
    const footer = words.filter((w) => w.y0 > 750);
    const body = words.filter((w) => w.y0 <= 750);
    assert.equal(footer.map((w) => w.text).join(' '), TITLE, `${label}: footer on page ${i + 1}`);
    const gap = Math.min(...footer.map((w) => w.y0)) - Math.max(...body.map((w) => w.y1));
    assert.ok(gap >= 42, `${label} page ${i + 1}: body ends ${gap}pt above the footer`);
    for (const w of words) assert.ok(w.x0 >= 20 && w.x1 <= 575, `${label}: "${w.text}" outside the page width on page ${i + 1}`);
  });
  return all.length;
}

const pdfText = (pdf) => execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
const save = (name, bytes) => { const f = path.join(tmp, name); fs.writeFileSync(f, bytes); return f; };

// Numbers: no 4-digit-or-longer run of digits outside the years, the postcode and fixed dates.
function checkThousands(flat, label, fractions = true) {
  const stripped = flat.replace(/\b(2025|2026|75000)\b/g, '');
  const bad = stripped.match(/\b\d{4,}\b/g);
  assert.equal(bad, null, `${label}: unformatted numbers ${bad}`);
  if (fractions) assert.match(flat, /\b\d{1,2} \d{3}\/10 024\b/, `${label}: n/10 024`);
}

const out = {};

test('load the synthetic dossier and print the agenda, a frozen edition and the minutes', async () => {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...dossier(), revision: 1 })]);
  await ff.reload();
  await ff.click('#agenda-open');
  out.agenda = save('agenda.pdf', await ff.printPdf());
  await ff.click('#agenda-close');
  await ff.run('document.querySelector(".pub-print").click()');
  assert.equal(await ff.run('return document.title'), TITLE);
  out.frozen = save('frozen.pdf', await ff.printPdf());
  await ff.click('#agenda-close');
  await ff.click('#pv-open');
  out.pv = save('pv.pdf', await ff.printPdf());
  await ff.click('#pv-close');
  for (const k of ['agenda', 'frozen', 'pv']) fs.writeFileSync(path.join(tmp, `${k}.txt`), pdfText(out[k]));
});

test('agenda structure: title, sections, numbering without the draft, procedure lines, preambles, group', () => {
  const raw = pdfText(out.agenda);
  const flat = flatten(raw);
  assert.match(raw, /^\s*ORDRE DU JOUR\s*$/m);
  orderOf(flat, [
    /ORDRE DU JOUR/, /BILAN DE LA COPROPRIÉTÉ/i, /01 – Rapport du conseil syndical/, /Point d'information sans vote/,
    /ORGANISATION/i, /02 – Désignation du président de séance/, /Condition de majorité de l'article 24/,
    /CONTEXTE-PRESIDENT/, /Projet de résolution :/, /Texte Désignation du président de séance\./,
    /03 – Désignation du secrétaire/, /04 – Approbation des comptes/, /Poste 40/, /Fin du tableau\./,
    /06 – Travaux de la cour intérieure/, /Projets de résolution :/, /06-A – Travaux de la cour : devis/, /06-B –/, /07 –/,
    /Vote aux tantièmes Tantièmes Ascenseur/, /CONTEXTE-ASCENSEUR/,
  ]);
  assert.match(flat, /DIVERS/i);
  // The draft is omitted and numbering has no gap: 23 items, one draft, one group of two members => numbers 01..20 with 06 shared.
  const numbers = [...new Set([...flat.matchAll(/(?:^| )(\d{2})(?:-[A-Z])? – /g)].map((m) => m[1]))];
  assert.deepEqual(numbers, Array.from({ length: numbers.length }, (_, i) => String(i + 1).padStart(2, '0')));
  assert.equal(numbers.length, 20);
  assert.doesNotMatch(flat, /Brouillon jamais imprimé|TEXTE-BROUILLON/);
  // No vote or internals in the agenda.
  assert.doesNotMatch(flat, /Adoptée|Rejetée|Votent POUR|MOTIF-INTERNE|forcé/);
  checkThousands(flat, 'agenda', false);
});

test('frozen edition prints the notified text, not later working edits', () => {
  const flat = flatten(pdfText(out.frozen));
  assert.match(flat, /Texte Local à vélos\./);
  assert.doesNotMatch(flat, /MODIFIE-APRES-NOTIFICATION|Brouillon jamais imprimé/);
  assert.match(flatten(pdfText(out.agenda)), /MODIFIE-APRES-NOTIFICATION/);
  assert.match(flat, /01 – Rapport du conseil syndical/);
});

test('every page of the agenda, the frozen edition and the PV has the footer and a free paraphe band', () => {
  const nAgenda = checkFrame(out.agenda, 'agenda');
  const nFrozen = checkFrame(out.frozen, 'frozen edition');
  const nPv = checkFrame(out.pv, 'PV');
  assert.ok(nAgenda >= 4 && nFrozen >= 4 && nPv >= 6, `pages: ${nAgenda} / ${nFrozen} / ${nPv}`);
  for (const f of [out.agenda, out.frozen, out.pv]) assert.match(execFileSync('pdfinfo', [f], { encoding: 'utf8' }), /Page size:\s+59[56] x 84[12] pts \(A4\)/);
});

test('no agenda or PV page ends on a lone heading, procedure line or "Projet de résolution :" label', () => {
  for (const [name, f] of [['agenda', out.agenda], ['frozen edition', out.frozen], ['PV', out.pv]]) {
    const n = Number(execFileSync('pdfinfo', [f], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1]);
    for (let p = 1; p <= n; p++) {
      const lines = execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', f, '-'], { encoding: 'utf8' }).split('\n').map((l) => l.trim()).filter(Boolean);
      const last = lines.filter((l) => l !== TITLE).at(-1);
      assert.doesNotMatch(last, /^(Projets? de résolution :|\d{2}(-[A-Z])? –.*|RÉSOLUTION N°\d+|Condition de majorité.*|Point d'information sans vote|[A-ZÉÈ' ]{6,})$/, `${name} page ${p} ends with "${last}"`);
    }
  }
});

test('PV structure: title block, opening, attendance groups, bands in agenda order, closing, signatures', () => {
  const raw = pdfText(out.pv);
  const flat = flatten(raw);
  orderOf(flat, [
    /PROCÈS-VERBAL DE SÉANCE DE L'ASSEMBLÉE GÉNÉRALE ANNUELLE DES COPROPRIÉTAIRES DU 12 RUE DES TESTS, 75000 VILLE AU TITRE DE L'ANNÉE 2025/,
    /Le 10 mars 2026 à 18 h 30, sur convocation/, /chez Mme Hôte – la salle commune/,
    /Après vérification de la feuille de présence signée en entrant en séance, il est constaté que :/,
    /Copropriétaires présents : 5\/12 copropriétaires représentant 5 030\/10 024 tantièmes :/,
    /Copropriétaires représentés : 1\/12 copropriétaires représentant 811\/10 024 tantièmes : COPRO6 \(811\) \(représenté par COPRO1\)/,
    /Copropriétaires ayant voté par correspondance : 2\/12 copropriétaires représentant 1 907\/10 024 tantièmes :/,
    /Sont présents ou représentés : 6\/12 copropriétaires représentant 5 841\/10 024 tantièmes\./,
    /Copropriétaires absents et non représentés : 4\/12 copropriétaires représentant 2 276\/10 024 tantièmes/,
    /se trouvant régulièrement constituée avec 5 841\/10 024 tantièmes généraux et 6\/12 copropriétaires présents ou représentés, peut valablement délibérer\./,
    /Copropriétaires arrivés en cours d'assemblée : Arrivée au vote 11 : COPRO12 \(306\)/,
  ]);
  assert.match(raw, /^\s*PROCÈS-VERBAL DE SÉANCE DE L'ASSEMBLÉE GÉNÉRALE\s*$/m);
  assert.doesNotMatch(flat, /Président de séance :|Présences|Délibérations|Clôture/);
  // Bands once per agenda number, in agenda order, no gap, draft omitted although the ballots were recorded out of order.
  const bands = [...flat.matchAll(/RÉSOLUTION N°(\d+)/g)].map((m) => m[1]);
  assert.deepEqual(bands, Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0')));
  orderOf(flat, [/RÉSOLUTION N°03/, /RÉSOLUTION N°04/, /RÉSOLUTION N°05/, /RÉSOLUTION N°06/, /06-A – TRAVAUX DE LA COUR : DEVIS/, /06-B –/, /RÉSOLUTION N°07/, /RÉSOLUTION N°10/, /Arrivée de COPRO12/, /RÉSOLUTION N°11/]);
  // Arrival event prose sits between resolutions 10 and 11 (the vote it precedes).
  assert.match(flat, /Arrivée de COPRO12\. La feuille de présence fait désormais état de 6 147\/10 024 tantièmes généraux et 7\/12 copropriétaires présents ou représentés\./);
  assert.doesNotMatch(flat, /Brouillon jamais imprimé|TEXTE-BROUILLON|CONTEXTE-PRESIDENT|CONTEXTE-ASCENSEUR|BILAN DE LA COPROPRIÉTÉ|Travaux de la cour intérieure/i);
  // Information points, requirement boxes, key named, second ballot, council, closing, signatures, Important.
  assert.match(flat, /Résolution n'ayant pas fait l'objet d'un vote/);
  assert.match(flat, /Majorité requise : \d[\d ]* tantièmes \(article 24\) Résolution adoptée/);
  assert.match(flat, /Majorité requise : [\d ]+ tantièmes ascenseur \(article 25\)/);
  assert.match(flat, /Second vote \(article 25-1\)/);
  orderOf(flat, [/RÉSOLUTION N°18/, /Sont élus :/, /Alice/, /Bob/, /Ne sont pas élus :/, /Chloé/, /Dan/, /La durée du mandat est de trois ans\./,
    /Sur interpellation du Président, personne ne demandant la parole, la séance est levée à 21 h 15\./, /Le président Les Scrutateurs Le secrétaire/, /Important :/]);
  assert.match(raw, /Mme Présidente/);
  // Override flag, internal reason and screen-only wording never print.
  assert.doesNotMatch(flat, /MOTIF-INTERNE-SECRET|forcé|Résultat forcé|vérifiés par le secrétaire|Candidat :|Second vote immédiat/);
  assert.doesNotMatch(flat, /À \d+ h \d+|19 h 05/);
});

test('numbers use thin grouping: 3 250 style and n/N tantièmes everywhere in the PV', () => {
  const flat = flatten(pdfText(out.pv));
  checkThousands(flat, 'PV');
  assert.doesNotMatch(flat.replace(/\d{2}\/\d{2}\/\d{4}/g, ''), /\d{1,3}\/\d{4,}\b/);
  assert.match(flat, /Majorité requise : 5 013 tantièmes \(article 25\)/);
  assert.match(flat, /Majorité requise : 4 001 tantièmes ascenseur \(article 25\)/);
  assert.match(flat, /représentant 3 000\/8 000 tantièmes/, 'the lift key has its own denominator');
});

test('attendance change after a ballot leaves that ballot as printed; items follow agenda order', () => {
  const flat = flatten(pdfText(out.pv));
  const block = (n) => flat.slice(flat.search(new RegExp(`RÉSOLUTION N°${String(n).padStart(2, '0')}\\b`)), flat.search(new RegExp(`RÉSOLUTION N°${String(n + 1).padStart(2, '0')}\\b`)));
  // r4 (N°04) was recorded after r14 and r5: still in agenda position, with the opening attendance plus correspondence.
  assert.match(block(4), /Votent POUR : 8 copropriétaires sur 12, représentant 7 748\/10 024 tantièmes/);
  // r14 (N°12) was recorded BEFORE COPRO12's arrival (placed before N°11): its counts stay at 6 participants.
  assert.match(block(12), /Ne participent pas au vote : 6 copropriétaires sur 12, représentant 4 183\/10 024 tantièmes/);
  assert.doesNotMatch(block(12), /COPRO12/);
  // N°11 and N°13 were recorded after the arrival: COPRO12 votes.
  assert.match(block(11), /Vote CONTRE : 1 copropriétaire sur 12, représentant 306\/10 024 tantièmes : COPRO12 \(306\)/);
  assert.match(block(13), /COPRO12 \(306\)/);
});

test('fonts are embedded and the band, small caps and boxes print without backgrounds', () => {
  for (const f of [out.agenda, out.frozen, out.pv]) {
    const fonts = execFileSync('pdffonts', [f], { encoding: 'utf8' });
    assert.match(fonts, /EBGaramond\S*\s+\S+.*\syes\s+yes\s+yes/);
    assert.doesNotMatch(fonts, /Type 3/);
  }
  // Printed with background:false (Firefox.printPdf): the band is still grey. Sample a pixel left of the band text.
  const all = pages(out.pv);
  const pageNo = all.findIndex((ws) => ws.some((w) => w.text === 'RÉSOLUTION'));
  const band = all[pageNo].find((w) => w.text === 'RÉSOLUTION');
  const pgm = path.join(tmp, 'band');
  execFileSync('pdftoppm', ['-r', '72', '-gray', '-f', String(pageNo + 1), '-l', String(pageNo + 1), out.pv, pgm]);
  const file = fs.readdirSync(tmp).find((n) => n.startsWith('band') && n.endsWith('.pgm'));
  const buf = fs.readFileSync(path.join(tmp, file));
  const header = buf.toString('latin1', 0, 20).match(/^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/);
  const width = Number(header[1]);
  const data = buf.subarray(header[0].length);
  const y = Math.round((band.y0 + band.y1) / 2);
  const pixel = data[y * width + Math.round(band.x0) - 6];
  assert.ok(pixel > 120 && pixel < 245, `band pixel is ${pixel}, expected a grey`);
  const white = data[y * width + 5];
  assert.ok(white > 250, 'margin stays white');
  // Small caps are emulated with uppercase text, so they are extractable.
  assert.match(flatten(pdfText(out.pv)), /06-A – TRAVAUX DE LA COUR/);
});

test('JSON backup round-trips the new fields and an old backup without them imports unchanged', async () => {
  await ff.run('window.__blob = null; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };');
  await ff.click('#export-button');
  await ff.run('return new Promise(r => setTimeout(r, 200))');
  const json = await ff.run('return window.__blob.text()');
  const exported = JSON.parse(json);
  assert.equal(Object.keys(exported.resolutions.groupTitles).length, 1);
  assert.equal(exported.resolutions.sections.length, 3);
  assert.equal(exported.resolutions.items.filter((r) => r.preamble).length, 2);
  // Import into an empty state: same dossier, same printed PV text.
  const pvBefore = await ff.run('document.getElementById("pv-open").click(); const t = document.getElementById("pv-preview").textContent; document.getElementById("pv-close").click(); return t;');
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  const f = save('backup.json', json);
  await ff.sendKeys('#import-file', f);
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  await ff.click('#import-confirm');
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  const back = JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
  assert.deepEqual({ ...back, revision: 0 }, { ...exported, revision: 0 });
  assert.equal(await ff.run('document.getElementById("pv-open").click(); const t = document.getElementById("pv-preview").textContent; document.getElementById("pv-close").click(); return t;'), pvBefore);
  // Old backup: strip the new fields.
  const old = structuredClone(exported);
  delete old.resolutions.groupTitles; delete old.resolutions.sections;
  old.resolutions.items.forEach((r) => { delete r.preamble; });
  delete old.meeting.runningTitle; delete old.minutes.openingText;
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  await ff.sendKeys('#import-file', save('old.json', JSON.stringify(old)));
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  await ff.click('#import-confirm');
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  const imported = JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
  // Only the defaults of the missing fields are filled in; everything else (including the resolutions) is unchanged.
  assert.deepEqual(imported.resolutions, old.resolutions);
  assert.equal(imported.meeting.runningTitle || '', '');
  assert.match(imported.minutes.openingText, /^Le \{date\} à \{heure\}/);
  const { openingText: _o, ...minutesRest } = imported.minutes;
  assert.deepEqual({ ...imported, revision: 0, meeting: { ...imported.meeting, runningTitle: old.meeting.runningTitle }, minutes: minutesRest },
    { ...old, revision: 0, meeting: { ...old.meeting, runningTitle: old.meeting.runningTitle } });
  assert.equal('groupTitles' in imported.resolutions || 'sections' in imported.resolutions, false);
});

test('the README documents the page-number setting, the font and the test commands', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /Imprimer les en-têtes et pieds de page/);
  assert.match(readme, /print\.print_headerright/);
  assert.match(readme, /EB Garamond/);
  assert.match(readme, /npm run test:e2e/);
  assert.match(readme, /npm run test:all/);
});

// Ticket 57: Firefox ignores break-after: avoid, so shifting the filler length moves every page
// boundary. Reusable helper: build the dossier with another filler length, print the PV and return
// the last body line of each page.
async function pvLastLinesWithFiller(repeat, tweak = null) {
  const saved = FILLER;
  FILLER = fillerOf(repeat);
  let d;
  try { d = dossier(); } finally { FILLER = saved; }
  if (tweak) d = tweak(d);
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.click('#pv-open');
  const f = save(`pv-filler-${repeat}.pdf`, await ff.printPdf());
  await ff.click('#pv-close');
  const n = Number(execFileSync('pdfinfo', [f], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1]);
  const last = [];
  for (let p = 1; p <= n; p++) {
    const lines = execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', f, '-'], { encoding: 'utf8' }).split('\n').map((l) => l.trim()).filter(Boolean);
    last.push(lines.filter((l) => l !== TITLE).at(-1));
  }
  return last;
}

test('PV pagination varied: no page ends on a band, council heading, candidate name or requirement line', async () => {
  const orphan = /^(RÉSOLUTION N°\d+|Sont élus :|Ne sont pas élus :|Ont réuni la majorité requise :|N'ont pas réuni la majorité requise :|Alice|Bob|Chloé|Dan|Majorité requise\b.*|\d{2}(-[A-Z])? – .*)$/;
  for (let repeat = 6; repeat <= 22; repeat++) {
    const last = await pvLastLinesWithFiller(repeat);
    last.forEach((l, i) => assert.doesNotMatch(l, orphan, `filler ${repeat}, PV page ${i + 1} ends with "${l}"`));
  }
});

// Ticket 63: the « Réserves » and « Incidents » headings must stay with their first line.
test('PV pagination varied: no page ends on the Réserves or Incidents heading', async () => {
  const heading = /^(Réserves|Incidents)$/i;
  const withNotes = (d) => ({ ...d, minutes: { ...d.minutes, reservations: 'Réserve synthétique un.\nRéserve synthétique deux.', incidents: 'Incident synthétique un.\nIncident synthétique deux.' } });
  let ends = 0;
  for (let repeat = 6; repeat <= 24; repeat++) {
    const last = await pvLastLinesWithFiller(repeat, withNotes);
    last.forEach((l, i) => { if (heading.test(l)) ends++; assert.doesNotMatch(l, heading, `filler ${repeat}, PV page ${i + 1} ends with "${l}"`); });
  }
  assert.equal(ends, 0);
});

// Ticket 56: the same idea for the agenda. Section headings are printed in capitals (see the
// dossier: BILAN DE LA COPROPRIÉTÉ, ORGANISATION, DIVERS); none may end a page. The standard
// dossier has too few sections to hit a page boundary, so a heading is added before most items
// (PARTIE 1, PARTIE 2, ...), which makes a heading at the bottom of a page likely when unprotected.
async function agendaLastLinesWithFiller(repeat) {
  const saved = FILLER;
  FILLER = fillerOf(repeat);
  let d;
  try { d = dossier(); } finally { FILLER = saved; }
  for (let at = 3; at <= 22; at++) {
    const s = insertSection(d.resolutions, at, '');
    if (s.ok) d.resolutions = updateSection(s.list, s.id, `partie ${at}`);
  }
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.click('#agenda-open');
  const f = save(`agenda-filler-${repeat}.pdf`, await ff.printPdf());
  await ff.click('#agenda-close');
  const n = Number(execFileSync('pdfinfo', [f], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1]);
  const last = [];
  for (let p = 1; p <= n; p++) {
    const lines = execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', f, '-'], { encoding: 'utf8' }).split('\n').map((l) => l.trim()).filter(Boolean);
    last.push(lines.filter((l) => l !== TITLE).at(-1));
  }
  return last;
}

test('agenda pagination varied: no page ends on a section heading', async () => {
  const section = /^(BILAN DE LA COPROPRIÉTÉ|ORGANISATION|DIVERS|PARTIE \d+)$/i;
  let ends = 0;
  for (let repeat = 4; repeat <= 24; repeat++) {
    const last = await agendaLastLinesWithFiller(repeat);
    last.forEach((l, i) => { if (section.test(l)) ends++; assert.doesNotMatch(l, section, `filler ${repeat}, agenda page ${i + 1} ends with "${l}"`); });
  }
  assert.equal(ends, 0);
});

// Ticket 62: a draft that starts with a table gets its « Projet de résolution : » label as a separate
// paragraph. Every draft here starts with a table, so the label must stay with the table, never end a page.
async function agendaTableDraftLastLines(repeat) {
  const saved = FILLER;
  FILLER = fillerOf(repeat);
  let d;
  try { d = dossier(); } finally { FILLER = saved; }
  const table = (n) => `| Poste | Montant |\n|---|---|\n${Array.from({ length: n }, (_, i) => `| Ligne ${i + 1} | ${i * 7 + 3} euros |`).join('\n')}`;
  d.resolutions.items = d.resolutions.items.map((r, i) => (r.rule === 'information' || r.completion === 'draft' ? r : { ...r, text: `${table(3 + (i % 5))}\n\n${FILLER}`, preamble: '' }));
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.click('#agenda-open');
  const f = save(`agenda-table-${repeat}.pdf`, await ff.printPdf());
  await ff.click('#agenda-close');
  const n = Number(execFileSync('pdfinfo', [f], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1]);
  const last = [];
  for (let p = 1; p <= n; p++) {
    const lines = execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', f, '-'], { encoding: 'utf8' }).split('\n').map((l) => l.trim()).filter(Boolean);
    last.push(lines.filter((l) => l !== TITLE).at(-1));
  }
  return last;
}

test('agenda pagination varied, drafts starting with a table: no page ends on a resolution label', async () => {
  const label = /^(Projets? de résolution :?|\d+(-[A-Z])? – .*)$/;
  for (let repeat = 2; repeat <= 24; repeat++) {
    const last = await agendaTableDraftLastLines(repeat);
    last.forEach((l, i) => assert.doesNotMatch(l, label, `filler ${repeat}, agenda page ${i + 1} ends with "${l}"`));
  }
});
