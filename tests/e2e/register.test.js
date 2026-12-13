import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-reg-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = () => ff.run('return localStorage.getItem("agenisator.dossier")');
function csvFile(name, content) { const p = path.join(tmp, name); fs.writeFileSync(p, content); return p; }
const HEAD = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux;Tantièmes Ascenseur';
const GOOD = `﻿${HEAD}\r\n"Dupont; ""Jo""";"001,002";150;50\r\n=SOMME(1);3;250;0\r\n`;

test('valid CSV: preview with totals, confirm replaces register, keeps other details', async () => {
  await ff.type('#building-name', 'Résidence Test');
  await ff.sendKeys('#register-file', csvFile('ok.csv', GOOD));
  await wait();
  assert.equal(await ff.isVisible('#register-preview'), true);
  const text = await ff.text('#register-summary');
  assert.match(text, /2 copropriétaire/);
  assert.match(text, /Tantièmes Généraux = 400/);
  assert.match(text, /Tantièmes Ascenseur = 50/);
  assert.match(await ff.text('#register-effects'), /effacés/);
  assert.equal(JSON.parse(await stored()).register.holders.length, 0);
  await ff.click('#register-confirm');
  const d = JSON.parse(await stored());
  assert.equal(d.register.holders.length, 2);
  assert.equal(d.register.holders[0].lots[0], '001');
  assert.equal(d.building.name, 'Résidence Test');
  assert.match(await ff.text('#register-table'), /=SOMME\(1\)/);
  await ff.reload();
  assert.match(await ff.text('#register-table'), /Dupont/);
});

test('cancel leaves the dossier unchanged', async () => {
  await ff.type('#building-name', 'X');
  const before = await stored();
  await ff.sendKeys('#register-file', csvFile('ok2.csv', GOOD));
  await wait();
  await ff.click('#register-cancel');
  assert.equal(await ff.isVisible('#register-preview'), false);
  assert.equal(await stored(), before);
});

test('invalid CSV shows located errors, cannot be confirmed, dossier intact', async () => {
  await ff.type('#building-name', 'X');
  const before = await stored();
  await ff.sendKeys('#register-file', csvFile('bad.csv', `${HEAD}\nA;1;10;\nB;1;5;5\n`));
  await wait();
  const errs = await ff.text('#register-error-list');
  assert.match(errs, /Ligne 2/);
  assert.match(errs, /Tantièmes Ascenseur/);
  assert.match(errs, /Ligne 3/);
  assert.equal(await ff.run('return document.getElementById("register-confirm").disabled'), true);
  assert.equal(await stored(), before);
});

test('export gives a CSV that re-imports identically', async () => {
  await ff.sendKeys('#register-file', csvFile('ok3.csv', GOOD));
  await wait();
  await ff.click('#register-confirm');
  await ff.run(`window.__blob = null; const o = URL.createObjectURL;
    URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };`);
  await ff.click('#register-export');
  const text = await ff.run('return window.__blob.text()');
  const first = JSON.parse(await stored()).register;
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  await ff.sendKeys('#register-file', csvFile('rt.csv', '﻿' + text.replace(/^﻿/, '')));
  await wait();
  await ff.click('#register-confirm');
  assert.deepEqual(JSON.parse(await stored()).register, first);
});

test('comment column is imported, stored and shown in the register table', async () => {
  const csv = `${'Nom du copropriétaire;Numéro des lots;Commentaire;Tantièmes Généraux'}\r\nDupont;1;"Syndic bénévole; absent en juin";150\r\n`;
  await ff.sendKeys('#register-file', csvFile('c.csv', csv));
  await wait();
  await ff.click('#register-confirm');
  assert.equal(JSON.parse(await stored()).register.holders[0].comment, 'Syndic bénévole; absent en juin');
  assert.match(await ff.text('#register-table'), /absent en juin/);
});

test('empty register: export gives the header-only template, hint is visible, re-import is refused', async () => {
  await ff.view('immeuble');
  assert.equal(await ff.run('document.getElementById("register-format").open = true; return !document.getElementById("register-format-hint").hidden && document.getElementById("register-format-hint").offsetHeight > 0'), true);
  await ff.run(`window.__blob = null; const o = URL.createObjectURL;
    URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };`);
  await ff.click('#register-export');
  const text = (await ff.run('return window.__blob.text()')).replace(/^﻿/, '');
  assert.equal(text.trim().replaceAll('"', ''), 'Nom du copropriétaire;Pluriel;Numéro des lots;Nom pour courrier;Adresse;Courriel;Mode de notification;Date du choix;Commentaire;Tantièmes Généraux');
  await ff.sendKeys('#register-file', csvFile('tpl.csv', text));
  await wait();
  assert.match(await ff.text('#register-error-list'), /Aucun copropriétaire/);
  assert.equal(await ff.run('return document.getElementById("register-confirm").disabled'), true);
});

test('address column is imported with $ as line break and shown on several lines', async () => {
  const csv = 'Nom du copropriétaire;Numéro des lots;Adresse;Tantièmes Généraux\r\nDupont;1;12 rue X$Bât. B$75001 Paris;150\r\n';
  await ff.sendKeys('#register-file', csvFile('a.csv', csv));
  await wait();
  await ff.click('#register-confirm');
  assert.equal(JSON.parse(await stored()).register.holders[0].address, '12 rue X\nBât. B\n75001 Paris');
  assert.match(await ff.text('#register-table'), /Adresse/);
  assert.equal(await ff.run(`const td = document.querySelectorAll("#register-table tbody td")[4]; return td.textContent.split("\\n").length === 3 && td.offsetHeight > 3 * parseFloat(getComputedStyle(td).fontSize)`), true);
});

async function seedNotifiedDossier() {
  await ff.click('.res-insert-end .res-insert-resolution');
  await ff.run(`const e = document.querySelector('.res-title'); e.value = 'Budget'; e.dispatchEvent(new Event('input', {bubbles: true}));
    const t = document.querySelector('.res-text'); t.value = 'texte conservé'; t.dispatchEvent(new Event('input', {bubbles: true}));
    const c = document.querySelector('.res-completion'); c.value = 'ready'; c.dispatchEvent(new Event('change', {bubbles: true}));
    const p = document.querySelector('.pub-date'); p.value = '2026-02-01'; p.dispatchEvent(new Event('input', {bubbles: true}));`);
  await ff.click('.pub-publish');
  await ff.type('#meeting-place', 'Salle des fêtes');
  await ff.run(`const d = JSON.parse(localStorage.getItem('agenisator.dossier'));
    d.meeting.sessionOpenedAt = '19:30'; d.resolutions.items[0].completion = 'done';
    localStorage.setItem('agenisator.dossier', JSON.stringify(d));`);
  await ff.reload();
  assert.equal(JSON.parse(await stored()).publications.notified !== null, true);
}

test('import after notification: preview lists the reset; cancel changes nothing; confirm resets to preparation', async () => {
  await seedNotifiedDossier();
  const before = await ff.run('return localStorage.getItem("agenisator.dossier")');
  await ff.sendKeys('#register-file', csvFile('after.csv', GOOD));
  await wait();
  assert.match(await ff.text('#register-effects'), /L'ordre du jour notifié sera effacé et toutes les résolutions repassent en projet\./);
  await ff.click('#register-cancel');
  assert.equal(await ff.isVisible('#register-preview'), false);
  assert.equal(await ff.run('return localStorage.getItem("agenisator.dossier")'), before);

  await ff.sendKeys('#register-file', csvFile('after2.csv', GOOD));
  await wait();
  await ff.click('#register-confirm');
  const d = JSON.parse(await stored());
  assert.equal(d.publications.notified, null);
  assert.equal(d.meeting.sessionOpenedAt, '');
  assert.equal(d.resolutions.items[0].completion, 'draft');
  assert.equal(d.resolutions.items[0].text, 'texte conservé');
  assert.equal(d.meeting.place, 'Salle des fêtes');
  assert.equal(d.register.holders.length, 2);
});

test('import in preparation does not mention the notified agenda', async () => {
  await ff.sendKeys('#register-file', csvFile('prep.csv', GOOD));
  await wait();
  assert.doesNotMatch(await ff.text('#register-effects'), /notifié/);
});
