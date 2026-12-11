// Shared fixture of the printouts tests (ticket 55): one long synthetic dossier (never real data),
// the Firefox setup and the PDF helpers. Used by printouts.test.js and the printouts-pagination-*
// files, which are separate so that node --test runs them in parallel, each with its own Firefox.
// Set PRINTOUTS_DIR=some/dir to keep the PDFs and their text for visual review.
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

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
export const tmp = process.env.PRINTOUTS_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), 'printouts-'));
fs.mkdirSync(tmp, { recursive: true });

// Launches Firefox on an empty application.
export async function openApp() {
  const ff = await Firefox.launch();
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  return ff;
}

const G = 'Tantièmes Généraux';
const L = 'Tantièmes Ascenseur';
const NOW = new Date(2026, 2, 10, 19, 5);
export const TITLE = 'Assemblée générale ordinaire 2025 (10 mars 2026)';
export const fillerOf = (n) => 'Un paragraphe de texte synthétique pour allonger le document. '.repeat(n);

// 12 holders with irregular weights (general total 10 024). Present: h1-h5; represented: h6 by h1;
// correspondence: h7 and h8 (absent otherwise); absent: h9-h11; h12 arrives before r13.
const WEIGHTS = [1250, 980, 1100, 760, 940, 811, 900, 1007, 770, 640, 560, 306];
// filler: the text appended to every resolution; its length shifts the page boundaries.
export function dossier(filler = fillerOf(14)) {
  const res = (id, title, o = {}) => ({ id, title, text: `Texte ${title}.\n\n${filler}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });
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

export const flatten = (s) => s.replace(/‐\s*/g, '').replace(/[\s  ]+/g, ' ');
export const orderOf = (flat, regexes, from = 0) => {
  let last = from;
  for (const re of regexes) {
    const i = flat.slice(last).search(re);
    assert.ok(i >= 0, `missing or out of order: ${re}`);
    last += i + 1;
  }
};

export function pages(pdf) {
  const html = execFileSync('pdftotext', ['-bbox', pdf, '-'], { encoding: 'utf8' });
  return html.split('<page ').slice(1).map((chunk) => [...chunk.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)]
    .map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], text: m[5] })));
}

// Footer words sit below y 750; the body must end at least 15 mm (about 42 pt) above them.
export function checkFrame(pdf, label) {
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

export const pdfText = (pdf) => execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
export const save = (name, bytes) => { const f = path.join(tmp, name); fs.writeFileSync(f, bytes); return f; };

// Numbers: no 4-digit-or-longer run of digits outside the years, the postcode and fixed dates.
export function checkThousands(flat, label, fractions = true) {
  const stripped = flat.replace(/\b(2025|2026|75000)\b/g, '');
  const bad = stripped.match(/\b\d{4,}\b/g);
  assert.equal(bad, null, `${label}: unformatted numbers ${bad}`);
  if (fractions) assert.match(flat, /\b\d{1,2} \d{3}\/10 024\b/, `${label}: n/10 024`);
}

export const pageCount = (pdf) => Number(execFileSync('pdfinfo', [pdf], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1]);

// The last body line (running title excluded) of each page.
export function lastLines(pdf) {
  const last = [];
  for (let p = 1, n = pageCount(pdf); p <= n; p++) {
    const lines = execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', pdf, '-'], { encoding: 'utf8' }).split('\n').map((l) => l.trim()).filter(Boolean);
    last.push(lines.filter((l) => l !== TITLE).at(-1));
  }
  return last;
}

// Loads a dossier, opens a preview (#pv-open or #agenda-open), prints it and returns the PDF path.
export async function printDossier(ff, d, which, name) {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.click(`#${which}-open`);
  const f = save(name, await ff.printPdf());
  await ff.click(`#${which}-close`);
  return f;
}
