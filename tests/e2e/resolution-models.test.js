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

const titles = () => ff.run('return [...document.querySelectorAll(".resolution .res-title")].map(e => e.value)');
const texts = () => ff.run('return [...document.querySelectorAll(".resolution .res-text")].map(e => e.value)');
const generate = (choice) => ff.run('document.getElementById("fonds-choice").value = arguments[0]; document.getElementById("generate-models").click();', [choice]);

test('generation needs the fonds choice, then creates models with visible placeholders', async () => {
  await generate('');
  assert.equal((await titles()).length, 0);
  assert.match(await ff.text('#models-message'), /fonds de travaux/);
  await generate('increase');
  const t = await titles();
  assert.equal(t.length, 14);
  assert.equal(t[0], 'Élection du président de séance');
  assert.ok((await texts())[0].includes('[NOM DU PRÉSIDENT]'));
  const stored = JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
  assert.equal(stored.resolutions.items.find((r) => r.templateId === 'fonds-travaux').rule, 'art25');
  assert.equal(stored.resolutions.items.filter((r) => r.groupId).length, 3);
});

test('regeneration restores only a deleted model', async () => {
  await generate('information');
  await ff.run('document.querySelectorAll(".res-delete")[2].click()');
  await ff.run('document.querySelector(".res-delete-confirm").click()');
  assert.equal((await titles()).length, 13);
  await ff.run('document.querySelector(".resolution .res-title").value="Modifié"; document.querySelector(".resolution .res-title").dispatchEvent(new Event("input",{bubbles:true}))');
  await generate('');
  const t = await titles();
  assert.equal(t.length, 14);
  assert.equal(t[0], 'Modifié');
  assert.equal(t[2], 'Élection du deuxième scrutateur');
});
