import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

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

const stored = () => ff.run('return localStorage.getItem("agenisator.dossier")');
const captureBlobs = () => ff.run(`window.__blob = null; const o = URL.createObjectURL;
  URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };`);
const setFailing = (on) => ff.run(`
  if (!window.__origSet) window.__origSet = Storage.prototype.setItem;
  Storage.prototype.setItem = ${on} ? function () { throw new Error('quota'); } : window.__origSet;`);

test('failed save shows an error, keeps edits, and offers retry and export', async () => {
  await ff.type('#building-name', 'Avant');
  const before = await stored();
  await setFailing(true);
  await ff.type('#building-address', '1 rue Test');
  assert.equal(await ff.isVisible('#save-problem'), true);
  assert.match(await ff.text('#save-problem-text'), /échoué/);
  assert.equal(await ff.value('#building-address'), '1 rue Test');
  assert.equal(await stored(), before);

  await captureBlobs();
  await ff.click('#save-export');
  const exported = JSON.parse(await ff.run('return window.__blob.text()'));
  assert.equal(exported.building.address, '1 rue Test');

  await setFailing(false);
  await ff.click('#save-retry');
  assert.equal(await ff.isVisible('#save-problem'), false);
  assert.equal(JSON.parse(await stored()).building.address, '1 rue Test');
});

test('stale tab cannot overwrite and is offered export or reload', async () => {
  await ff.type('#building-name', 'Avant');
  // Simulate another tab saving a newer revision.
  await ff.run(`const d = JSON.parse(localStorage.getItem("agenisator.dossier"));
    d.revision += 5; d.building.name = "Autre onglet";
    localStorage.setItem("agenisator.dossier", JSON.stringify(d));`);
  const other = await stored();
  await ff.type('#building-address', 'Mon adresse');
  assert.equal(await ff.isVisible('#save-problem'), true);
  assert.match(await ff.text('#save-problem-text'), /autre onglet/);
  assert.equal(await ff.isVisible('#save-reload'), true);
  assert.equal(await stored(), other);

  await captureBlobs();
  await ff.click('#save-export');
  const exported = JSON.parse(await ff.run('return window.__blob.text()'));
  assert.equal(exported.building.address, 'Mon adresse');

  await ff.click('#save-reload');
  assert.equal(await ff.isVisible('#save-problem'), false);
  assert.equal(await ff.value('#building-name'), 'Autre onglet');
  assert.equal(await ff.value('#building-address'), '');
  await ff.type('#building-address', 'Après');
  assert.equal(JSON.parse(await stored()).building.address, 'Après');
});

const OLD_SHAPE = () => JSON.stringify({ revision: 2, publications: { nextId: 1, editions: [] } });
const seedUnusable = async () => {
  await ff.run(`localStorage.setItem("agenisator.dossier", ${JSON.stringify(OLD_SHAPE())})`);
  await ff.goto(URL_APP);
};
const pause = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const tmpFile = (name, content) => {
  const p = path.join(os.tmpdir(), `agenisator-unusable-${process.pid}-${name}`);
  fs.writeFileSync(p, content);
  return p;
};

test('unusable stored dossier: register import replaces it and survives a reload', async () => {
  await seedUnusable();
  assert.match(await ff.text('#notice'), /inutilisable/);
  const csv = tmpFile('r.csv', 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nCopropriétaire A;1,2;600\nCopropriétaire B;3;400\n');
  await ff.sendKeys('#register-file', csv);
  await pause();
  await ff.click('#register-confirm');
  assert.equal(await ff.isVisible('#save-problem'), false);
  await ff.goto(URL_APP);
  assert.equal(await ff.isVisible('#notice'), false);
  assert.match(await ff.text('#register-table'), /Copropriétaire A/);
  fs.rmSync(csv, { force: true });
});

test('unusable stored dossier: restoring a JSON backup works', async () => {
  await ff.type('#building-name', 'Sauvegarde');
  const backup = tmpFile('b.json', await stored());
  await seedUnusable();
  await ff.sendKeys('#import-file', backup);
  await pause();
  await ff.click('#import-confirm');
  await ff.goto(URL_APP);
  assert.equal(await ff.value('#building-name'), 'Sauvegarde');
  fs.rmSync(backup, { force: true });
});

test('unusable stored dossier: download offers the raw string unchanged', async () => {
  await seedUnusable();
  assert.equal(await ff.isVisible('#unusable-download'), true);
  await captureBlobs();
  await ff.click('#unusable-download');
  assert.equal(await ff.run('return window.__blob.text()'), OLD_SHAPE());
  await ff.type('#building-name', 'X');
  assert.equal(await ff.isVisible('#unusable-download'), false);
});

test('a real conflict after loading unusable data is still refused', async () => {
  await seedUnusable();
  await ff.run(`const d = JSON.parse(localStorage.getItem("agenisator.dossier")); d.revision = 9; localStorage.setItem("agenisator.dossier", JSON.stringify(d));`);
  await ff.type('#building-name', 'X');
  assert.match(await ff.text('#save-problem-text'), /autre onglet/);
});

test('a failed save scrolls the banner into view and focuses it', async () => {
  await ff.run('document.body.style.minHeight = "6000px"');
  await setFailing(true);
  await ff.run('window.scrollTo(0, document.body.scrollHeight)');
  await ff.run(`const i = document.getElementById("building-name"); i.value = "Z"; i.dispatchEvent(new Event("input", { bubbles: true }));`);
  assert.equal(await ff.run('return document.activeElement.id'), 'save-problem');
  assert.equal(await ff.run('const r = document.getElementById("save-problem").getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight'), true);
  await setFailing(false);
});
