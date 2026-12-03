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

const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const type = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("input", {bubbles:true}))', [sel, v]);

test('a group shows its frame and an editable name that persists after reload', async () => {
  await ff.click('.res-insert-end .res-insert-resolution');
  await ff.click('.res-insert-end .res-insert-resolution');
  assert.equal(await ff.run('return document.querySelectorAll(".res-group-head").length'), 0);
  await ff.run('document.querySelector(".res-group-next").click()');
  assert.equal(await ff.run('return document.querySelectorAll(".res-group-head").length'), 1);
  assert.equal(await ff.run('return document.querySelectorAll(".resolution.res-in-group").length'), 2);
  assert.match(await ff.text('.res-group-head .res-group-number'), /Groupe 1/);
  assert.equal(await ff.run('return document.querySelector(".res-group-nudge").hidden'), false);
  assert.match(await ff.run('return document.querySelector(".res-group-title").placeholder'), /Nom du groupe/);
  await type('.res-group-title', 'Comptes 2025');
  assert.equal(await ff.run('return document.querySelector(".res-group-nudge").hidden'), true);
  assert.deepEqual((await stored()).resolutions.groupTitles, { g1: 'Comptes 2025' });
  await ff.reload();
  assert.equal(await ff.run('return document.querySelector(".res-group-title").value'), 'Comptes 2025');
  await ff.run('document.querySelector(".res-ungroup").click()');
  assert.equal(await ff.run('return document.querySelectorAll(".res-group-head").length'), 0);
  assert.equal((await stored()).resolutions.groupTitles, undefined);
});
