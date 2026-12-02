import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-cor-'));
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


const fill = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("input", {bubbles:true}));', [sel, v]);
const openTools = (sel) => ff.run('document.querySelector(arguments[0]).open = true', [sel]);
const manage = (rid = 'r1') => ff.click(`.ballot-row[data-resolution="${rid}"] .ballot-manage-open`);
const closeManage = () => ff.click('#vote-dialog .manage-close');

async function recordRejected() {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await ff.click('#ballot-tout-pour');
  await choose('tr[data-holder="h2"] .ballot-choice', 'contre');
  await ff.click('#ballot-record');
}

test('override shows the flag in the interface and JSON, never in the PV; correction keeps history', async () => {
  await recordRejected();
  assert.match(await ff.text('.ballot-row[data-resolution="r1"]'), /Rejetée/);
  await manage();
  await openTools('.ballot-tools');
  await fill('.ballot-tools .tool-reason', 'Décision de séance');
  await ff.click('.ballot-tools .tool-override-go');
  const d = await stored();
  assert.equal(d.ballots.items[0].override.reason, 'Décision de séance');
  assert.equal(d.ballots.items[0].adopted, true);
  assert.equal(d.ballots.items[0].calculation.C, 200);
  assert.match(await ff.text('.ballot-row[data-resolution="r1"]'), /Résultat forcé/);
  await closeManage();
  await ff.click('#pv-open');
  const pv = await ff.run('return document.querySelector("#pv-preview .pv-page").textContent');
  assert.match(pv, /Résolution adoptée/);
  assert.match(pv, /CONTRE : 1 copropriétaire/);
  assert.doesNotMatch(pv, /forcé|Décision de séance/);
  await ff.click('#pv-close');
  await manage();
  await openTools('.ballot-tools');
  await fill('.ballot-tools .tool-reason', 'Erreur de saisie');
  await choose('.ballot-tools .tool-choice[data-holder="h2"]', 'pour');
  await ff.click('.ballot-tools .tool-correct-go');
  const c = (await stored()).ballots.items[0];
  assert.equal(c.revisions.length, 1);
  assert.equal(c.revisions[0].reason, 'Erreur de saisie');
  assert.equal(c.override, null);
  await openTools('.ballot-tools');
  assert.match(await ff.text('.ballot-history'), /Erreur de saisie/);
});

test('linked new ballot needs an explicit operative choice; no-decision entry is recorded', async () => {
  await recordRejected();
  await manage();
  await openTools('.ballot-tools');
  await fill('.ballot-tools .tool-reason', 'Vote renouvelé');
  await ff.click('.ballot-tools .tool-relink');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  assert.match(await ff.text('#ballot-error'), /Choisissez/);
  await ff.click('input[name="ballot-operative"][value="new"]');
  await ff.click('#ballot-record');
  const items = (await stored()).ballots.items;
  assert.equal(items.length, 2);
  assert.equal(items[1].linkedTo, 'b1');
  assert.equal(items[1].operative, true);
  assert.equal(items[0].operative, false);
  await manage();
  await openTools('.nodecision-tools');
  await fill('.nodecision-reason', 'Reportée');
  await choose('.nodecision-first', 'b2');
  await ff.click('.nodecision-go');
  assert.equal((await stored()).ballots.items[2].kind, 'no-decision');
  assert.match(await ff.text('.ballot-row[data-resolution="r1"]'), /sans décision : Reportée/);
});
