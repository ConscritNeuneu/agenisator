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

const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const titles = () => ff.run('return [...document.querySelectorAll(".resolution .res-title")].map(e => e.value)');
const setTitle = (n, v) => ff.run(
  `const e = document.querySelectorAll(".resolution .res-title")[arguments[0]]; e.value = arguments[1]; e.dispatchEvent(new Event("input", {bubbles: true}));`, [n, v]);
const setText = (n, v) => ff.run(
  `const e = document.querySelectorAll(".resolution .res-text")[arguments[0]]; e.value = arguments[1]; e.dispatchEvent(new Event("input", {bubbles: true}));`, [n, v]);
const clickNth = (cls, n) => ff.run(`document.querySelectorAll(arguments[0])[arguments[1]].click()`, [cls, n]);

async function addTwo() {
  await ff.click('.res-insert-end .res-insert-resolution');
  await setTitle(0, 'A');
  await ff.click('.res-insert-end .res-insert-resolution');
  await setTitle(1, 'B');
}

test('add, insert before, move and persist with stable ids', async () => {
  await addTwo();
  await clickNth('.res-insert-resolution', 1);
  await setTitle(1, 'Milieu');
  assert.deepEqual(await titles(), ['A', 'Milieu', 'B']);
  const idsBefore = (await stored()).resolutions.items.map((r) => r.id);
  await clickNth('.res-down', 0);
  assert.deepEqual(await titles(), ['Milieu', 'A', 'B']);
  await ff.reload();
  assert.deepEqual(await titles(), ['Milieu', 'A', 'B']);
  const idsAfter = (await stored()).resolutions.items.map((r) => r.id);
  assert.deepEqual([...idsAfter].sort(), [...idsBefore].sort());
});

test('delete can be cancelled and then confirmed', async () => {
  await addTwo();
  await clickNth('.res-delete', 0);
  await ff.click('.res-delete-cancel');
  assert.deepEqual(await titles(), ['A', 'B']);
  assert.equal((await stored()).resolutions.items.length, 2);
  await clickNth('.res-delete', 0);
  await ff.click('.res-delete-confirm');
  assert.deepEqual(await titles(), ['B']);
  assert.equal((await stored()).resolutions.items.length, 1);
});

test('pipe tables render as tables; malformed tables and HTML stay text', async () => {
  await ff.click('.res-insert-end .res-insert-resolution');
  await setText(0, '| a | b |\n|---|---|\n| 1 | 2 |');
  assert.equal(await ff.run('return document.querySelectorAll(".res-display table td").length'), 2);
  await setText(0, '| a | b |\n| 1 | 2 |\n<b>gras</b><img src=x onerror="window.__x=1">');
  assert.equal(await ff.run('return document.querySelectorAll(".res-display table").length'), 0);
  assert.equal(await ff.run('return document.querySelectorAll(".res-display b, .res-display img").length'), 0);
  assert.match(await ff.run('return document.querySelector(".res-display").textContent'), /<b>gras<\/b>/);
  assert.equal(await ff.run('return window.__x === undefined'), true);
});

test('textarea wraps visually', async () => {
  await ff.click('.res-insert-end .res-insert-resolution');
  assert.equal(await ff.run('return getComputedStyle(document.querySelector(".res-text")).whiteSpace'), 'pre-wrap');
});

test('rule, key and recurrent flag are editable and saved; new items are not recurrent', async () => {
  await ff.click('.res-insert-end .res-insert-resolution');
  assert.equal((await stored()).resolutions.items[0].recurrent, false);
  await ff.run(`const s = document.querySelector(".res-rule"); s.value = "art26"; s.dispatchEvent(new Event("change", {bubbles: true}));`);
  await ff.run(`document.querySelector(".res-recurrent").click()`);
  const r = (await stored()).resolutions.items[0];
  assert.equal(r.rule, 'art26');
  assert.equal(r.recurrent, true);
  assert.equal(r.keyId, null);
});

test('resolutions survive restore from a JSON file; invalid ones are refused', async () => {
  await addTwo();
  const dossier = await ff.run('return localStorage.getItem("agenisator.dossier")');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-res-'));
  const good = path.join(dir, 'good.json');
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(good, dossier);
  const broken = JSON.parse(dossier);
  broken.resolutions.items[0].rule = 'bogus';
  fs.writeFileSync(bad, JSON.stringify(broken));
  await ff.run('localStorage.clear()');
  await ff.reload();
  assert.deepEqual(await titles(), []);
  await ff.sendKeys('#import-file', bad);
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  assert.equal(await ff.isVisible('#import-preview'), false);
  await ff.sendKeys('#import-file', good);
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  await ff.click('#import-confirm');
  assert.deepEqual(await titles(), ['A', 'B']);
  fs.rmSync(dir, { recursive: true, force: true });
});

const numbers = () => ff.run('return [...document.querySelectorAll(".resolution .res-number")].map(e => e.textContent)');

test('group, refuse moving out of the group, ungroup, and keep groups after reload', async () => {
  await addTwo();
  await ff.click('.res-insert-end .res-insert-resolution');
  await setTitle(2, 'C');
  await clickNth('.res-group-next', 0);
  assert.deepEqual(await numbers(), [
    'Résolution 1-A (numéro provisoire)', 'Résolution 1-B (numéro provisoire)', 'Résolution 2 (numéro provisoire)']);
  await clickNth('.res-down', 1); // leaves the group: refused with explanation
  assert.match(await ff.text('.res-message'), /groupe/);
  assert.deepEqual(await titles(), ['A', 'B', 'C']);
  await ff.reload();
  assert.equal((await numbers())[1], 'Résolution 1-B (numéro provisoire)');
  assert.equal((await stored()).resolutions.items[0].groupId, (await stored()).resolutions.items[1].groupId);
  await clickNth('.res-ungroup', 0);
  assert.deepEqual(await numbers(), [
    'Résolution 1 (numéro provisoire)', 'Résolution 2 (numéro provisoire)', 'Résolution 3 (numéro provisoire)']);
});
