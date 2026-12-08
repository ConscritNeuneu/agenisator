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

const setReady = (i) => ff.run(`const e = document.querySelectorAll('.res-completion')[${i}]; e.value = 'ready'; e.dispatchEvent(new Event('change', {bubbles: true}));`);

async function seedAndPublish() {
  await ff.click('.res-insert-end .res-insert-resolution');
  await setInput('.res-title', 'Budget');
  await setInput('.res-text', 'ligne 1\nligne 2');
  await setReady(0);
  await setInput('.pub-date', '2026-02-01');
  await ff.click('.pub-publish');
}

test('publish, republish unchanged, changed needs confirmation in a modal and cancel keeps the old snapshot', async () => {
  await seedAndPublish();
  const text0 = (await stored()).publications.notified.items[0].text;
  assert.equal(text0, 'ligne 1\nligne 2');
  await ff.click('.pub-publish');
  assert.match(await text('.pub-message'), /identique/);
  assert.equal(await ff.run('return document.getElementById("pub-dialog").open'), false);
  await setInput('.res-text', 'ligne 1\nligne 2 modifiée');
  await setInput('.pub-date', '2026-02-10');
  await ff.click('.pub-publish');
  assert.equal(await ff.run('return document.getElementById("pub-dialog").open'), true);
  assert.match(await text('#pub-dialog .app-dialog-title'), /Remplacer l'ordre du jour notifié le 01\/02\/2026 \?/);
  assert.equal(await ff.run('return document.querySelectorAll("#pub-dialog .pub-warning").length'), 0);
  assert.equal((await stored()).publications.notified.items[0].text, text0);
  await ff.click('#pub-dialog .pub-cancel');
  assert.equal((await stored()).publications.notified.items[0].text, text0);
  assert.equal((await stored()).publications.notified.notifiedAt, '2026-02-01');
  await ff.click('.pub-publish');
  await ff.click('#pub-dialog .pub-confirm');
  const d = await stored();
  assert.equal(d.publications.notified.notifiedAt, '2026-02-10');
  assert.equal(d.publications.notified.items[0].text, 'ligne 1\nligne 2 modifiée');
  assert.deepEqual(Object.keys(d.publications), ['notified']);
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
  assert.match(await text('.pub-compare'), /retiré de l'ordre du jour depuis la notification/);
  const before = await stored();
  await ff.click('.pub-print');
  const pageText = await text('#agenda-preview');
  assert.equal(await ff.run('return document.querySelectorAll("#agenda-preview .agenda-edition, #agenda-preview .agenda-building").length'), 0);
  assert.doesNotMatch(pageText, /notifiée le/);
  assert.match(pageText, /01 –\s+Budget/);
  assert.match(pageText, /ligne 2(?! modifiée)/);
  // round trip through the validator via reload
  await ff.reload();
  assert.deepEqual((await stored()).publications, before.publications);
  assert.equal(await ff.run('return document.querySelectorAll(".pub-print:not([hidden])").length'), 1);
});

test('agenda shows neither the building line nor the notification line; data stays in the dossier', async () => {
  await seedAndPublish();
  await ff.click('.pub-print');
  assert.equal(await ff.run('return document.querySelectorAll("#agenda-preview .agenda-edition, #agenda-preview .agenda-building").length'), 0);
  assert.doesNotMatch(await text('#agenda-preview'), /notifiée le|Édition/);
  const d = await stored();
  assert.equal(d.publications.notified !== null, true);
  assert.ok(d.building && 'name' in d.building);
  assert.equal(d.publications.notified.header.buildingName !== undefined, true);
  // live agenda too
  await ff.click('#agenda-close');
  await ff.click('#agenda-open');
  assert.equal(await ff.run('return document.querySelectorAll("#agenda-preview .agenda-building").length'), 0);
});

test('publishing with a draft shows a non-blocking nudge; cancel creates nothing; agenda note is on screen only', async () => {
  await seedAndPublish();
  await ff.click('.res-insert-end .res-insert-resolution');
  await setInput('.res-title', 'Brouillon en cours', 1);
  await setInput('.pub-date', '2026-02-02');
  // unchanged content (the draft is not on the agenda): the nudge still appears
  await ff.click('.pub-publish');
  assert.equal(await ff.isVisible('.pub-drafts-note'), true);
  assert.match(await text('.pub-drafts-note'), /Brouillon en cours/);
  // a real change needs confirmation, the nudge stays, cancel creates nothing
  await setInput('.res-text', 'autre texte', 0);
  await ff.click('.pub-publish');
  assert.equal(await ff.run('return document.getElementById("pub-dialog").open'), true);
  assert.equal(await ff.isVisible('.pub-drafts-note'), true);
  await ff.click('#pub-dialog .pub-cancel');
  assert.equal((await stored()).publications.notified !== null, true);
  await ff.click('#agenda-open');
  const page = await text('.agenda-page');
  assert.doesNotMatch(page, /Brouillon en cours/);
  assert.match(await text('.agenda-drafts-note'), /Brouillon en cours/);
  assert.equal(await ff.run('return !!document.querySelector(".agenda-actions .agenda-drafts-note")'), true);
});
