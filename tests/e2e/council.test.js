import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-council-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const CSV = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nAlpha;1;100\nBeta;2;200\nGamma;3;300\n';
const choose = (sel, value) => ff.run(
  'const s = document.querySelector(arguments[0]); s.value = arguments[1]; s.dispatchEvent(new Event("change", {bubbles:true}));', [sel, value]);
const check = (sel, on = true) => ff.run(
  'const c = document.querySelector(arguments[0]); if (c.checked !== arguments[1]) c.click();', [sel, on]);

async function prepare(kind = 'council') {
  const p = path.join(tmp, 'r.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  const d = await stored();
  d.resolutions = { nextId: 2, items: [
    { id: 'r1', title: 'Désignation du conseil syndical', text: 'Élection des membres.', rule: 'art25', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: kind === 'council' ? 'conseil-syndical' : null, ...(kind ? { kind } : {}) },
    { id: 'r2', title: 'Autre', text: 'Texte.', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null },
  ] };
  d.resolutions.nextId = 3;
  const att = { proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } };
  d.attendance.entries = { h1: { status: 'present', ...att }, h2: { status: 'present', ...att }, h3: { status: 'present', ...att } };
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
}

async function addCandidate(name) {
  await ff.type('.council-new-name', name);
  await ff.click('.council-add');
}

test('candidates voted one by one, reviewed, printed in the PV, and cleared of links by register replacement', async () => {
  await prepare();
  await addCandidate('Alice');
  await addCandidate('Bob');
  // Alice: all pour (600 > 300). Bob: Gamma contre, others pour is 300, not > 300.
  await ff.click('.council-list tr[data-candidate="c1"] .council-vote');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  await ff.click('.council-list tr[data-candidate="c2"] .council-vote');
  await ff.click('#ballot-tout-pour');
  await choose('tr[data-holder="h3"] .ballot-choice', 'contre');
  await ff.click('#ballot-record');
  let d = await stored();
  assert.deepEqual(d.ballots.items.map((b) => [b.candidateName, b.adopted]), [['Alice', true], ['Bob', false]]);

  // Review without confirmation is refused.
  await ff.type('.council-seats', '1');
  await ff.run('document.querySelector(".council-seats").dispatchEvent(new Event("change", {bubbles:true}))');
  await check('.council-review-rows tr[data-candidate="c1"] .council-elected');
  await ff.click('.council-record-review');
  assert.match(await ff.text('.council-error'), /Confirmez/);
  await check('.council-confirm');
  await ff.click('.council-record-review');
  d = await stored();
  assert.equal(d.ballots.items.at(-1).kind, 'council-review', await ff.text('.council-error'));

  await ff.click('#pv-open');
  const pv = await ff.text('#pv-preview');
  assert.match(pv, /Candidat : Alice — Élu/);
  assert.match(pv, /Candidat : Bob — Non élu/);
  assert.match(pv, /Membres du conseil syndical élus : Alice/);
  assert.match(pv, /Candidats non élus : Bob/);
  await ff.click('#pv-close');

  // Reload keeps everything.
  await ff.reload();
  assert.equal((await stored()).council.candidates.length, 2);

  // Register replacement: names stay, ballots go.
  const p = path.join(tmp, 'r2.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  d = await stored();
  assert.deepEqual(d.council.candidates.map((c) => c.name), ['Alice', 'Bob']);
  assert.equal(d.ballots.items.length, 0);
});

test('no member designated must be stated explicitly and prints in the PV', async () => {
  await prepare();
  await addCandidate('Alice');
  await ff.click('.council-list tr[data-candidate="c1"] .council-vote');
  await choose('tr[data-holder="h1"] .ballot-choice', 'pour');
  await choose('tr[data-holder="h2"] .ballot-choice', 'contre');
  await choose('tr[data-holder="h3"] .ballot-choice', 'contre');
  await ff.click('#ballot-record');
  await ff.type('.council-seats', '2');
  await ff.run('document.querySelector(".council-seats").dispatchEvent(new Event("change", {bubbles:true}))');
  await check('.council-confirm');
  await ff.click('.council-record-review');
  assert.match(await ff.text('.council-error'), /aucun membre/i);
  await check('.council-no-member');
  await ff.click('.council-record-review');
  await ff.click('#pv-open');
  assert.match(await ff.text('#pv-preview'), /Aucun membre du conseil syndical n'a pu être désigné/);
});

test('council UI lives only in the marked card; the marker is editable', async () => {
  await prepare('council');
  assert.equal(await ff.run('return document.querySelectorAll("#council-section, .council-resolution").length'), 0);
  assert.equal(await ff.run('return document.querySelectorAll(".resolution[data-id=r1] .council-panel").length'), 1);
  assert.equal(await ff.run('return document.querySelectorAll(".resolution[data-id=r2] .council-panel, .resolution[data-id=r2] .ballot-open").length'), 1); // r2 only has its normal Voter
  assert.equal(await ff.run('return document.querySelectorAll(".resolution[data-id=r1] .ballot-open").length'), 0);
  assert.equal(await ff.run('return document.querySelectorAll(".resolution[data-id=r1] .res-kind-badge").length'), 1);
  // Type is the first setting and lists ordinaire, bureau, conseil syndical.
  assert.equal(await ff.run('return document.querySelector(".resolution[data-id=r1] .res-settings select").classList.contains("res-kind")'), true);
  assert.deepEqual(await ff.run('return [...document.querySelectorAll(".resolution[data-id=r1] .res-kind option")].map((o) => o.value)'), ['', 'bureau', 'council', 'fonds-travaux']);
  // Unmark r1, mark r2.
  await choose('.resolution[data-id="r1"] .res-kind', '');
  await choose('.resolution[data-id="r2"] .res-kind', 'council');
  const d = await stored();
  assert.deepEqual(d.resolutions.items.map((r) => r.kind ?? null), ['ordinary', 'council']);
  assert.equal(await ff.run('return document.querySelectorAll(".council-panel").length'), 1);
  assert.equal(await ff.run('return document.querySelectorAll(".resolution[data-id=r2] .council-panel").length'), 1);
});

test('an old dossier without the marker is migrated on load', async () => {
  await prepare(null);
  // No kind and no template: nothing is marked.
  assert.equal(await ff.run('return document.querySelectorAll(".council-panel").length'), 0);
  const d = await stored();
  d.resolutions.items[0].templateId = 'conseil-syndical';
  d.council = { ...d.council, nextId: 2, candidates: [{ id: 'c1', name: 'Alice', holderId: null }] };
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
  assert.equal(await ff.run('return document.querySelectorAll(".resolution[data-id=r1] .council-panel").length'), 1);
});
