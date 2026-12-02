import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

async function fillSample() {
  await ff.type('#building-name', 'Résidence Test');
  await ff.type('#meeting-place', 'Salle commune');
  await ff.type('#meeting-accounting-year', '2025');
  await ff.type('#meeting-budget-year', '2026');
}

function writeFile(name, content) {
  const p = path.join(tmp, name);
  fs.writeFileSync(p, content);
  return p;
}

const stored = () => ff.run('return localStorage.getItem("agenisator.dossier")');

test('loads from file:// with French UI and no script error', async () => {
  assert.equal(await ff.run('return document.documentElement.lang'), 'fr-FR');
  assert.match(await ff.text('h1'), /Agenisator/);
  assert.equal(await ff.isVisible('#dossier-form'), true);
});

test('entered details persist across reload, building apart from meeting', async () => {
  await fillSample();
  await ff.reload();
  assert.equal(await ff.value('#building-name'), 'Résidence Test');
  assert.equal(await ff.value('#meeting-accounting-year'), '2025');
  assert.equal(await ff.value('#meeting-budget-year'), '2026');
  const d = JSON.parse(await stored());
  assert.equal(d.schemaVersion, 1);
  assert.equal(d.building.name, 'Résidence Test');
  assert.equal(d.meeting.place, 'Salle commune');
  assert.equal(d.meeting.accountingYear, 2025);
});

test('export produces the whole dossier as JSON', async () => {
  await fillSample();
  await ff.run(`window.__blob = null; const o = URL.createObjectURL;
    URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };`);
  await ff.click('#export-button');
  const text = await ff.run('return window.__blob.text()');
  assert.equal(text.length > 0, true);
  assert.deepEqual(JSON.parse(text), JSON.parse(await stored()));
});

test('import previews, then replaces only on confirmation', async () => {
  await ff.type('#building-name', 'Ancien');
  const incoming = JSON.parse(await stored());
  incoming.building.name = 'Nouveau';
  incoming.meeting.date = '2026-03-08';
  const file = writeFile('ok.json', JSON.stringify(incoming));
  await ff.sendKeys('#import-file', file);
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  assert.equal(await ff.isVisible('#import-preview'), true);
  assert.match(await ff.text('#import-preview-text'), /Nouveau/);
  assert.equal(await ff.value('#building-name'), 'Ancien');
  assert.equal(JSON.parse(await stored()).building.name, 'Ancien');
  await ff.click('#import-confirm');
  assert.equal(await ff.value('#building-name'), 'Nouveau');
  assert.equal(JSON.parse(await stored()).building.name, 'Nouveau');
  await ff.reload();
  assert.equal(await ff.value('#meeting-date'), '2026-03-08');
});

test('cancelling the import keeps the current dossier', async () => {
  await ff.type('#building-name', 'Ancien');
  const before = await stored();
  const incoming = JSON.parse(before);
  incoming.building.name = 'Nouveau';
  await ff.sendKeys('#import-file', writeFile('cancel.json', JSON.stringify(incoming)));
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  await ff.click('#import-cancel');
  assert.equal(await ff.isVisible('#import-preview'), false);
  assert.equal(await stored(), before);
  assert.equal(await ff.value('#building-name'), 'Ancien');
});

for (const [label, content, pattern] of [
  ['malformed JSON', '{pas du json', /JSON/],
  ['unsupported version', JSON.stringify({ schemaVersion: 99 }), /version/i],
  ['invalid date', null, /date/i],
]) {
  test(`${label} is rejected with a French message and the dossier is intact`, async () => {
    await ff.type('#building-name', 'Ancien');
    const before = await stored();
    let body = content;
    if (body === null) {
      const d = JSON.parse(before);
      d.meeting.date = '2026-02-30';
      body = JSON.stringify(d);
    }
    await ff.sendKeys('#import-file', writeFile('bad.json', body));
    await ff.run('return new Promise(r => setTimeout(r, 300))');
    assert.equal(await ff.isVisible('#import-preview'), false);
    assert.equal(await ff.isVisible('#notice'), true);
    assert.match(await ff.text('#notice'), pattern);
    assert.match(await ff.text('#notice'), /inchangé/);
    assert.equal(await stored(), before);
  });
}
