import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-regedit-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const setVal = (sel, v, i = 0) => ff.run(`const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', {bubbles: true}));`);
const clickNth = (sel, i) => ff.run(`document.querySelectorAll(${JSON.stringify(sel)})[${i}].click()`);
const isOpen = () => ff.run('return document.getElementById("register-edit-dialog").open');
const dialogText = (sel) => ff.run(`return document.querySelector("#register-edit-dialog ${sel}").textContent`);
const HEAD = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux;Tantièmes Ascenseur';

async function importRegister() {
  const p = path.join(tmp, 'r.csv');
  fs.writeFileSync(p, `${HEAD}\r\nDupont;1,2;100;10\r\nMartin;3;200;0\r\nDurand;4;300;5\r\n`);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
}

test('add, edit and delete a holder; table and totals update; survives reload', async () => {
  await importRegister();
  await ff.click('#register-edit');
  assert.equal(await isOpen(), true);
  assert.match(await dialogText('.re-totals'), /3 copropriétaire\(s\)\. Totaux : Tantièmes Généraux = 600 ; Tantièmes Ascenseur = 15/);
  await setVal('#register-edit-dialog .re-name', 'Dupont-Leroy', 0);
  await setVal('#register-edit-dialog .re-address', '1 rue A\n75001 Paris', 0);
  await ff.click('#register-edit-dialog .re-add');
  await setVal('#register-edit-dialog .re-name', 'Nouveau', 3);
  await setVal('#register-edit-dialog .re-lots', '5, 6', 3);
  await setVal('#register-edit-dialog .re-weight', '90', 6);
  await setVal('#register-edit-dialog .re-weight', '7', 7);
  await clickNth('#register-edit-dialog .re-delete', 0); // remove the first holder
  assert.match(await dialogText('.re-totals'), /3 copropriétaire\(s\)\. Totaux : Tantièmes Généraux = 590 ; Tantièmes Ascenseur = 12/);
  await ff.click('#register-edit-dialog .re-save');
  // A confirmation names the removed holder and nothing is saved yet.
  assert.equal(await ff.isVisible('#register-edit-dialog .re-confirm'), true);
  assert.equal((await stored()).register.holders.length, 3);
  await ff.click('#register-edit-dialog .re-confirm-ok');
  assert.equal(await isOpen(), false);
  const d = await stored();
  assert.deepEqual(d.register.holders.map((h) => [h.id, h.name]), [['h2', 'Martin'], ['h3', 'Durand'], ['h4', 'Nouveau']]);
  assert.deepEqual(d.register.holders[2].lots, ['5', '6']);
  assert.equal(d.register.holders[2].weights['Tantièmes Généraux'], 90);
  const table = await ff.text('#register-table');
  assert.match(table, /Nouveau/);
  assert.doesNotMatch(table, /Dupont/);
  await ff.reload();
  assert.match(await ff.text('#register-table'), /Nouveau/);
});

test('editing keeps ids; address is stored with line breaks', async () => {
  await importRegister();
  await ff.click('#register-edit');
  await setVal('#register-edit-dialog .re-address', '1 rue A\n  75001 Paris', 1);
  await setVal('#register-edit-dialog .re-name', 'Martin-Roux', 1);
  await ff.click('#register-edit-dialog .re-save');
  assert.equal(await isOpen(), false);
  const d = await stored();
  assert.deepEqual(d.register.holders.map((h) => h.id), ['h1', 'h2', 'h3']);
  assert.equal(d.register.holders[1].name, 'Martin-Roux');
  assert.equal(d.register.holders[1].address, '1 rue A\n75001 Paris');
});

test('validation errors keep the modal open and save nothing', async () => {
  await importRegister();
  const before = JSON.stringify((await stored()).register);
  await ff.click('#register-edit');
  await setVal('#register-edit-dialog .re-name', ' ', 0);
  await setVal('#register-edit-dialog .re-lots', '1', 1);
  await setVal('#register-edit-dialog .re-weight', '12,5', 4);
  await ff.click('#register-edit-dialog .re-save');
  assert.equal(await isOpen(), true);
  const errs = await dialogText('.re-errors');
  assert.match(errs, /Ligne 1 : nom du copropriétaire manquant/);
  assert.match(errs, /Ligne 2 : le lot 1 est déjà attribué à la ligne 1/);
  assert.match(errs, /Ligne 3 : tantièmes « Tantièmes Généraux » invalides/);
  assert.equal(JSON.stringify((await stored()).register), before);
});

test('cancel, Escape and the deletion confirmation back path change nothing', async () => {
  await importRegister();
  const before = JSON.stringify(await stored());
  await ff.click('#register-edit');
  await setVal('#register-edit-dialog .re-name', 'Changé', 0);
  await ff.click('#register-edit-dialog .re-cancel');
  assert.equal(await isOpen(), false);
  assert.equal(JSON.stringify(await stored()), before);
  await ff.click('#register-edit');
  assert.equal(await ff.value('#register-edit-dialog .re-name'), 'Dupont', 'discarded edits are not kept');
  await setVal('#register-edit-dialog .re-name', 'Changé', 0);
  await ff.sendKeys('#register-edit-dialog .re-name', '\uE00C');
  assert.equal(await isOpen(), false);
  assert.equal(JSON.stringify(await stored()), before);
  await ff.click('#register-edit');
  await ff.click('#register-edit-dialog .re-delete');
  await ff.click('#register-edit-dialog .re-save');
  assert.equal(await ff.isVisible('#register-edit-dialog .re-confirm'), true);
  await ff.click('#register-edit-dialog .re-confirm-back');
  assert.equal(await ff.isVisible('#register-edit-dialog .re-confirm'), false);
  assert.equal(await isOpen(), true);
  assert.equal(JSON.stringify(await stored()), before);
  await ff.click('#register-edit-dialog .re-cancel');
  assert.equal(JSON.stringify(await stored()), before);
});

test('deleting a linked holder lists the effects and clears the council link', async () => {
  await importRegister();
  await ff.run(`const d = JSON.parse(localStorage.getItem("agenisator.dossier"));
    d.council.candidates.push({ id: 'c1', name: 'Durand', holderId: 'h3' }); d.council.nextId = 2;
    d.attendance.entries.h3 = { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } };
    localStorage.setItem("agenisator.dossier", JSON.stringify(d));`);
  await ff.reload();
  await ff.click('#register-edit');
  await clickNth('#register-edit-dialog .re-delete', 2);
  await ff.click('#register-edit-dialog .re-save');
  const t = await dialogText('.re-confirm');
  assert.match(t, /Durand/);
  assert.match(t, /1 lien\(s\) avec un candidat/);
  assert.match(t, /1 présence/);
  await ff.click('#register-edit-dialog .re-confirm-ok');
  const d = await stored();
  assert.equal(d.council.candidates[0].holderId, null);
  assert.equal(d.attendance.entries.h3, undefined);
  assert.equal(d.register.holders.length, 2);
});

test('after notification the button is hidden and replaced by a note', async () => {
  await importRegister();
  assert.equal(await ff.isVisible('#register-edit'), true);
  await ff.click('.res-insert-end .res-insert-resolution');
  await setVal('.res-title', 'Budget');
  await setVal('.res-text', 'texte');
  await ff.run(`const e = document.querySelector('.res-completion'); e.value = 'ready'; e.dispatchEvent(new Event('change', {bubbles: true}));`);
  await setVal('.pub-date', '2026-02-01');
  await ff.click('.pub-publish');
  assert.ok((await stored()).publications.notified);
  // hidden at once, without reloading
  assert.equal(await ff.isVisible('#register-edit'), false);
  await ff.reload();
  assert.equal(await ff.isVisible('#register-edit'), false);
  assert.match(await ff.text('#register-edit-note'), /notifié/);
});

test('empty register: the button is disabled until a CSV is imported', async () => {
  assert.equal(await ff.run('return document.getElementById("register-edit").disabled'), true);
  await importRegister();
  assert.equal(await ff.run('return document.getElementById("register-edit").disabled'), false);
});
