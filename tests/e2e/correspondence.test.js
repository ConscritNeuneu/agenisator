import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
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

const stored = () => ff.run('return JSON.parse(localStorage.getItem("agenisator.dossier"))');
const setInput = (sel, v) => ff.run(`const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true}));`);
const waitFor = async (fn, what) => {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await ff.run('return new Promise(r => setTimeout(r, 50))'); }
  throw new Error(`Timed out waiting for ${what}`);
};
const text = (sel) => ff.run(`return document.querySelector(${JSON.stringify(sel)}).textContent`);

async function seed() {
  const csv = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agn-')), 'registre.csv');
  fs.writeFileSync(csv, 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nDupont;1;100\nMartin;2;200\n');
  await ff.sendKeys('#register-file', csv);
  await waitFor(() => ff.isVisible('#register-preview'), 'register preview');
  await ff.click('#register-confirm');
  await setInput('#meeting-date', '2026-09-08');
  await ff.click('.res-insert-end .res-insert-resolution');
  await setInput('.res-title', 'Budget');
  await ff.run("const c = document.querySelector('.res-completion'); c.value = 'ready'; c.dispatchEvent(new Event('change', {bubbles: true}));");
  await setInput('.pub-date', '2026-08-01');
  await ff.click('.pub-publish');
}

test('records forms, flags a late one, keeps them after reload and clears them on register replacement', async () => {
  await seed();
  assert.equal(await ff.isVisible('.corr-body'), true);
  await setInput('.corr-received', '2026-09-04');
  await ff.click('.corr-add');
  await setInput('.corr-received', '2026-09-05');
  await setInput('.corr-choice-input', 'ambiguous');
  await ff.click('.corr-add');
  const forms = (await stored()).correspondence.forms;
  assert.equal(forms.length, 2);
  assert.equal(forms[1].choice, 'ambiguous');
  assert.equal(forms[0].editionId, 'e1');
  assert.match(await ff.run('return document.querySelectorAll(".corr-form")[0].textContent'), /Dans les délais/);
  assert.match(await ff.run('return document.querySelectorAll(".corr-form")[1].textContent'), /Tardif/);
  await ff.reload();
  assert.equal(await ff.run('return document.querySelectorAll(".corr-form").length'), 2);
  // delete needs a second click
  await ff.click('.corr-delete');
  assert.equal((await stored()).correspondence.forms.length, 2);
  await ff.click('.corr-delete');
  assert.equal((await stored()).correspondence.forms.length, 1);
  // register replacement preview mentions them, cancel keeps them, confirm clears them
  const csv2 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agn-')), 'registre.csv');
  fs.writeFileSync(csv2, 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nDurand;1;50\n');
  await ff.sendKeys('#register-file', csv2);
  await waitFor(async () => /1 formulaire\(s\) de correspondance/.test(await text('#register-preview')), 'replacement preview');
  assert.match(await text('#register-preview'), /1 formulaire\(s\) de correspondance/);
  await ff.click('#register-cancel');
  assert.equal((await stored()).correspondence.forms.length, 1);
  await ff.sendKeys('#register-file', csv2);
  await waitFor(() => ff.isVisible('#register-preview'), 'register preview');
  await ff.click('#register-confirm');
  assert.equal((await stored()).correspondence.forms.length, 0);
  assert.equal((await stored()).publications.editions.length, 1);
});
