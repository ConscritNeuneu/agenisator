import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-bal-'));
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

async function prepare() {
  const p = path.join(tmp, 'r.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  // seed resolutions and attendance directly, then reload
  const d = await stored();
  d.resolutions = { nextId: 3, items: [
    { id: 'r1', title: 'Comptes', text: 'Texte voté', rule: 'art24', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null },
    { id: 'r2', title: 'Rapport', text: 'Rapport du conseil', rule: 'information', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null },
  ] };
  d.attendance.entries = {
    h1: { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } },
    h2: { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } },
  };
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
}

test('vote dialog: tout pour, live calculation, cancel discards, record persists a snapshot', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  assert.match(await ff.text('#ballot-calc'), /pour : 0/);
  await ff.click('#ballot-tout-pour');
  assert.match(await ff.text('#ballot-calc'), /P = 300/);
  await choose('tr[data-holder="h2"] .ballot-choice', 'contre');
  assert.match(await ff.text('#ballot-calc'), /C = 200/);
  await ff.click('#ballot-cancel');
  assert.equal((await stored()).ballots.items.length, 0);
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  const d = await stored();
  assert.equal(d.ballots.items.length, 1);
  assert.equal(d.ballots.items[0].calculation.P, 300);
  assert.equal(d.ballots.items[0].outcome, 'adopted');
  assert.match(await ff.text('.ballot-row[data-resolution="r1"]'), /Adoptée/);
  assert.equal(await ff.isVisible('#ballot-panel'), false);
});

test('information point marked discussed; register replacement clears ballots', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r2"] .info-discuss');
  assert.equal((await stored()).ballots.items[0].kind, 'information');
  const p = path.join(tmp, 'r2.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  assert.equal((await stored()).ballots.items.length, 0);
});

test('passerelle: a failed art 25 round stays pending, second round recorded in the dialog, survives reload', async () => {
  await prepare();
  const d = await stored();
  d.resolutions.items[0].rule = 'art25';
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h1"] .ballot-choice', 'contre');
  await choose('tr[data-holder="h2"] .ballot-choice', 'pour');
  await ff.click('#ballot-record');
  assert.match(await ff.text('.ballot-row[data-resolution="r1"] .passerelle-state'), /Second vote en attente/);
  // skipping needs a reason
  await ff.click('.ballot-row[data-resolution="r1"] .passerelle-skip');
  assert.match(await ff.text('#ballots-error'), /pourquoi/);
  await ff.click('.ballot-row[data-resolution="r1"] .passerelle-open');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  await wait();
  const b = (await stored()).ballots.items;
  assert.deepEqual(b.map((x) => x.round), [1, 2]);
  assert.equal(b[1].adopted, true);
  assert.equal(b[1].firstRoundId, b[0].id);
  await ff.reload();
  assert.match(await ff.text('.ballot-row[data-resolution="r1"] .passerelle-state'), /Second vote enregistré/);
});
