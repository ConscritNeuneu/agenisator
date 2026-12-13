// Ticket 99: « Pluriel » and « Nom pour courrier » columns, import to printed liasse. Synthetic data only.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-mailname-'));
let ff;
before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => { await ff.goto(URL_APP); await ff.run('localStorage.clear()'); await ff.goto(URL_APP); });

const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const text = (sel) => ff.run('return document.querySelector(arguments[0]).textContent.replace(/[\\u202f\\u00a0]/g, " ")', [sel]);
const CSV = 'Nom du copropriétaire;Pluriel;Numéro des lots;Nom pour courrier;Tantièmes Généraux\r\n'
  + 'Alpha;t;1;M. et Mme Alpha;100\r\nBeta;;2;;50\r\n';

async function importCsv(content) {
  const p = path.join(tmp, 'r.csv');
  fs.writeFileSync(p, content);
  await ff.sendKeys('#register-file', p);
  await wait();
}

test('import with both columns, then printed liasse uses formal name and plural wording', async () => {
  await importCsv(CSV);
  await ff.click('#register-confirm');
  const d = await stored();
  assert.equal(d.register.holders[0].grammaticalForm, 'plural');
  assert.equal(d.register.holders[0].mailName, 'M. et Mme Alpha');
  assert.equal(d.register.holders[1].grammaticalForm, 'singular');
  assert.match(await text('#register-table'), /M\. et Mme Alpha/);
  await ff.view('preparation');
  await ff.run('document.querySelector(".liasse-holder-select").value = "h1"');
  await ff.click('.liasse-print-one');
  const pouvoir = await text('#liasse-preview .liasse-doc-pouvoir');
  for (const s of ['Nous soussignés M. et Mme Alpha', 'Copropriétaires des lots : 1', 'Constituons pour mandataire', 'À qui nous donnons tous pouvoirs pour nous représenter']) assert.ok(pouvoir.includes(s), s);
  assert.match(await text('#liasse-preview .liasse-doc-intentions'), /Copropriétaires des lots : 1/);
  const mailin = await text('#liasse-preview .liasse-doc-mailin');
  for (const s of ['Nous soussignés :', 'M. et Mme Alpha', 'souhaitent émettre', 'Nom des copropriétaires : M. et Mme Alpha']) assert.ok(mailin.includes(s), s);
  assert.match(await text('#liasse-preview .liasse-doc-convocation'), /M\. et Mme Alpha/);
  // Singular holder without a formal name: today's wording with the short name.
  await ff.run('document.querySelector(".liasse-holder-select").value = "h2"');
  await ff.click('.liasse-print-one');
  const p2 = await text('#liasse-preview .liasse-doc-pouvoir');
  assert.ok(p2.includes('Je soussigné(e) Beta') && p2.includes('Copropriétaire des lots : 2'));
});

test('bad Pluriel value is reported with its row', async () => {
  await importCsv(CSV.replace('t;1', 'oui;1'));
  assert.match(await ff.text('#register-error-list'), /Ligne 2.*Pluriel|Pluriel.*« oui »/s);
});

test('free register edit sets Pluriel and Nom pour courrier', async () => {
  await importCsv(CSV);
  await ff.click('#register-confirm');
  await ff.click('#register-edit');
  await ff.run(`const rows = document.querySelectorAll('#register-edit-dialog .re-row');
    const cb = rows[1].querySelector('.re-plural'); cb.checked = true; cb.dispatchEvent(new Event('change', {bubbles: true}));
    const m = rows[1].querySelector('.re-mailname'); m.value = 'Les Beta'; m.dispatchEvent(new Event('input', {bubbles: true}));`);
  await ff.click('#register-edit-dialog .re-save');
  const h = (await stored()).register.holders[1];
  assert.equal(h.grammaticalForm, 'plural');
  assert.equal(h.mailName, 'Les Beta');
});
