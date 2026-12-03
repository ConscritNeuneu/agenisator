// Print previews (PV, agenda) follow the dossier while open (issue #45). Synthetic data only.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-prev-'));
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
const setInput = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("input", {bubbles:true}));', [sel, v]);
const pvText = () => ff.run('return document.querySelector("#pv-preview .pv-page").textContent');
const agendaText = () => ff.run('return document.querySelector("#agenda-preview .agenda-page").textContent');
const present = { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } };

async function prepare() {
  const p = path.join(tmp, 'r.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  const d = await stored();
  d.resolutions = { nextId: 3, items: [
    { id: 'r1', title: 'Comptes', text: 'Texte voté', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null },
    { id: 'r2', title: 'Budget', text: 'Texte du budget', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null },
  ] };
  d.attendance.entries = { h1: present, h2: present };
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
}

test('an open PV preview follows a revote, an attendance event and an import; a closed one stays closed', async () => {
  await prepare();
  // Closed preview stays closed after a commit.
  await setInput('#building-name', 'Résidence Test');
  assert.equal(await ff.isVisible('#pv-preview'), false);

  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  await ff.click('#pv-open');
  assert.equal(await ff.isVisible('#pv-preview'), true);
  assert.match(await pvText(), /Votent POUR : 2 copropriétaires sur 3/);

  // Revote with one contre while the preview stays open.
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h2"] .ballot-choice', 'contre');
  await ff.type('#ballot-link-reason', 'Erreur de décompte');
  await ff.click('input[name="ballot-operative"][value="new"]');
  await ff.click('#ballot-record');
  assert.equal(await ff.isVisible('#pv-preview'), true);
  assert.match(await pvText(), /Vote CONTRE : 1 copropriétaire sur 3[^.]*\./);

  // Attendance event.
  await ff.run('document.querySelector(\'.res-insert-row[data-before="r2"] .res-insert-event\').click()');
  await choose('.ev-kind', 'arrival');
  await choose('.ev-subject', 'holder:h3');
  await ff.run('document.querySelector(".ev-time").value = "19:42"');
  await ff.click('.ev-propose');
  await ff.click('.ev-confirm');
  assert.match(await pvText(), /Arrivée de Gamma\./);

  // JSON import.
  const incoming = await stored();
  incoming.building.name = 'Résidence Importée';
  const f = path.join(tmp, 'in.json'); fs.writeFileSync(f, JSON.stringify(incoming));
  await ff.sendKeys('#import-file', f);
  await wait();
  await ff.click('#import-confirm');
  assert.equal(await ff.isVisible('#pv-preview'), true);
  assert.match(await pvText(), /Résidence Importée/);

  // Closed preview stays closed after commits.
  await ff.click('#pv-close');
  await setInput('#building-name', 'Autre nom');
  assert.equal(await ff.isVisible('#pv-preview'), false);
});

test('beforeprint rebuilds a stale open preview', async () => {
  await prepare();
  await ff.click('#pv-open');
  await ff.run('document.querySelector("#pv-preview .pv-page").textContent = "PÉRIMÉ"');
  await ff.run('window.dispatchEvent(new Event("beforeprint"))');
  const t = await pvText();
  assert.doesNotMatch(t, /PÉRIMÉ/);
  assert.match(t, /Procès-verbal/);
  await ff.click('#pv-close');
  await ff.run('window.dispatchEvent(new Event("beforeprint"))');
  assert.equal(await ff.isVisible('#pv-preview'), false);
});

test('the live agenda preview follows edits; a published edition shown is never rebuilt', async () => {
  await prepare();
  await ff.click('#agenda-open');
  assert.match(await agendaText(), /Comptes/);
  await setInput('.resolution[data-id="r1"] .res-title', 'Comptes modifiés');
  assert.equal(await ff.isVisible('#agenda-preview'), true);
  assert.match(await agendaText(), /Comptes modifiés/);

  // Publish, then show the edition and edit the draft.
  await ff.click('#agenda-close');
  await setInput('.pub-date', '2026-02-01');
  await ff.click('.pub-publish');
  await ff.click('.pub-print');
  assert.match(await agendaText(), /Comptes modifiés/);
  await setInput('.resolution[data-id="r1"] .res-title', 'Titre après publication');
  const t = await agendaText();
  assert.match(t, /Comptes modifiés/);
  assert.doesNotMatch(t, /Titre après publication/);
  await ff.run('window.dispatchEvent(new Event("beforeprint"))');
  assert.doesNotMatch(await agendaText(), /Titre après publication/);

  // Reopening the live agenda shows the current draft again.
  await ff.click('#agenda-close');
  await ff.click('#agenda-open');
  assert.match(await agendaText(), /Titre après publication/);
  await setInput('.resolution[data-id="r1"] .res-title', 'Encore un titre');
  assert.match(await agendaText(), /Encore un titre/);
});
