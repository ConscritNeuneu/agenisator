// Ticket 51: PV resolution blocks (bands, requirement box, information, council, second round),
// checked on the printed PDF of a synthetic dossier.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, startSecondRound, setChoice, confirmCollege, recordBallot, markDiscussed } from '../../src/ballots.js';
import { groupWithNext } from '../../src/resolutions.js';
import { addCandidate, recordCouncilReview } from '../../src/council.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
let ff;
before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const G = 'Tantièmes Généraux';
const A = 'Tantièmes Ascenseur';
const NOW = new Date(2026, 2, 10, 19, 5);
const res = (id, title, o = {}) => ({ id, title, text: `Texte ${title}.`, rule: 'art24', keyId: null, recurrent: false, completion: 'done', groupId: null, templateId: null, ...o });

// Numbers: 1 information, 2 all-information group (2-A, 2-B), 3 art24, 4 art25 on the lift key,
// 5 art25 with a second round, 6 group of three (06-A..C, one information), 7 council (4 candidates), 8 draft (omitted).
function dossier() {
  let d = createEmptyDossier();
  d.building = { name: 'Résidence Exemple', address: '12 rue des Tests, 75000 Ville' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'la salle commune', host: 'Mme Hôte', openingTime: '18:00', sessionOpenedAt: '18:30', closingTime: '21:15', accountingYear: 2025, budgetYear: 2026 };
  d.register = { keys: [G, A], holders: Array.from({ length: 5 }, (_, i) => ({ id: `h${i + 1}`, name: `COPRO${i + 1}`, lots: [String(i + 1)], weights: { [G]: 1000, [A]: i < 3 ? 1000 : 0 } })) };
  d.resolutions = { nextId: 20, items: [
    res('r1', 'Rapport annuel', { rule: 'information' }),
    res('r2', 'Information un', { rule: 'information' }), res('r3', 'Information deux', { rule: 'information' }),
    res('r4', 'Approbation des comptes'),
    res('r5', 'Remplacement de l\'ascenseur', { rule: 'art25', keyId: A }),
    res('r6', 'Travaux de toiture', { rule: 'art25' }),
    res('r7', 'Budget prévisionnel'), res('r8', 'Fonds de travaux'), res('r9', 'Rapport sur le fonds', { rule: 'information' }),
    res('r10', 'Désignation du conseil syndical', { rule: 'art25', templateId: 'conseil-syndical', text: 'L\'assemblée générale désigne les membres du conseil syndical.\n\nLa durée du mandat est de trois ans.' }),
    res('r11', 'Brouillon jamais imprimé', { completion: 'draft' }),
  ] };
  for (const id of ['r2', 'r7', 'r8']) d.resolutions = groupWithNext(d.resolutions, id).list;
  let a = createEmptyAttendance();
  for (let i = 1; i <= 5; i++) a = setEntry(a, `h${i}`, { status: 'present' });
  d.attendance = a;
  const rec = (r) => { assert.equal(r.ok, true, r.error); d = r.dossier; };
  const cast = (id, choices, opts = {}) => {
    const s = opts.round === 2 ? startSecondRound(d, id) : startDraft(d, id);
    let draft = s.draft;
    for (const e of draft.entries) draft = setChoice(draft, e.holderId, choices[e.holderId] ?? 'abstention');
    rec(recordBallot(d, confirmCollege(draft), { now: NOW }));
  };
  const pours = (n) => Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`h${i + 1}`, i < n ? 'pour' : 'contre']));
  for (const id of ['r1', 'r2', 'r3', 'r9']) d = markDiscussed(d, id, { now: NOW }).dossier;
  cast('r4', pours(5));
  cast('r5', pours(3));
  cast('r6', pours(2)); // 2000/5000: fails art 25, eligible for art 25-1
  cast('r6', pours(2), { round: 2 });
  cast('r7', pours(4));
  cast('r8', pours(1));
  for (const n of ['Alice', 'Bob', 'Chloé', 'Dan']) { const r = addCandidate(d.council, d.register, { name: n }); assert.equal(r.ok, true); d.council = r.council; }
  [4, 3, 3, 1].forEach((p, i) => {
    const s = startDraft(d, 'r10', { candidateId: `c${i + 1}` });
    let draft = s.draft;
    draft.entries.forEach((e, k) => { draft = setChoice(draft, e.holderId, k < p ? 'pour' : 'contre'); });
    rec(recordBallot(d, confirmCollege(draft), { now: NOW }));
  });
  rec(recordCouncilReview(d, 'r10', { seats: 2, electedIds: ['c1', 'c2'], ineligibleIds: [], confirmed: true }, { now: NOW }));
  d.ballots.items[3].override = { adopted: true, reason: 'MOTIF-INTERNE-SECRET', calculatedAdopted: false, at: '2026-03-10T19:00:00.000Z' };
  d.minutes = { ...d.minutes, roles: { president: 'Mme Présidente', scrutateur1: 'M. Premier', scrutateur2: 'Mme Seconde', secretary: '', syndic: 'M. Syndic', syndicIsSecretary: true, additionalSyndicBlock: false } };
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, v.errors?.join());
  return v.dossier;
}

async function printed() {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...dossier(), revision: 1 })]);
  await ff.reload();
  await ff.click('#pv-open');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pvb-')), 'pv.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  const raw = execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' });
  if (process.env.PV_BLOCKS_DUMP) fs.writeFileSync(process.env.PV_BLOCKS_DUMP, raw);
  return { raw, flat: raw.replace(/‐\s*/g, '').replace(/[\s  ]+/g, ' '), pdf: out };
}

test('PV blocks: bands, sub-headings, boxes, information, key, council, second round', async () => {
  const { raw, flat } = await printed();
  const at = (re, from = 0) => { const i = flat.slice(from).search(re); assert.ok(i >= 0, `missing ${re}`); return from + i; };

  // One band per agenda number, zero-padded, in order; no gap although r11 is a draft.
  const bands = [...flat.matchAll(/RÉSOLUTION N°(\d+)/gi)].map((m) => m[1]);
  assert.deepEqual(bands, ['01', '02', '03', '04', '05', '06', '07']);

  // Group of three under one band; the group name is not printed.
  const g = at(/RÉSOLUTION N°06/i);
  const a = at(/06-A – BUDGET PRÉVISIONNEL/i, g);
  const b = at(/06-B – FONDS DE TRAVAUX/i, a);
  const c = at(/06-C – RAPPORT SUR LE FONDS/i, b);
  assert.ok(g < a && a < b && b < c);
  assert.doesNotMatch(flat.slice(g, c), /RÉSOLUTION N°06.*RÉSOLUTION N°06/i);

  // Information: singular box, and one plural box for the all-information group 02-A / 02-B.
  assert.equal([...flat.matchAll(/Résolution n'ayant pas fait l'objet d'un vote/g)].length, 2, 'point 01 and the information member 06-C');
  assert.equal([...flat.matchAll(/Résolutions n'ayant pas fait l'objet d'un vote/g)].length, 1);
  const g2 = at(/RÉSOLUTION N°02/i);
  const plural = at(/Résolutions n'ayant pas fait l'objet d'un vote/, g2);
  assert.ok(plural > at(/02-B – INFORMATION DEUX/i, g2) && plural < at(/RÉSOLUTION N°03/i));

  // Requirement box with thousands separators and the lift key named.
  assert.match(flat, /Majorité requise : 2 501 tantièmes \(article 24\) Résolution adoptée/);
  assert.match(flat, /Majorité requise : 1 501 tantièmes ascenseur \(article 25\) Résolution adoptée/);
  assert.doesNotMatch(flat, /\b2501\b|\b1501\b/);
  // Vote lines: bold label column then the value.
  assert.match(raw, /Votent POUR :\s+5 copropriétaires sur 5, représentant 5 000\/5 000 tantièmes\./);

  // Second ballot under the same band, text not repeated.
  const r5 = at(/RÉSOLUTION N°05/i);
  const second = at(/Second vote \(article 25-1\)/, r5);
  assert.ok(second < at(/RÉSOLUTION N°06/i));
  assert.equal([...flat.matchAll(/Texte Travaux de toiture/g)].length, 1);
  assert.doesNotMatch(flat, /Second vote immédiat/);

  // Council: text, box, elected then not elected with vote lines each, closing sentence last.
  const r7 = at(/RÉSOLUTION N°07/i);
  const text = at(/L'assemblée générale désigne les membres du conseil syndical\./, r7);
  const box = at(/Majorité requise : 2 501 tantièmes \(article 25\)/, text);
  const elected = at(/Sont élus :/, box);
  const alice = at(/Alice/, elected);
  const bob = at(/Bob/, alice);
  const notElected = at(/Ne sont pas élus :/, bob);
  const chloe = at(/Chloé/, notElected);
  const dan = at(/Dan/, chloe);
  const closing = at(/La durée du mandat est de trois ans\./, dan);
  assert.ok(text < box && box < elected && elected < alice && alice < bob && bob < notElected && notElected < chloe && chloe < dan && dan < closing);
  assert.match(flat.slice(alice, bob), /Votent POUR/);
  assert.doesNotMatch(flat, /vérifiés par le secrétaire|Candidat :/);

  // Not printed: time of vote, override data, drafts, preamble-style internals.
  assert.doesNotMatch(flat, /19 h 05|À \d+ h/);
  assert.doesNotMatch(flat, /MOTIF-INTERNE-SECRET|forcé|Brouillon jamais imprimé/);
});

test('PV blocks: band background is forced for print and the vote lines and box stay together', async () => {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...dossier(), revision: 1 })]);
  await ff.reload();
  await ff.click('#pv-open');
  const styles = await ff.run(`const band = document.querySelector('.pv-band'); const box = document.querySelector('.pv-ballot');
    return [getComputedStyle(band).printColorAdjust, getComputedStyle(band).backgroundColor, getComputedStyle(band).fontWeight, getComputedStyle(box).breakInside, getComputedStyle(document.querySelector('.pv-result-box')).breakInside];`);
  assert.equal(styles[0], 'exact');
  assert.notEqual(styles[1], 'rgba(0, 0, 0, 0)');
  assert.equal(Number(styles[2]) >= 600, true);
  assert.deepEqual(styles.slice(3), ['avoid', 'avoid']);
});
