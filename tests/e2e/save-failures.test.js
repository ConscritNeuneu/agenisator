import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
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
