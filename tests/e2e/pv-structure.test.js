// Ticket 50: PV print structure (title block, opening, attendance groups, events as prose, ending).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance, recordAttendanceEvent } from '../../src/attendance.js';
import { startDraft, toutPour, recordBallot } from '../../src/ballots.js';
import { publishAgenda } from '../../src/publications.js';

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
const res = (id, title) => ({ id, title, text: `Texte ${title}.`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null });

// Synthetic: DURAND present, PETIT represented by DURAND, MARTIN voted by correspondence,
// LEROY absent, ROBERT absent then arriving before the second vote.
function dossier() {
  let d = createEmptyDossier();
  d.building = { name: 'Résidence Exemple', address: '12 rue des Tests, 75000 Ville' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'la salle commune', host: 'Mme Hôte', openingTime: '18:00', sessionOpenedAt: '18:30', closingTime: '21:15', accountingYear: 2025, budgetYear: 2026 };
  const people = [['DURAND', 2500], ['PETIT', 3000], ['MARTIN', 1500], ['LEROY', 1000], ['ROBERT', 2024]];
  d.register = { keys: [G], holders: people.map(([n, w], i) => ({ id: `h${i + 1}`, name: n, lots: [String(i + 1)], weights: { [G]: w } })) };
  d.resolutions = { nextId: 3, items: [res('r1', 'Première'), res('r2', 'Seconde')] };
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-02-01', now: '2026-02-01T10:00:00Z' }).publications;
  d.correspondence.forms.push({ id: 'f1', holderId: 'h3', receivedOn: '2026-03-01', channel: 'post', sentOn: '', presumeSendDate: false, resolutionId: 'r1', round: 1, choice: 'pour', note: '' });
  d.correspondence.nextId = 2;
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } });
  d.attendance = a;
  const vote = (id) => { const r = recordBallot(d, toutPour(startDraft(d, id).draft), { now: new Date(2026, 2, 10, 19, 5) }); assert.equal(r.ok, true, r.error); d = r.dossier; };
  vote('r1');
  const ev = recordAttendanceEvent(d.attendance, d.register, { kind: 'arrival', subject: { type: 'holder', holderId: 'h5' }, time: '19:30', beforeResolutionId: 'r2', changes: [{ holderId: 'h5', after: { status: 'present' } }] });
  assert.equal(ev.ok, true, ev.error);
  d.attendance = ev.attendance;
  vote('r2');
  d.minutes = { ...d.minutes, roles: { president: 'Mme Présidente', scrutateur1: 'M. Premier', scrutateur2: 'Mme Seconde', secretary: '', syndic: 'M. Syndic', syndicIsSecretary: true, additionalSyndicBlock: false },
    closingRemarks: 'Remarque finale du secrétaire.' };
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, v.errors?.join());
  return v.dossier;
}

async function printedText() {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...dossier(), revision: 1 })]);
  await ff.reload();
  await ff.click('#pv-open');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pvs-')), 'pv.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  return execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' });
}

test('PV print: title, opening, five attendance groups, constitution, late arrivals, ending order', async () => {
  const text = await printedText();
  if (process.env.PV_DUMP) fs.writeFileSync(process.env.PV_DUMP, text);
  const flat = text.replace(/\u2010\s*/g, '').replace(/[\s\u00a0\u202f]+/g, ' ');
  const at = (re) => { const i = flat.search(re); assert.ok(i >= 0, `missing ${re}`); return i; };
  const order = [
    /Procès-verbal de séance de l'assemblée générale ordinaire des copropriétaires du 12 rue des Tests, 75000 Ville au titre de l'année 2025/i,
    /Le 10 mars 2026 à 18 h 30, sur convocation adressée individuellement à chaque copropriétaire, s'est déroulée, chez Mme Hôte – la salle commune,/,
    /Après vérification de la feuille de présence signée en entrant en séance, il est constaté que :/,
    /Copropriétaires présents : 1\/5 copropriétaires représentant 2 500\/10 024 tantièmes : DURAND \(2 500\)/,
    /Copropriétaires représentés : 1\/5 copropriétaires représentant 3 000\/10 024 tantièmes : PETIT \(3 000\) \(représenté par DURAND\)/,
    /Copropriétaires ayant voté par correspondance : 1\/5 copropriétaires représentant 1 500\/10 024 tantièmes : MARTIN \(1 500\)/,
    /Sont présents ou représentés : 2\/5 copropriétaires représentant 5 500\/10 024 tantièmes\./,
    /Copropriétaires absents et non représentés : 2\/5 copropriétaires représentant 3 024\/10 024 tantièmes : LEROY \(1 000\), ROBERT \(2 024\)/,
    /L'assemblée générale, se trouvant régulièrement constituée avec 5 500\/10 024 tantièmes généraux et 2\/5 copropriétaires présents ou représentés, peut valablement délibérer\./,
    /Copropriétaires arrivés en cours d'assemblée : Arrivée au vote 02 : ROBERT \(2 024\)/,
    /Arrivée de ROBERT\. La feuille de présence fait désormais état de 7 524\/10 024 tantièmes généraux et 3\/5 copropriétaires présents ou représentés\./,
    /La feuille de présence, certifiée par le président de séance, est annexée au présent procès-verbal\./,
    /Sur interpellation du Président, personne ne demandant la parole, la séance est levée à 21 h 15\./,
    /Le président Les Scrutateurs Le secrétaire/,
    /Important : Les actions en contestation des décisions des assemblées générales doivent, à peine de déchéance/,
    /Remarque finale du secrétaire\./,
  ];
  let last = -1;
  for (const re of order) { const i = at(re); assert.ok(i > last, `out of order: ${re}`); last = i; }
  assert.match(flat, /Mme Présidente M. Premier M. Syndic Mme Seconde|Mme Présidente M. Premier Mme Seconde M. Syndic/);
  assert.doesNotMatch(flat, /Président de séance :|Présences|Délibérations|Clôture/);
  assert.doesNotMatch(flat, /\(s\)|Participants après cet événement/);
});

test('the screen editors for roles and closing stay, with an opening text editor', async () => {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...dossier(), revision: 1 })]);
  await ff.reload();
  for (const id of ['pv-president', 'pv-scrutateur1', 'pv-closing-text', 'pv-legal', 'pv-opening-text']) {
    assert.equal(await ff.run('return Boolean(document.getElementById(arguments[0]))', [id]), true, id);
  }
  assert.match(await ff.run('return document.getElementById("pv-opening-text").value'), /^Le \{date\} à \{heure\}/);
});
