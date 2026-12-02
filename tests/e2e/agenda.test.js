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

const raw = () => ff.run('return localStorage.getItem("agenisator.dossier")');

async function seed() {
  await ff.run(`
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); };
    set('building-name', 'Résidence Test'); set('meeting-date', '2026-03-10');
  `);
  await ff.click('#add-resolution');
  await ff.run(`const e = document.querySelectorAll('.res-title')[0]; e.value = 'Budget brouillon'; e.dispatchEvent(new Event('input', {bubbles: true}));
    const t = document.querySelectorAll('.res-text')[0]; t.value = '| a | b |\\n|---|---|\\n| 1 | 2 |'; t.dispatchEvent(new Event('input', {bubbles: true}));`);
}

test('opening the agenda preview shows drafts and tables and changes nothing', async () => {
  await seed();
  const before = await raw();
  await ff.click('#agenda-open');
  assert.equal(await ff.isVisible('#agenda-preview'), true);
  const text = await ff.run('return document.querySelector("#agenda-preview").textContent');
  assert.match(text, /Ordre du jour/);
  assert.match(text, /1\. Budget brouillon/);
  assert.match(text, /10\/03\/2026/);
  assert.equal(await ff.run('return document.querySelectorAll("#agenda-preview table td").length'), 2);
  assert.doesNotMatch(text, /pour|contre|résultat/i);
  assert.equal(await raw(), before);
  await ff.click('#agenda-close');
  assert.equal(await ff.isVisible('#agenda-preview'), false);
  assert.equal(await raw(), before);
});
