// Liasse panel, preview and print plumbing (ticket 79). Synthetic data only.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { createEmptyDossier } from '../../src/dossier.js';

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

const res = (id, title) => ({ id, title, text: 'Texte', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null });

function seed({ defaultAddress = '1 rue Test\n75000 Ville' } = {}) {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', defaultAddress };
  d.meeting = { ...d.meeting, date: '2026-04-13', place: 'Salle', accountingYear: 2025 };
  d.register = { keys: ['Tantièmes Généraux'], holders: [
    { id: 'h1', name: 'Alpha', lots: ['1'], address: '5 rue A', comment: '', weights: { 'Tantièmes Généraux': 100 } },
    { id: 'h2', name: 'Beta', lots: ['2'], address: '', comment: '', weights: { 'Tantièmes Généraux': 200 } },
  ] };
  d.resolutions = { nextId: 2, items: [res('r1', 'Budget')] };
  return d;
}

async function load(d) {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.view('preparation');
}

const docs = () => ff.run('return [...document.querySelectorAll("#liasse-preview .liasse-doc")].map((e) => e.dataset.doc + ":" + (e.closest(".liasse-holder").dataset.holder))');
const text = (sel) => ff.run('return document.querySelector(arguments[0]).textContent', [sel]);
const shown = (sel) => ff.run('const e = document.querySelector(arguments[0]); return !!e && !e.hidden && e.offsetParent !== null', [sel]);
const ORDER = ['convocation', 'agenda', 'pouvoir', 'intentions', 'mailin'];

async function pdfPages() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'liasse-')), 'p.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  return execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' }).split('\f').slice(0, -1);
}

test('single and all-holders preview, documents in order, one page break each, no running footer', async () => {
  await load(seed());
  assert.equal(await shown('#liasse-preview'), false);
  await ff.run('document.querySelector(".liasse-holder-select").value = "h2"');
  await ff.click('.liasse-print-one');
  assert.equal(await shown('#liasse-preview'), true);
  assert.deepEqual(await docs(), ORDER.map((d) => `${d}:h2`));
  assert.match(await text('#liasse-preview .liasse-doc-convocation'), /Beta/);
  assert.equal(await ff.run('return document.querySelectorAll("#liasse-preview .print-footer").length'), 0);
  await ff.click('#liasse-preview .liasse-close');
  assert.equal(await shown('#liasse-preview'), false);
  await ff.click('.liasse-print-all');
  assert.deepEqual(await docs(), [...ORDER.map((d) => `${d}:h1`), ...ORDER.map((d) => `${d}:h2`)]);
  assert.match(await text('#liasse-preview .liasse-help'), /en-têtes et pieds de page/);
  // Printed in order, no browser page numbers, no fixed running footer.
  const pages = await pdfPages();
  // Per co-owner: convocation 2 pages (ticket 80), agenda 1, pouvoir 1, intentions 1, mail-in form 3
  // (front, table, legal recap; ticket 81): 8 pages, so 16 for two co-owners.
  assert.equal(pages.length, 16);
  assert.match(pages[0], /convocation/i); assert.match(pages[0], /Alpha/);
  assert.match(pages[2], /ORDRE DU JOUR/);
  assert.match(pages[5], /CORRESPONDANCE/); assert.match(pages[7], /DISPOSITIONS LÉGALES/);
  assert.match(pages[8], /Beta/); assert.match(pages[15], /DISPOSITIONS LÉGALES/);
  assert.doesNotMatch(pages[2], /Assemblée générale 2025/);
});

test('draft mark and notice before notification, none after', async () => {
  await load(seed());
  assert.equal(await shown('#liasse-section .liasse-draft-notice'), true);
  assert.equal(await text('#liasse-section .liasse-draft-notice'), 'Ordre du jour non notifié : la liasse est un aperçu de travail.');
  await ff.click('.liasse-print-all');
  assert.equal(await ff.isVisible('#liasse-preview .liasse-draft-mark'), true);
  const draftPages = await pdfPages();
  assert.equal(draftPages.length, 16);
  assert.ok(draftPages.every((p) => /PROJET/.test(p)), 'PROJET on every page');
  await ff.click('#liasse-preview .liasse-close');
  await ff.run('const e = document.querySelector(".pub-date"); e.value = "2026-03-01"; e.dispatchEvent(new Event("input", {bubbles:true}));');
  await ff.click('.pub-publish');
  assert.equal(await shown('#liasse-section .liasse-draft-notice'), false);
  await ff.click('.liasse-print-one');
  assert.equal(await ff.isVisible('#liasse-preview .liasse-draft-mark'), false);
  assert.equal(await shown('#liasse-preview .liasse-draft-notice'), false);
  assert.ok((await pdfPages()).every((p) => !/PROJET/.test(p)));
});

test('co-owners without an address are listed only while the default address is empty; printing still works', async () => {
  await load(seed({ defaultAddress: '' }));
  assert.match(await text('#liasse-section .liasse-address-warning'), /Beta/);
  assert.doesNotMatch(await text('#liasse-section .liasse-address-warning'), /Alpha/);
  await ff.click('.liasse-print-all');
  assert.match(await text('#liasse-preview .liasse-address-warning'), /Beta/);
  assert.equal((await docs()).length, 10);
  await ff.click('#liasse-preview .liasse-close');
  await ff.view('immeuble');
  await ff.run('const e = document.querySelector("#building-default-address"); e.value = "1 rue Test"; e.dispatchEvent(new Event("input", {bubbles:true}));');
  await ff.view('preparation');
  assert.equal(await shown('#liasse-section .liasse-address-warning'), false);
});

test('republish confirmation and banner warn that printed liasses will no longer match', async () => {
  await load(seed());
  await ff.run('const e = document.querySelector(".pub-date"); e.value = "2026-03-01"; e.dispatchEvent(new Event("input", {bubbles:true}));');
  await ff.click('.pub-publish');
  assert.match(await text('#phase-banner'), /Les liasses déjà imprimées ne correspondront plus\./);
  await ff.run('const e = document.querySelector(".res-title"); e.value = "Autre"; e.dispatchEvent(new Event("input", {bubbles:true}));');
  await ff.click('.pub-publish');
  assert.match(await text('#pub-dialog'), /Les liasses déjà imprimées ne correspondront plus\./);
});

test('document selection: subset, Tout sélectionner, empty selection, both buttons', async () => {
  await load(seed());
  const box = (id) => `.liasse-picks input[data-doc="${id}"]`;
  const state = () => ff.run('const a = document.querySelector(".liasse-pick-all"); return [a.checked, a.indeterminate, document.querySelector(".liasse-print-one").disabled, document.querySelector(".liasse-print-all").disabled, !document.querySelector(".liasse-pick-hint").hidden]');
  assert.deepEqual(await state(), [true, false, false, false, false]);
  await ff.click('.liasse-print-all');
  assert.equal((await docs()).length, 10);
  // Untick everything but the pouvoir: the open preview follows.
  for (const id of ORDER.filter((d) => d !== 'pouvoir')) await ff.click(box(id));
  assert.deepEqual(await docs(), ['pouvoir:h1', 'pouvoir:h2']);
  assert.deepEqual(await state(), [false, true, false, false, false]);
  await ff.run('document.querySelector(".liasse-holder-select").value = "h2"');
  await ff.click('.liasse-print-one');
  assert.deepEqual(await docs(), ['pouvoir:h2']);
  // « Tout sélectionner » restores everything.
  await ff.click('.liasse-pick-all');
  assert.deepEqual(await docs(), ORDER.map((d) => d + ':h2'));
  assert.deepEqual(await state(), [true, false, false, false, false]);
  // Untick all: buttons disabled with a hint.
  await ff.click('.liasse-pick-all');
  assert.deepEqual(await state(), [false, false, true, true, true]);
  // The selection is not stored.
  assert.equal(await ff.run('return localStorage.getItem("agenisator.dossier").includes("liasse-pick")'), false);
});
