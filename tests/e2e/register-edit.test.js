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

async function notify() {
  await ff.click('.res-insert-end .res-insert-resolution');
  await setVal('.res-title', 'Budget');
  await setVal('.res-text', 'texte');
  await ff.run(`const e = document.querySelector('.res-completion'); e.value = 'ready'; e.dispatchEvent(new Event('change', {bubbles: true}));`);
  await setVal('.pub-date', '2026-02-01');
  await ff.click('.pub-publish');
  assert.ok((await stored()).publications.notified);
}
const setStored = async (fn) => {
  await ff.run(`const d = JSON.parse(localStorage.getItem("agenisator.dossier")); (${fn})(d); localStorage.setItem("agenisator.dossier", JSON.stringify(d));`);
  await ff.reload();
};

test('after notification the modal is restricted: rename, address, split; no add or delete', async () => {
  await importRegister();
  assert.equal(await ff.isVisible('#register-edit'), true);
  await notify();
  assert.equal(await ff.isVisible('#register-edit'), true);
  assert.match(await ff.text('#register-edit-note'), /notifié/);
  await ff.click('#register-edit');
  assert.equal(await isOpen(), true);
  assert.equal(await ff.run('return document.querySelectorAll("#register-edit-dialog .re-add, #register-edit-dialog .re-delete, #register-edit-dialog .re-lots, #register-edit-dialog .re-weight").length'), 0);
  const split = (i) => ff.run(`return document.querySelectorAll("#register-edit-dialog .re-split-open")[${i}].disabled`);
  assert.equal(await split(0), false);
  assert.equal(await split(1), true, 'one lot: nothing to split');
  await setVal('#register-edit-dialog .re-name', 'Dupont-Leroy', 0);
  await setVal('#register-edit-dialog .re-address', '1 rue A\n75001 Paris', 0);
  await clickNth('#register-edit-dialog .re-split-open', 0);
  // all lots, then no lot: refused with a message
  await ff.run('document.querySelectorAll("#register-edit-dialog .re-split-lot").forEach((c) => c.click())');
  await setVal('#register-edit-dialog .re-split-name', 'Acheteur');
  await ff.click('#register-edit-dialog .re-save');
  assert.match(await dialogText('.re-errors'), /tous les lots/);
  await ff.run('document.querySelectorAll("#register-edit-dialog .re-split-lot").forEach((c) => c.click())');
  await ff.click('#register-edit-dialog .re-save');
  assert.match(await dialogText('.re-errors'), /au moins un lot/);
  await ff.run('document.querySelectorAll("#register-edit-dialog .re-split-lot")[1].click()');
  await setVal('#register-edit-dialog .re-split-weight', '101', 0);
  await ff.click('#register-edit-dialog .re-save');
  assert.match(await dialogText('.re-errors'), /dépasse les 100/);
  assert.equal(await isOpen(), true);
  await setVal('#register-edit-dialog .re-split-weight', '30', 0);
  await setVal('#register-edit-dialog .re-split-weight', '10', 1);
  assert.match(await dialogText('.re-split-check'), /Tantièmes Généraux = 70 ; Tantièmes Ascenseur = 0/);
  await ff.click('#register-edit-dialog .re-save');
  assert.equal(await isOpen(), false);
  const d = await stored();
  assert.deepEqual(d.register.holders.map((h) => [h.id, h.name, h.lots.join(',')]), [['h1', 'Dupont-Leroy', '1'], ['h4', 'Acheteur', '2'], ['h2', 'Martin', '3'], ['h3', 'Durand', '4']]);
  assert.equal(d.register.holders[0].address, '1 rue A\n75001 Paris');
  assert.deepEqual([d.register.holders[0].weights['Tantièmes Généraux'], d.register.holders[1].weights['Tantièmes Généraux']], [70, 30]);
  assert.match(await ff.text('#register-table'), /Acheteur/);
  assert.ok(d.publications.notified, 'still notified');
});

test('restricted modal: cancel and Escape change nothing', async () => {
  await importRegister();
  await notify();
  const before = JSON.stringify(await stored());
  await ff.click('#register-edit');
  await setVal('#register-edit-dialog .re-name', 'Changé', 0);
  await ff.click('#register-edit-dialog .re-cancel');
  assert.equal(await isOpen(), false);
  assert.equal(JSON.stringify(await stored()), before);
  await ff.click('#register-edit');
  assert.equal(await ff.value('#register-edit-dialog .re-name'), 'Dupont');
  await clickNth('#register-edit-dialog .re-split-open', 0);
  await ff.sendKeys('#register-edit-dialog .re-split-name', '\uE00C');
  assert.equal(await isOpen(), false);
  assert.equal(JSON.stringify(await stored()), before);
});

test('after the session opens the modal is read-only', async () => {
  await importRegister();
  await notify();
  await setStored((d) => { d.meeting.sessionOpenedAt = '19:30'; });
  assert.equal(await ff.run('return document.getElementById("register-edit").textContent'), 'Consulter le registre…');
  const before = JSON.stringify(await stored());
  await ff.click('#register-edit');
  assert.equal(await isOpen(), true);
  assert.equal(await ff.run('return document.querySelectorAll("#register-edit-dialog input, #register-edit-dialog textarea, #register-edit-dialog .re-save, #register-edit-dialog .re-split-open").length'), 0);
  assert.match(await dialogText('.re-restricted-note'), /lecture seule.*import CSV/);
  assert.match(await dialogText('.re-table'), /Dupont/);
  await ff.click('#register-edit-dialog .re-cancel');
  assert.equal(await isOpen(), false);
  assert.equal(JSON.stringify(await stored()), before);
});

test('empty register: the button is disabled until a CSV is imported', async () => {
  assert.equal(await ff.run('return document.getElementById("register-edit").disabled'), true);
  await importRegister();
  assert.equal(await ff.run('return document.getElementById("register-edit").disabled'), false);
});

// Ticket 113: notification fields in the register.
test('113: free edit, restricted edit, split and read-only view show the notification fields', async () => {
  await importRegister();
  assert.match(await ff.text('#register-table'), /LRE \(par défaut\)/);
  await ff.click('#register-edit');
  await setVal('#register-edit-dialog .re-email', 'dupont@example.org', 0);
  await ff.run(`const s = document.querySelector('#register-edit-dialog .re-channel'); s.value = 'lrar'; s.dispatchEvent(new Event('change', {bubbles: true}));`);
  await setVal('#register-edit-dialog .re-choicedate', '2026-03-05', 0);
  await ff.click('#register-edit-dialog .re-save');
  let h = (await stored()).register.holders[0];
  assert.deepEqual([h.email, h.notificationChannel, h.choiceDate], ['dupont@example.org', 'lrar', '2026-03-05']);
  assert.match(await ff.text('#register-table'), /dupont@example\.org.*LRAR.*05\/03\/2026/s);
  await notify();
  await ff.click('#register-edit');
  assert.equal(await ff.value('#register-edit-dialog .re-email'), 'dupont@example.org');
  await setVal('#register-edit-dialog .re-email', 'nouveau@example.org', 0);
  await clickNth('#register-edit-dialog .re-split-open', 0);
  await ff.run('document.querySelectorAll("#register-edit-dialog .re-split-lot")[1].click()');
  await setVal('#register-edit-dialog .re-split-name', 'Acheteur');
  await setVal('#register-edit-dialog .re-split-email', 'acheteur@example.org');
  await ff.run(`const s = document.querySelector('#register-edit-dialog .re-split-channel'); s.value = 'lrar'; s.dispatchEvent(new Event('change', {bubbles: true}));`);
  await setVal('#register-edit-dialog .re-split-choicedate', '2026-04-01');
  await setVal('#register-edit-dialog .re-split-weight', '30', 0);
  await ff.click('#register-edit-dialog .re-save');
  const d = await stored();
  h = d.register.holders[0];
  assert.deepEqual([h.email, h.notificationChannel, h.choiceDate], ['nouveau@example.org', 'lrar', '2026-03-05']);
  const a = d.register.holders[1];
  assert.deepEqual([a.name, a.email, a.notificationChannel, a.choiceDate], ['Acheteur', 'acheteur@example.org', 'lrar', '2026-04-01']);
  await setStored((x) => { x.meeting.sessionOpenedAt = '19:30'; });
  await ff.click('#register-edit');
  assert.match(await dialogText('.re-table'), /nouveau@example\.org.*LRAR.*05\/03\/2026/s);
});
