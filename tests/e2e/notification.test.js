// « Après l'AG » view: notification letters (ticket 114). Synthetic data only.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, setChoice, recordBallot, confirmCollege, toutPour } from '../../src/ballots.js';
import { addCandidate, recordCouncilReview } from '../../src/council.js';
import { recordNoDecision } from '../../src/corrections.js';
import { ART42_AL2 } from '../../src/notification-wording.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const KEY = 'Tantièmes Généraux';
const NOW = new Date(2026, 2, 10, 19, 5);
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const res = (id, title, o = {}) => ({ id, title, text: 'Texte', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });

function vote(d, id, choices) {
  let draft = startDraft(d, id).draft;
  for (const [h, c] of Object.entries(choices)) draft = setChoice(draft, h, c);
  return recordBallot(d, confirmCollege(toutPour(draft)), { now: NOW }).dossier;
}

// h1, h4, h5 present; h2 represented by h1; h3 absent. r1 adopted (h4 contre), r2 rejected (h4 pour).
function seed() {
  let d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', address: '1 rue Exemple', defaultAddress: '1 rue Exemple\n75000 Ville' };
  d.syndic = { ...d.syndic, name: 'Syndic Exemple', volunteer: true, sentFrom: 'Ville' };
  d.meeting = { ...d.meeting, date: '2026-03-10', accountingYear: 2025 };
  d.register = { keys: [KEY], holders: [1, 2, 3, 4, 5].map((i) => ({ id: `h${i}`, name: `Copro ${i}`, lots: [String(i)], address: `${i} rue Test`, comment: '', weights: { [KEY]: 100 } })) };
  d.resolutions = { nextId: 4, items: [res('r1', 'Budget'), res('r2', 'Travaux'), res('r3', 'Questions diverses', { rule: 'information' })] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } });
  a = setEntry(a, 'h4', { status: 'present' });
  a = setEntry(a, 'h5', { status: 'present' });
  d.attendance = a;
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'abstention' });
  d = vote(d, 'r2', { h1: 'contre', h2: 'contre', h4: 'pour', h5: 'abstention' });
  return d;
}

async function load(d) {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.view('apres-ag');
}

async function pdfPages() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'notification-')), 'p.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  return execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' }).split('\f').slice(0, -1);
}
const flat = (s) => s.replace(/\s+/g, ' ');

test('the view is in the menu after « Assemblée générale », never blocked, and works over file://', async () => {
  await load(seed());
  const labels = await ff.run('return [...document.querySelectorAll("#main-nav a")].map((a) => a.textContent)');
  assert.deepEqual(labels.slice(3, 5), ['Assemblée générale', "Après l'AG"]);
  assert.match(URL_APP, /^file:/);
  assert.equal(await ff.run('return document.querySelector(".notification-print-one").disabled'), false);
});

test('one letter: formal block for an opposant, art. 42 verbatim, votes and statuses', async () => {
  await load(seed());
  await ff.run('document.querySelector(".notification-holder-select").value = "h4"');
  await ff.click('.notification-print-one');
  assert.match(await ff.text('.notification-help'), /en-têtes et pieds de page/);
  const pages = await pdfPages();
  assert.equal(pages.length, 1);
  const t = flat(pages[0]);
  assert.match(t, /Notification du procès-verbal de l'assemblée générale du 10 mars 2026/);
  assert.match(t, /Copro 4/);
  assert.ok(t.includes(flat(ART42_AL2).replace(/\s+/g, ' ')), 'art. 42 al. 2 verbatim');
  assert.match(t, /01 Budget Résolution adoptée Contre Opposant\(e\)/);
  assert.match(t, /02 Travaux Résolution rejetée Pour Opposant\(e\)/);
  assert.match(t, /Point d'information, sans vote/);
  assert.match(t, /copie certifiée conforme/);
  assert.match(t, /Syndic Exemple, syndic bénévole/);
});

test('all letters: one page each, plain information letter without the block for a satisfied holder', async () => {
  await load(seed());
  await ff.click('.notification-print-all');
  const pages = await pdfPages();
  assert.equal(pages.length, 5);
  const byName = (n) => flat(pages.find((p) => p.includes(`Copro ${n}`)));
  assert.match(byName(1), /Résultat des votes de l'assemblée générale du 10 mars 2026/);
  assert.doesNotMatch(byName(1), /à peine de déchéance/);
  assert.match(byName(3), /Notification du procès-verbal/);
  assert.match(byName(3), /Absent\(e\), non représenté\(e\) Défaillant\(e\)/);
  assert.match(byName(5), /Abstention/);
  assert.doesNotMatch(byName(5), /à peine de déchéance/);
});

test('the notification preview is the only open preview', async () => {
  await load(seed());
  await ff.click('.notification-print-one');
  assert.equal(await ff.run('return document.body.dataset.printPreview'), 'notification');
  await ff.view('preparation');
  await ff.click('.liasse-print-one');
  assert.equal(await ff.run('return document.body.dataset.printPreview'), 'liasse');
  assert.equal(await ff.run('return document.getElementById("notification-preview").hidden'), true);
});

// Mixed dossier: ballot, council election (two candidates), no-decision, withdrawn, information, nothing recorded.
function mixedSeed() {
  let d = seed();
  d.resolutions = { nextId: 8, items: [
    res('r1', 'Budget'), res('r2', 'Conseil syndical', { rule: 'art25', completion: 'done' }), res('r3', 'Ravalement'),
    res('r4', 'Retirée', { completion: 'dismissed', dismissReason: 'Devis manquant' }), res('r5', 'Questions diverses', { rule: 'information' }), res('r6', 'Pas voté'),
  ] };
  d = { ...d, ballots: { ...d.ballots, items: [] }, attendance: d.attendance };
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'abstention' });
  const ids = [];
  for (const n of ['Alice', 'Bob']) { const r = addCandidate(d.council, d.register, { name: n }); d = { ...d, council: r.council }; ids.push(r.candidate.id); }
  const cand = (dos, id, choices) => {
    let draft = startDraft(dos, 'r2', { candidateId: id }).draft;
    for (const [h, c] of Object.entries(choices)) draft = setChoice(draft, h, c);
    return recordBallot(dos, confirmCollege(draft), { now: NOW }).dossier;
  };
  d = cand(d, ids[0], { h1: 'pour', h2: 'pour', h4: 'pour', h5: 'contre' });
  d = cand(d, ids[1], { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'contre' });
  d = recordCouncilReview(d, 'r2', { seats: 1, electedIds: [ids[0]], ineligibleIds: [], confirmed: true }).dossier;
  d = recordNoDecision(d, 'r3', { reason: 'Quorum insuffisant' }, { now: NOW }).dossier;
  return d;
}

test('mixed dossier: council candidates, no-decision, withdrawn, information and unrecorded points print correctly', async () => {
  await load(mixedSeed());
  await ff.run('document.querySelector(".notification-holder-select").value = "h5"');
  await ff.click('.notification-print-one');
  const t = flat((await pdfPages())[0]);
  assert.match(t, /02 Conseil syndical – Alice Élu\(e\) Contre Opposant\(e\)/);
  assert.match(t, /02 Conseil syndical – Bob Non élu\(e\) Contre/);
  assert.match(t, /03 Ravalement Aucune décision \(motif : Quorum insuffisant\)\./);
  assert.match(t, /04 Retirée Ce point a été retiré de l'ordre du jour \(motif : Devis manquant\)/);
  assert.match(t, /05 Questions diverses Point d'information, sans vote/);
  assert.match(t, /06 Pas voté Aucun vote enregistré/);
  assert.match(t, /02 – Conseil syndical – Alice \(Opposant\(e\)\)/);
  assert.doesNotMatch(t, /non repris dans cette lettre/);
});

// Notification table (ticket 116).
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const row = (id) => `tr[data-holder="${id}"]`;
const today = () => ff.run(`const n = new Date(); const p = (x) => String(x).padStart(2, '0'); return n.getFullYear() + '-' + p(n.getMonth() + 1) + '-' + p(n.getDate())`);
const frToday = async () => { const [y, m, d] = (await today()).split('-'); return `${d}/${m}/${y}`; };

test('the table lists every holder with e-mail, channel and letter type; opening a preview records nothing', async () => {
  const d = seed();
  d.register.holders[3].email = 'copro4@example.org';
  d.register.holders[3].notificationChannel = 'lrar';
  d.register.holders[3].choiceDate = '2026-01-05';
  await load(d);
  assert.equal(await ff.run('return document.querySelectorAll(".notification-rows tr").length'), 5);
  assert.match(await ff.text(`${row('h4')} .notification-cell-email`), /copro4@example.org/);
  assert.equal(await ff.text(`${row('h4')} .notification-cell-channel`), 'LRAR');
  assert.equal(await ff.text(`${row('h1')} .notification-cell-channel`), 'LRE (par défaut)');
  assert.equal(await ff.text(`${row('h4')} .notification-cell-kind`), 'Notification formelle');
  assert.equal(await ff.text(`${row('h1')} .notification-cell-kind`), "Lettre d'information");
  await ff.click(`${row('h4')} .notification-row-print`);
  assert.equal(await ff.isVisible('#notification-preview'), true);
  assert.deepEqual((await stored()).notifications ?? {}, {});
});

test('first print fills empty dates only for the previewed holders; a reprint keeps them', async () => {
  await load(seed());
  await ff.run('document.querySelector(".notification-holder-select").value = "h4"');
  await ff.click('.notification-print-one');
  await ff.run('window.dispatchEvent(new Event("beforeprint"))');
  const t = await today();
  let n = (await stored()).notifications;
  assert.equal(n.h4.notifiedOn, t);
  assert.equal(n.h1, undefined);
  assert.equal(await ff.value(`${row('h4')} .notification-date`), t);
  await ff.run('const i = document.querySelector("tr[data-holder=h4] .notification-date"); i.value = "2026-03-15"; i.dispatchEvent(new Event("change", { bubbles: true }))');
  await ff.run('window.dispatchEvent(new Event("beforeprint"))');
  assert.equal((await stored()).notifications.h4.notifiedOn, '2026-03-15');
  await ff.click('.notification-close');
  await ff.run('window.dispatchEvent(new Event("beforeprint"))');
  await ff.click('.notification-print-all');
  await ff.run('window.dispatchEvent(new Event("beforeprint"))');
  n = (await stored()).notifications;
  assert.equal(n.h4.notifiedOn, '2026-03-15');
  assert.equal(n.h1.notifiedOn, t);
});

test('« Aujourd\'hui », manual French date and clearing', async () => {
  await load(seed());
  await ff.click(`${row('h2')} .notification-today`);
  assert.equal((await stored()).notifications.h2.notifiedOn, await today());
  assert.equal(await ff.run('return document.querySelector("tr[data-holder=h2] .notification-date").value'), await today());
  await ff.type(`${row('h2')} .notification-date`, '05/04/2026');
  await ff.click(`${row('h1')} .notification-cell-name`);
  assert.equal((await stored()).notifications.h2.notifiedOn, '2026-04-05');
  await ff.sendKeys(`${row('h2')} .notification-date`, '\uE003'.repeat(10));
  await ff.sendKeys(`${row('h1')} .notification-date`, '');
  await ff.click(`${row('h1')} .notification-cell-name`);
  assert.equal((await stored()).notifications?.h2, undefined);
});

test('the override adds the formal block to a satisfied holder and is kept', async () => {
  await load(seed());
  await ff.click(`${row('h1')} .notification-force`);
  assert.equal((await stored()).notifications.h1.forceFormal, true);
  assert.equal(await ff.text(`${row('h1')} .notification-cell-kind`), 'Notification formelle');
  await ff.click(`${row('h1')} .notification-row-print`);
  assert.match(flat((await pdfPages())[0]), /à peine de déchéance/);
  await ff.reload();
  assert.equal(await ff.run('return document.querySelector("tr[data-holder=h1] .notification-force").checked'), true);
  // Unticking never removes a block the law requires.
  await ff.click(`${row('h4')} .notification-force`);
  await ff.click(`${row('h4')} .notification-force`);
  assert.equal(await ff.text(`${row('h4')} .notification-cell-kind`), 'Notification formelle');
});

test('the annual reset lists the notification data; cancel keeps it, confirm clears it', async () => {
  const d = seed();
  d.notifications = { h1: { notifiedOn: '2026-03-12', forceFormal: true } };
  await load(d);
  await ff.view('sauvegarde');
  await ff.click('#reset-open');
  assert.match(await ff.text('#reset-cleared'), /date de notification/);
  await ff.click('#reset-cancel');
  assert.deepEqual((await stored()).notifications, d.notifications);
  await ff.click('#reset-open');
  await ff.click('#reset-confirm');
  assert.deepEqual((await stored()).notifications, {});
});
