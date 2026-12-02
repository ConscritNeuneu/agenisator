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
const generate = () => ff.run('document.getElementById("generate-models").click();');
const fonds = '.resolution[data-id="r9"]';
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const choose = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("change", {bubbles:true}));', [sel, v]);
const fondsItem = async () => (await stored()).resolutions.items.find((r) => r.templateId === 'fonds-travaux');

test('generation works without a fonds choice and shows the nudge on the card', async () => {
  await generate();
  const t = await titles();
  assert.equal(t.length, 14);
  assert.equal(t[0], 'Élection du président de séance');
  assert.ok((await texts())[0].includes('[NOM DU PRÉSIDENT]'));
  const item = await fondsItem();
  assert.equal(item.id, 'r9');
  assert.equal(item.fondsChoice, undefined);
  assert.equal(await ff.run('return document.querySelector(arguments[0] + " .res-fonds-choice").value', [fonds]), '');
  assert.equal(await ff.run('return !!document.querySelector(arguments[0] + " .res-fonds-nudge")', [fonds]), true);
  assert.equal((await stored()).resolutions.items.filter((r) => r.groupId).length, 3);
});

test('fonds selector switches rule and untouched text; the choice survives a reload', async () => {
  await generate();
  await choose(`${fonds} .res-fonds-choice`, 'increase');
  let item = await fondsItem();
  assert.equal(item.rule, 'art25');
  assert.equal(item.fondsChoice, 'increase');
  assert.ok(!item.text.includes('[PRÉCISER'));
  assert.equal(await ff.run('return !!document.querySelector(arguments[0] + " .res-fonds-nudge")', [fonds]), false);
  await ff.goto(URL_APP);
  assert.equal(await ff.run('return document.querySelector(arguments[0] + " .res-fonds-choice").value', [fonds]), 'increase');
});

test('edited fonds text is kept on cancel and replaced only after confirmation', async () => {
  await generate();
  await ff.run('const e = document.querySelector(arguments[0] + " .res-text"); e.value = "Mon texte"; e.dispatchEvent(new Event("input",{bubbles:true}))', [fonds]);
  await choose(`${fonds} .res-fonds-choice`, 'increase');
  assert.equal(await ff.run('return !!document.querySelector(arguments[0] + " .res-fonds-prompt")', [fonds]), true);
  await ff.run('document.querySelector(arguments[0] + " .res-fonds-cancel").click()', [fonds]);
  let item = await fondsItem();
  assert.equal(item.text, 'Mon texte');
  assert.equal(item.rule, 'information');
  assert.equal(await ff.run('return document.querySelector(arguments[0] + " .res-fonds-choice").value', [fonds]), '');
  await choose(`${fonds} .res-fonds-choice`, 'increase');
  await ff.run('document.querySelector(arguments[0] + " .res-fonds-replace").click()', [fonds]);
  item = await fondsItem();
  assert.notEqual(item.text, 'Mon texte');
  assert.equal(item.rule, 'art25');
});

test('pending fonds choice warns in the agenda preview and the minutes preview, never blocks', async () => {
  await generate();
  await choose(`${fonds} .res-completion`, 'ready');
  const count = (sel) => ff.run('return document.querySelectorAll(arguments[0] + " li").length', [sel]);
  await ff.click('#agenda-open');
  assert.equal(await ff.isVisible('.agenda-warnings'), true);
  assert.equal(await count('.agenda-warnings'), 1);
  await ff.click('#agenda-close');
  await ff.click('#pv-open');
  assert.equal(await ff.run('return document.getElementById("pv-warnings").querySelectorAll("li").length > 0'), true);
  assert.equal(await ff.run('return /fonds de travaux/.test(document.getElementById("pv-warnings").textContent)'), true);
  await ff.run('document.getElementById("pv-close")?.click()');
  await choose(`${fonds} .res-fonds-choice`, 'information');
  await ff.click('#agenda-open');
  assert.equal(await ff.isVisible('.agenda-warnings'), false);
});

test('regeneration restores only a deleted model', async () => {
  await generate();
  await ff.run('document.querySelectorAll(".res-delete")[2].click()');
  await ff.run('document.querySelector(".res-delete-confirm").click()');
  assert.equal((await titles()).length, 13);
  await ff.run('document.querySelector(".resolution .res-title").value="Modifié"; document.querySelector(".resolution .res-title").dispatchEvent(new Event("input",{bubbles:true}))');
  await generate();
  const t = await titles();
  assert.equal(t.length, 14);
  assert.equal(t[0], 'Modifié');
  assert.equal(t[2], 'Élection du deuxième scrutateur');
});

test('the fonds type can be chosen on a blank resolution; ordinary hides the menu without editing it', async () => {
  await ff.click('.res-insert-end .res-insert-resolution');
  const card = '.resolution[data-id="r1"]';
  assert.equal(await ff.run('return !!document.querySelector(arguments[0] + " .res-fonds-choice")', [card]), false);
  await choose(`${card} .res-kind`, 'fonds-travaux');
  assert.equal(await ff.run('return document.querySelector(arguments[0] + " .res-settings").children[1].querySelector(".res-fonds-choice") !== null', [card]), true);
  assert.equal(await ff.run('return !!document.querySelector(arguments[0] + " .res-fonds-nudge")', [card]), true);
  await choose(`${card} .res-fonds-choice`, 'increase');
  await ff.run('document.querySelector(arguments[0] + " .res-fonds-keep").click()', [card]);
  const before = (await stored()).resolutions.items[0];
  assert.equal(before.fondsChoice, 'increase');
  await choose(`${card} .res-kind`, '');
  assert.equal(await ff.run('return !!document.querySelector(arguments[0] + " .res-fonds-choice")', [card]), false);
  const after = (await stored()).resolutions.items[0];
  assert.equal(after.text, before.text);
  assert.equal(after.rule, before.rule);
  assert.equal(after.fondsChoice, 'increase');
});
