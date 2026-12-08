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
  await ff.click('.corr-add');
  await setInput('#corr-dialog .cm-channel', 'post');
  await setInput('#corr-dialog .cm-received', '2026-09-04');
  await setInput('#corr-dialog .cm-choice', 'pour');
  await ff.click('#corr-dialog .cm-save');
  await ff.click('.corr-add');
  await setInput('#corr-dialog .cm-channel', 'post');
  await setInput('#corr-dialog .cm-round', '2');
  await setInput('#corr-dialog .cm-received', '2026-09-05');
  await setInput('#corr-dialog .cm-choice', 'ambiguous');
  await ff.click('#corr-dialog .cm-save');
  const forms = (await stored()).correspondence.forms;
  assert.equal(forms.length, 2);
  assert.equal(forms[1].choice, 'ambiguous');
  assert.equal('editionId' in forms[0], false);
  assert.match(await ff.run('return document.querySelectorAll(".corr-form")[0].textContent'), /Dans les délais/);
  assert.match(await ff.run('return document.querySelectorAll(".corr-form")[1].textContent'), /Tardif/);
  await ff.reload();
  assert.equal(await ff.run('return document.querySelectorAll(".corr-form").length'), 2);
  // delete goes through a confirmation naming the count; cancel changes nothing
  await ff.click('.corr-delete');
  assert.match(await text('#corr-delete-dialog'), /1 formulaire\(s\) de Dupont pour le tour 1/);
  await ff.click('#corr-delete-dialog .corr-delete-cancel');
  assert.equal((await stored()).correspondence.forms.length, 2);
  await ff.click('.corr-delete');
  await ff.click('#corr-delete-dialog .corr-delete-ok');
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
  assert.equal((await stored()).publications.notified, null); // ticket 71: import after notification resets to preparation
});

const open = () => ff.click('.corr-add');
const dlg = (sel) => `#corr-dialog ${sel}`;
const dialogOpen = () => ff.run('return document.getElementById("corr-dialog").open');
const row = (id) => dlg(`[data-resolution="${id}"] .cm-choice`);

async function seedTwo() {
  // Two answerable items, one information point.
  const csv = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agn-')), 'registre.csv');
  fs.writeFileSync(csv, 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nDupont;1;100\nMartin;2;200\n');
  await ff.sendKeys('#register-file', csv);
  await waitFor(() => ff.isVisible('#register-preview'), 'register preview');
  await ff.click('#register-confirm');
  await setInput('#meeting-date', '2026-09-08');
  for (const title of ['Budget', 'Travaux', 'Point divers']) {
    await ff.click('.res-insert-end .res-insert-resolution');
    await ff.run(`const t = [...document.querySelectorAll('.res-title')].find((e) => !e.value); t.value = ${JSON.stringify(title)}; t.dispatchEvent(new Event('input', {bubbles: true}));`);
  }
  await ff.run("for (const c of document.querySelectorAll('.res-completion')) { c.value = 'ready'; c.dispatchEvent(new Event('change', {bubbles: true})); }");
  await ff.run("const r = document.querySelectorAll('.res-rule')[2]; if (r) { r.value = 'information'; r.dispatchEvent(new Event('change', {bubbles: true})); }");
  await setInput('.pub-date', '2026-08-01');
  await ff.click('.pub-publish');
  await waitFor(async () => (await stored()).publications.notified !== null, 'notified agenda');
}

test('modal records a whole form with one save, offers no information point, and cancel/Escape save nothing', async () => {
  await seedTwo();
  const d = await stored();
  const items = d.publications.notified.items;
  const infoId = items.find((i) => i.rule === 'information')?.id;
  assert.ok(infoId, 'the notified agenda holds an information point');
  const ids = items.filter((i) => i.rule !== 'information').map((i) => i.id);
  assert.equal(ids.length, 2, 'two answerable items');
  await open();
  assert.equal(await dialogOpen(), true);
  assert.match(await text('#corr-dialog .app-dialog-title'), /Formulaire de vote : Dupont$/);
  assert.equal(await ff.run('return document.querySelectorAll("#corr-dialog .cm-row").length'), 2);
  assert.equal(await ff.run(`return !document.querySelector('#corr-dialog [data-resolution="${infoId}"]')`), true);
  assert.equal(await ff.run('return document.querySelector("#corr-dialog .cm-round").value'), '1');
  await setInput(dlg('.cm-channel'), 'post');
  await setInput(dlg('.cm-received'), '2026-09-02');
  await setInput(row(ids[0]), 'pour');
  // Cancel button: nothing saved
  await ff.click(dlg('.cm-cancel'));
  assert.equal(await dialogOpen(), false);
  assert.equal((await stored()).correspondence.forms.length, 0);
  // Escape: nothing saved
  await open();
  await setInput(dlg('.cm-received'), '2026-09-02');
  await setInput(row(ids[0]), 'pour');
  await ff.sendKeys('#corr-dialog', '\uE00C');
  await waitFor(async () => !(await dialogOpen()), 'dialog closed by Escape');
  assert.equal((await stored()).correspondence.forms.length, 0);
  // Missing reception date keeps the dialog open and saves nothing
  await open();
  await setInput(row(ids[0]), 'pour');
  await setInput(row(ids[1]), 'contre');
  await ff.click(dlg('.cm-save'));
  assert.equal(await dialogOpen(), true);
  assert.match(await text(dlg('.cm-error')), /Date de réception/);
  assert.equal((await stored()).correspondence.forms.length, 0);
  // Valid save: one form per answered row
  await setInput(dlg('.cm-channel'), 'post');
  await setInput(dlg('.cm-received'), '2026-09-02');
  await setInput(dlg('.cm-note'), 'courrier reçu');
  await ff.click(dlg('.cm-save'));
  assert.equal(await dialogOpen(), false);
  const forms = (await stored()).correspondence.forms;
  assert.deepEqual(forms.map((f) => [f.holderId, f.resolutionId, f.choice, f.round, f.note]), [['h1', ids[0], 'pour', 1, 'courrier reçu'], ['h1', ids[1], 'contre', 1, 'courrier reçu']]);
  assert.equal(await ff.run('return document.querySelectorAll(".corr-form").length'), 1);
});

test('re-opening prefills; edit, add and clear update, create and delete forms; cancelling the confirmation changes nothing', async () => {
  await seedTwo();
  const ids = (await stored()).publications.notified.items.filter((i) => i.rule !== 'information').map((i) => i.id);
  await open();
  await setInput(dlg('.cm-channel'), 'post');
  await setInput(dlg('.cm-received'), '2026-09-02');
  await setInput(row(ids[0]), 'pour');
  await ff.click(dlg('.cm-save'));
  assert.equal((await stored()).correspondence.forms.length, 1);
  // Prefill
  await open();
  assert.equal(await ff.run(`return document.querySelector(${JSON.stringify(row(ids[0]))}).value`), 'pour');
  assert.equal(await ff.run(`return document.querySelector(${JSON.stringify(row(ids[1]))}).value`), '');
  assert.equal(await ff.run('return document.querySelector("#corr-dialog .cm-received").value'), '2026-09-02');
  // Edit one, add one
  await setInput(row(ids[0]), 'abstention');
  await setInput(row(ids[1]), 'blank');
  await ff.click(dlg('.cm-save'));
  let forms = (await stored()).correspondence.forms;
  assert.deepEqual(forms.map((f) => [f.id, f.choice]), [['f1', 'abstention'], ['f2', 'blank']]);
  // Clear one: confirmation first, going back changes nothing
  await open();
  await setInput(row(ids[0]), '');
  await ff.click(dlg('.cm-save'));
  assert.equal(await ff.isVisible(dlg('.cm-confirm')), true);
  assert.match(await text(dlg('.cm-confirm')), /1 formulaire\(s\)/);
  assert.equal((await stored()).correspondence.forms.length, 2);
  await ff.click(dlg('.cm-confirm-back'));
  assert.equal(await dialogOpen(), true);
  assert.equal((await stored()).correspondence.forms.length, 2);
  // Cancel the whole dialog while a deletion is pending: still nothing
  await ff.click(dlg('.cm-save'));
  await ff.click(dlg('.cm-cancel'));
  assert.equal((await stored()).correspondence.forms.length, 2);
  // Confirm the deletion
  await open();
  await setInput(row(ids[0]), '');
  await ff.click(dlg('.cm-save'));
  await ff.click(dlg('.cm-confirm-ok'));
  assert.equal(await dialogOpen(), false);
  forms = (await stored()).correspondence.forms;
  assert.deepEqual(forms.map((f) => [f.id, f.resolutionId]), [['f2', ids[1]]]);
  // Round 2 starts empty for the same holder
  await open();
  await setInput(dlg('.cm-round'), '2');
  assert.equal(await ff.run(`return document.querySelector(${JSON.stringify(row(ids[1]))}).value`), '');
  await ff.click(dlg('.cm-cancel'));
});

test('one row per holder and round; Modifier reopens the prefilled round; Supprimer cancel path changes nothing', async () => {
  await seedTwo();
  const ids = (await stored()).publications.notified.items.filter((i) => i.rule !== 'information').map((i) => i.id);
  await open();
  await setInput(dlg('.cm-channel'), 'post');
  await setInput(dlg('.cm-received'), '2026-09-02');
  await setInput(row(ids[0]), 'pour');
  await setInput(row(ids[1]), 'contre');
  await ff.click(dlg('.cm-save'));
  await open();
  await setInput(dlg('.cm-round'), '2');
  await setInput(dlg('.cm-channel'), 'post');
  await setInput(dlg('.cm-received'), '2026-09-03');
  await setInput(row(ids[0]), 'abstention');
  await ff.click(dlg('.cm-save'));
  assert.equal((await stored()).correspondence.forms.length, 3);
  assert.equal(await ff.run('return document.querySelectorAll(".corr-form").length'), 2);
  assert.match(await ff.run('return document.querySelectorAll(".corr-form")[0].textContent'), /Tour 1.*2 réponse\(s\)/);
  assert.match(await ff.run('return document.querySelectorAll(".corr-form")[1].textContent'), /Tour 2.*1 réponse\(s\)/);
  // Modifier on the round 2 row reopens that round, prefilled
  await ff.run('document.querySelectorAll(".corr-edit")[1].click()');
  assert.equal(await ff.run('return document.querySelector("#corr-dialog .cm-round").value'), '2');
  assert.equal(await ff.run(`return document.querySelector(${JSON.stringify(row(ids[0]))}).value`), 'abstention');
  assert.equal(await ff.run('return document.querySelector("#corr-dialog .cm-received").value'), '2026-09-03');
  await ff.click(dlg('.cm-cancel'));
  // Supprimer on the round 1 row: names the count; cancel keeps all
  await ff.run('document.querySelectorAll(".corr-delete")[0].click()');
  assert.match(await text('#corr-delete-dialog'), /2 formulaire\(s\) de Dupont pour le tour 1/);
  await ff.click('#corr-delete-dialog .corr-delete-cancel');
  assert.equal((await stored()).correspondence.forms.length, 3);
  await ff.run('document.querySelectorAll(".corr-delete")[0].click()');
  await ff.click('#corr-delete-dialog .corr-delete-ok');
  assert.deepEqual((await stored()).correspondence.forms.map((f) => f.round), [2]);
});

test('republishing with forms recorded warns with the counts, then keeps the forms', async () => {
  await seedTwo();
  const ids = (await stored()).publications.notified.items.filter((i) => i.rule !== 'information').map((i) => i.id);
  await open();
  await setInput(dlg('.cm-channel'), 'post');
  await setInput(dlg('.cm-received'), '2026-09-02');
  await setInput(row(ids[0]), 'pour');
  await setInput(row(ids[1]), 'contre');
  await ff.click(dlg('.cm-save'));
  await setInput('.res-text', 'Nouveau texte', 0);
  await ff.click('.pub-publish');
  assert.match(await text('#pub-dialog .pub-warning'), /2 formulaire\(s\).*0 scrutin\(s\)/);
  await ff.click('#pub-dialog .pub-confirm');
  const d = await stored();
  assert.equal(d.correspondence.forms.length, 2);
  assert.equal(d.publications.notified.items[0].text, 'Nouveau texte');
});
