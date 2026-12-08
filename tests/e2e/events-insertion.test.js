import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-ins-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  await ff.view('assemblee');
});

const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const CSV = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nAlpha;1;100\nBeta;2;200\nGamma;3;300\n';
const choose = (sel, value) => ff.run(
  'const s = document.querySelector(arguments[0]); s.value = arguments[1]; s.dispatchEvent(new Event("change", {bubbles:true}));', [sel, value]);
const count = (sel) => ff.run('return document.querySelectorAll(arguments[0]).length', [sel]);
const res = (id, title) => ({ id, title, text: `Texte ${id}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null });

async function prepare() {
  const p = path.join(tmp, 'r.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  const d = await stored();
  d.resolutions = { nextId: 4, items: [res('r1', 'Un'), res('r2', 'Deux'), res('r3', 'Trois')] };
  d.attendance.entries = { h1: { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } } };
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
}

test('an insertion row sits before every card and at the end, none inside a card', async () => {
  await prepare();
  assert.equal(await count('.res-insert-row'), 4);
  assert.equal(await count('.res-insert-row .res-insert-resolution'), 4);
  assert.equal(await count('.res-insert-row .res-insert-event'), 4);
  assert.equal(await count('.resolution .res-insert-resolution, .resolution .res-insert-event'), 0);
  assert.equal(await count('.res-insert-end'), 1);
});

test('with no resolution a single row offers the three buttons', async () => {
  assert.equal(await count('.res-insert-row'), 1);
  assert.equal(await count('.res-insert-row button'), 3);
});

test('a resolution is inserted exactly at the clicked row', async () => {
  await prepare();
  await ff.run('document.querySelector(\'.res-insert-row[data-before="r3"] .res-insert-resolution\').click()');
  const ids = (await stored()).resolutions.items.map((r) => r.id);
  assert.equal(ids.length, 4);
  assert.deepEqual([ids[0], ids[1], ids[3]], ['r1', 'r2', 'r3']);
});

test('an event is placed before the clicked row, the dialog title says where, rows appear and survive reload', async () => {
  await prepare();
  await ff.run('document.querySelector(\'.res-insert-row[data-before="r2"] .res-insert-event\').click()');
  const title = await ff.text('#event-dialog .app-dialog-title');
  assert.match(title, /entre la résolution 1 et la résolution 2/);
  await choose('.ev-kind', 'arrival');
  await choose('.ev-subject', 'holder:h2');
  await ff.run('document.querySelector(".ev-time").value = "19:42"');
  await ff.click('.ev-propose');
  await ff.click('.ev-confirm');
  const ev = (await stored()).attendance.events[0];
  assert.equal(ev.beforeResolutionId, 'r2');
  // The row sits in the list just before the insertion row of r2.
  const order = await ff.run('return [...document.querySelectorAll(".res-list > li")].map((li) => li.className.split(" ")[0] + (li.dataset.event ?? ""))');
  assert.deepEqual(order.slice(0, 5), ['res-insert-row', 'resolution', 'ev-itema1', 'res-insert-row', 'resolution']);
  await ff.reload();
  assert.equal(await count('.ev-item'), 1);
});

test('first row says « avant la résolution 1 »; the dialog can be closed without recording', async () => {
  await prepare();
  await ff.run('document.querySelector(\'.res-insert-row[data-before="r1"] .res-insert-event\').click()');
  assert.match(await ff.text('#event-dialog .app-dialog-title'), /avant la résolution 1/);
  await ff.click('#event-dialog .ev-close');
  assert.equal(await ff.run('return document.querySelector("#event-dialog").open'), false);
  assert.equal((await stored()).attendance.events.length, 0);
});

test('placing an event before an already voted resolution warns and keeps the ballot', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  await wait();
  const frozen = JSON.stringify((await stored()).ballots.items[0]);
  await ff.run('document.querySelector(\'.res-insert-row[data-before="r1"] .res-insert-event\').click()');
  assert.equal(await count('#event-dialog .ev-voted-warning'), 1);
  assert.match(await ff.text('#event-dialog .ev-voted-warning'), /déjà été votée/);
  await choose('.ev-kind', 'arrival');
  await choose('.ev-subject', 'holder:h2');
  await ff.click('.ev-propose');
  await ff.click('.ev-confirm');
  assert.equal(JSON.stringify((await stored()).ballots.items[0]), frozen);
  assert.equal((await stored()).attendance.events.length, 1);
});

test('an event is moved up across a resolution and back down; limits disable the buttons', async () => {
  await prepare();
  await ff.run('document.querySelector(\'.res-insert-row[data-before="r2"] .res-insert-event\').click()');
  await choose('.ev-kind', 'arrival');
  await choose('.ev-subject', 'holder:h2');
  await ff.click('.ev-propose');
  await ff.click('.ev-confirm');
  const rows = () => ff.run('return [...document.querySelectorAll(".res-list > li")].map((li) => li.className.split(" ")[0])');
  assert.deepEqual((await rows()).slice(0, 5), ['res-insert-row', 'resolution', 'ev-item', 'res-insert-row', 'resolution']);
  await ff.click('.ev-item .ev-up');
  assert.equal((await stored()).attendance.events[0].beforeResolutionId, 'r1');
  assert.deepEqual((await rows()).slice(0, 5), ['ev-item', 'res-insert-row', 'resolution', 'res-insert-row', 'resolution']);
  assert.equal(await ff.run('return document.querySelector(".ev-item .ev-up").disabled'), true);
  await ff.click('.ev-item .ev-down');
  assert.equal((await stored()).attendance.events[0].beforeResolutionId, 'r2');
  await ff.reload();
  assert.deepEqual((await rows()).slice(0, 3), ['res-insert-row', 'resolution', 'ev-item']);
});
