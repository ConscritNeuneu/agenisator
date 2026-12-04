import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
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
// Order of cards in the working list: resolution ids and section ids.
const order = () => ff.run('return [...document.querySelectorAll(".res-list > .resolution, .res-list > .res-section")].map((e) => e.dataset.id ?? e.dataset.section)');
const addResolutions = async (n) => {
  for (let i = 0; i < n; i++) {
    await ff.click('.res-insert-end .res-insert-resolution');
    await ff.run('const e = document.querySelectorAll(".res-title")[arguments[0]]; e.value = "Titre " + (arguments[0] + 1); e.dispatchEvent(new Event("input", {bubbles:true})); const c = document.querySelectorAll(".res-completion")[arguments[0]]; c.value = "ready"; c.dispatchEvent(new Event("change", {bubbles:true}));', [i]);
  }
};

test('a section card is inserted, edited, moved and deleted independently, and persists', async () => {
  await addResolutions(3);
  // Insert before the second resolution (insertion row before r2).
  await ff.run('document.querySelectorAll(".res-insert-row")[1].querySelector(".res-insert-section").click()');
  assert.deepEqual(await order(), ['r1', 's1', 'r2', 'r3']);
  assert.equal(await ff.run('return document.activeElement.className'), 'res-section-title');
  assert.equal(await ff.run('return document.querySelector(".res-section .res-vote, .res-section .ballot-open")'), null);
  await type('.res-section-title', 'organisation');
  assert.equal((await stored()).resolutions.sections[0].title, 'organisation');
  // Moving the section does not touch the resolution order.
  await ff.click('.res-section-down');
  assert.deepEqual(await order(), ['r1', 'r2', 's1', 'r3']);
  await ff.click('.res-section-down');
  await ff.click('.res-section-down');
  assert.deepEqual(await order(), ['r1', 'r2', 'r3', 's1']);
  assert.equal(await ff.run('return document.querySelector(".res-section-down").disabled'), true);
  await ff.click('.res-section-up');
  assert.deepEqual((await stored()).resolutions.items.map((r) => r.id), ['r1', 'r2', 'r3']);
  // A resolution crosses the heading when moved; the heading stays put.
  await ff.run('document.querySelector(".resolution[data-id=\\"r2\\"] .res-down").click()');
  assert.deepEqual((await stored()).resolutions.items.map((r) => r.id), ['r1', 'r3', 'r2']);
  const expected = ['r1', 's1', 'r3', 'r2'];
  assert.deepEqual(await order(), expected);
  await ff.reload();
  assert.deepEqual(await order(), expected);
  assert.equal(await ff.run('return document.querySelector(".res-section-title").value'), 'organisation');
  await ff.click('.res-section-delete');
  assert.deepEqual(await order(), ['r1', 'r3', 'r2']);
  assert.equal((await stored()).resolutions.sections, undefined);
});

test('order persists after reload, and a heading cannot cut a group', async () => {
  await addResolutions(3);
  await ff.run('document.querySelectorAll(".res-insert-row")[2].querySelector(".res-insert-section").click()');
  await ff.run('document.querySelector(".resolution[data-id=\\"r1\\"] .res-group-next").click()');
  assert.deepEqual(await order(), ['r1', 'r2', 's1', 'r3']);
  await ff.reload();
  assert.deepEqual(await order(), ['r1', 'r2', 's1', 'r3']);
  // Inside the group the insertion is refused with a message.
  await ff.run('document.querySelectorAll(".res-insert-row")[1].querySelector(".res-insert-section").click()');
  assert.match(await ff.text('.res-message'), /groupe/);
  assert.deepEqual(await order(), ['r1', 'r2', 's1', 'r3']);
});

test('agenda print shows headings with carry-over past a draft; the PV never shows them', async () => {
  await addResolutions(3);
  await ff.run('const c = document.querySelectorAll(".res-completion")[1]; c.value = "draft"; c.dispatchEvent(new Event("change", {bubbles:true}));');
  await ff.run('document.querySelectorAll(".res-insert-row")[1].querySelector(".res-insert-section").click()');
  await type('.res-section-title', 'organisation de la copropriété');
  await ff.run('document.querySelectorAll(".res-insert-row")[0].querySelector(".res-insert-section").click()');
  await type('.res-section[data-section="s2"] .res-section-title', 'Élection du bureau');
  await ff.click('#agenda-open');
  const heads = await ff.run('return [...document.querySelectorAll(".agenda-page .agenda-items .agenda-section, .agenda-page .agenda-items .agenda-item h2")].map((e) => e.className + ":" + e.textContent.slice(0, 40))');
  assert.equal(heads.length, 4);
  assert.match(heads[0], /^agenda-section:Élection du bureau/);
  assert.match(heads[1], /^:01 –\s+Titre 1/);
  assert.match(heads[2], /^agenda-section:organisation de la copropriété/); // carried over the draft
  assert.match(heads[3], /^:02 –\s+Titre 3/);
  // Each section heading sits in the keep box of the item heading that follows it.
  const kept = await ff.run('return [...document.querySelectorAll(".agenda-page .agenda-section")].map((e) => e.parentElement.className + ":" + e.nextElementSibling.tagName)');
  assert.deepEqual(kept, ['agenda-keep:H2', 'agenda-keep:H2']);
  const css = await ff.run('const e = document.querySelector(".agenda-section"); const s = getComputedStyle(e); return [s.fontWeight, s.fontVariantCaps, s.textTransform]');
  assert.equal(css[0], '700');
  // PDF text of the agenda.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-'));
  const pdf = path.join(dir, 'agenda.pdf');
  fs.writeFileSync(pdf, await ff.printPdf());
  const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
  assert.match(text, /ÉLECTION DU BUREAU/);
  assert.match(text, /ORGANISATION DE LA COPROPRIÉTÉ/);
  await ff.click('#agenda-close');
  await ff.click('#pv-open');
  const pv = await ff.run('return document.querySelector("#pv-preview .pv-page").textContent');
  assert.doesNotMatch(pv, /Élection du bureau|organisation de la copropriété/i);
  const pvPdf = path.join(dir, 'pv.pdf');
  fs.writeFileSync(pvPdf, await ff.printPdf());
  assert.doesNotMatch(execFileSync('pdftotext', ['-layout', pvPdf, '-'], { encoding: 'utf8' }), /BUREAU|ORGANISATION DE LA/i);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('standard models create the four sections, once', async () => {
  await ff.click('#generate-models');
  const titles = async () => ff.run('return [...document.querySelectorAll(".res-section-title")].map((e) => e.value)');
  assert.deepEqual(await titles(), ['ÉLECTION DU BUREAU', 'BILAN COMPTABLE ET FINANCIER DE LA COPROPRIÉTÉ', 'ORGANISATION DE LA COPROPRIÉTÉ', 'DIVERS']);
  await ff.click('#generate-models');
  assert.equal((await titles()).length, 4);
});
