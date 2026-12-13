import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { insertResolution, groupWithNext } from '../../src/resolutions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-reset-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });

function seed() {
  const d = createEmptyDossier();
  d.building = { name: 'Résidence Test', address: '1 rue Test' };
  d.meeting = { date: '2026-06-10', place: 'Salle', host: 'Hôte', openingTime: '18:00', sessionOpenedAt: '18:10', closingTime: '20:00', accountingYear: 2025, budgetYear: 2027 };
  d.register = { keys: ['Tantièmes Généraux'], holders: [{ id: 'h1', name: 'Dupont', lots: ['1'], weights: { 'Tantièmes Généraux': 100 } }] };
  let list = d.resolutions;
  list = insertResolution(list, 0, { title: 'Budget', text: 'Budget 2027 de 5 000 €', recurrent: true, completion: 'done' }).list;
  list = insertResolution(list, 1, { title: 'Comptes A', text: 'A', recurrent: true, completion: 'ready' }).list;
  list = insertResolution(list, 2, { title: 'Comptes B', text: 'B', recurrent: true, completion: 'ready' }).list;
  list = insertResolution(list, 3, { title: 'Ponctuelle', text: 'P', recurrent: false, completion: 'done' }).list;
  d.resolutions = groupWithNext(list, list.items[1].id).list;
  d.council = { ...d.council, seats: 3, candidates: [{ id: 'c1', name: 'Candidat', holderId: null }], nextId: 2 };
  d.minutes = { ...d.minutes, reservations: 'Une réserve' };
  return d;
}

beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(seed())]);
  await ff.goto(URL_APP);
});

const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');

test('preview lists categories; cancel changes nothing', async () => {
  const before = await ff.run('return localStorage.getItem("agenisator.dossier")');
  await ff.click('#reset-open');
  assert.equal(await ff.isVisible('#reset-preview'), true);
  assert.match(await ff.text('#reset-retained'), /1 copropriétaire/);
  assert.match(await ff.text('#reset-cleared'), /candidat/);
  assert.match(await ff.text('#reset-cleared'), /texte de consultation des pièces/);
  assert.match(await ff.text('#reset-removed'), /Ponctuelle/);
  assert.match(await ff.text('#reset-preview-flags'), /2027/);
  await ff.click('#reset-cancel');
  assert.equal(await ff.isVisible('#reset-preview'), false);
  assert.equal(await ff.run('return localStorage.getItem("agenisator.dossier")'), before);
});

test('confirm resets, shows review prompts; restoring the backup brings everything back', async () => {
  await ff.run(`window.__blob = null; const o = URL.createObjectURL;
    URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };`);
  await ff.click('#reset-open');
  await ff.click('#reset-export');
  const backup = await ff.run('return window.__blob.text()');
  await ff.click('#reset-confirm');
  const d = await stored();
  assert.equal(d.meeting.date, '');
  assert.equal(d.meeting.sessionOpenedAt, '');
  assert.equal(d.meeting.accountingYear, null);
  assert.deepEqual(d.resolutions.items.map((r) => r.title), ['Budget', 'Comptes A', 'Comptes B']);
  assert.ok(d.resolutions.items.every((r) => r.completion === 'draft'));
  assert.equal(d.resolutions.items[1].groupId, d.resolutions.items[2].groupId);
  assert.equal(d.council.candidates.length, 0);
  assert.equal(d.minutes.reservations, '');
  assert.equal(d.register.holders.length, 1);
  assert.equal(d.registerReviewPending, true);
  assert.equal(await ff.isVisible('#register-review'), true);
  assert.equal(await ff.isVisible('#reset-instructions'), true);
  assert.match(await ff.text('#reset-flag-list'), /2027/);
  assert.equal(await ff.value('#meeting-date'), '');

  await ff.click('#register-review-done');
  assert.equal((await stored()).registerReviewPending, false);

  const file = path.join(tmp, 'backup.json');
  fs.writeFileSync(file, backup);
  await ff.sendKeys('#import-file', file);
  await wait();
  await ff.click('#import-confirm');
  const back = await stored();
  assert.equal(back.meeting.date, '2026-06-10');
  assert.equal(back.resolutions.items.length, 4);
  assert.equal(back.council.candidates.length, 1);
  assert.equal(back.minutes.reservations, 'Une réserve');
  assert.equal(back.registerReviewPending, false);
});
