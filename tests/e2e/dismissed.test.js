import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, setChoice, recordBallot, confirmCollege } from '../../src/ballots.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); });

const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const KEY = 'Tantièmes Généraux';

// r1 has a recorded ballot, r2 has none.
async function seed() {
  let d = createEmptyDossier();
  d.register = { keys: [KEY], holders: [100, 200].map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEY]: w } })) };
  const item = (id) => ({ id, title: `Titre ${id}`, text: 'Texte', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, competitionId: null });
  d.resolutions = { nextId: 3, items: [item('r1'), item('r2')] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'present' });
  d.attendance = a;
  let draft = startDraft(d, 'r1').draft;
  for (const e of draft.entries) draft = setChoice(draft, e.holderId, 'pour');
  d = recordBallot(d, confirmCollege(draft), { now: new Date(2026, 11, 2, 14, 0) }).dossier;
  await ff.goto(URL_APP);
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
}

beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await seed();
  await ff.view('assemblee');
});

const card = (id) => `.resolution[data-id="${id}"]`;

test('delete is disabled with an explanation once ballots exist; free otherwise', async () => {
  assert.equal(await ff.run(`return document.querySelector('${card('r1')} .res-delete').disabled`), true);
  assert.ok((await ff.text(`${card('r1')} .res-delete-locked`)).length > 0);
  assert.equal(await ff.run(`return document.querySelector('${card('r2')} .res-delete').disabled`), false);
  assert.equal(await ff.run(`return document.querySelector('${card('r2')} .res-dismiss') === null`), true);
});

test('Écarter: cancel changes nothing, confirm dismisses with a reason and keeps ballots', async () => {
  await ff.click(`${card('r1')} .res-dismiss`);
  await ff.click(`${card('r1')} .res-dismiss-cancel`);
  assert.equal((await stored()).resolutions.items[0].completion, 'done');
  await ff.click(`${card('r1')} .res-dismiss`);
  await ff.run(`const e = document.querySelector('${card('r1')} .res-dismiss-why'); e.value = 'Reporté'; e.dispatchEvent(new Event('input', {bubbles: true}));`);
  await ff.click(`${card('r1')} .res-dismiss-confirm`);
  const d = await stored();
  assert.equal(d.resolutions.items[0].completion, 'dismissed');
  assert.equal(d.resolutions.items[0].dismissReason, 'Reporté');
  assert.equal(d.ballots.items.length, 1);
  assert.equal(await ff.run(`return document.querySelector('${card('r1')} .res-completion').value`), 'dismissed');
  assert.equal(await ff.run(`return document.querySelector('${card('r1')} .res-dismiss') === null`), true);
  assert.equal(await ff.run(`return document.querySelector('.ballot-row[data-resolution="r1"] .ballot-dismissed-flag') !== null`), true);
});

test('Avancement select can dismiss, then return to Brouillon', async () => {
  await ff.run(`const s = document.querySelector('${card('r2')} .res-completion'); s.value = 'dismissed'; s.dispatchEvent(new Event('change', {bubbles: true}));`);
  assert.equal((await stored()).resolutions.items[1].completion, 'dismissed');
  await ff.run(`const s = document.querySelector('${card('r2')} .res-completion'); s.value = 'draft'; s.dispatchEvent(new Event('change', {bubbles: true}));`);
  assert.equal((await stored()).resolutions.items[1].completion, 'draft');
});
