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

const stored = () => ff.run('return JSON.parse(localStorage.getItem("agenisator.dossier"))');
const setInput = (sel, v, i = 0) => ff.run(`const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', {bubbles: true}));`);
const text = (sel) => ff.run(`return document.querySelector(${JSON.stringify(sel)}).textContent`);

async function seedAndPublish() {
  await ff.click('#add-resolution');
  await setInput('.res-title', 'Budget');
  await setInput('.res-text', 'ligne 1\nligne 2');
  await setInput('.pub-date', '2026-02-01');
  await ff.click('.pub-publish');
}

test('publish, republish unchanged, changed needs confirmation and cancel creates nothing', async () => {
  await seedAndPublish();
  assert.equal((await stored()).publications.editions.length, 1);
  await ff.click('.pub-publish');
  assert.equal((await stored()).publications.editions.length, 1);
  assert.match(await text('.pub-message'), /identique/);
  await setInput('.res-text', 'ligne 1\nligne 2 modifiée');
  await ff.click('.pub-publish');
  assert.equal(await ff.isVisible('.pub-confirm-box'), true);
  assert.equal((await stored()).publications.editions.length, 1);
  await ff.click('.pub-cancel');
  assert.equal((await stored()).publications.editions.length, 1);
  await ff.click('.pub-publish');
  await ff.click('.pub-confirm');
  const d = await stored();
  assert.equal(d.publications.editions.length, 2);
  assert.equal(d.publications.editions[0].items[0].text, 'ligne 1\nligne 2');
});

test('edited item shows modified comparison; frozen edition prints after edit and delete; export round trip', async () => {
  await seedAndPublish();
  await setInput('.res-text', 'ligne 1\nligne 2 modifiée');
  const cmp = await text('.pub-compare');
  assert.match(cmp, /modifié depuis la notification/);
  assert.match(cmp, /ligne 2 modifiée/);
  assert.equal(await ff.run('return document.querySelectorAll(".pub-compare .diff-added").length'), 1);
  // delete the working item
  await ff.click('.res-delete');
  await ff.click('.res-delete-confirm');
  assert.equal((await stored()).resolutions.items.length, 0);
  assert.match(await text('.pub-compare'), /supprimé depuis la notification/);
  const before = await stored();
  await ff.click('.pub-print');
  const pageText = await text('#agenda-preview');
  assert.match(pageText, /Édition 1 notifiée le 01\/02\/2026/);
  assert.match(pageText, /1\. Budget/);
  assert.match(pageText, /ligne 2(?! modifiée)/);
  // round trip through the validator via reload
  await ff.reload();
  assert.deepEqual((await stored()).publications, before.publications);
  assert.equal(await ff.run('return document.querySelectorAll(".pub-edition").length'), 1);
});
