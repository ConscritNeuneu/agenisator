// Convocation letter in the liasse (ticket 80). Synthetic data only.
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

function seed({ annexes = 'Comptes de l\'exercice\n- Bilan\n- Annexes 1 à 3\nContrat de syndic' } = {}) {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', defaultAddress: '1 rue Test\n75000 Ville' };
  d.syndic = { ...d.syndic, name: 'Syndic Exemple', volunteer: true, sentFrom: 'Ville' };
  d.meeting = { ...d.meeting, date: '2026-04-13', openingTime: '18:45', place: 'Salle des fêtes', host: 'Hôte', type: 'ordinaire', annexes, accountingYear: 2025, consultationText: 'Consultation sur rendez-vous.' };
  d.register = { keys: ['Tantièmes Généraux'], holders: [{ id: 'h1', name: 'Alpha', lots: ['1'], address: '5 rue A', comment: '', weights: { 'Tantièmes Généraux': 100 } }] };
  d.resolutions = { nextId: 2, items: [res('r1', 'Budget')] };
  return d;
}

async function load(d) {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.view('preparation');
}
const text = (sel) => ff.run('return document.querySelector(arguments[0]).textContent', [sel]);

async function pdfPages() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'liasse-')), 'p.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  return execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' }).split('\f').slice(0, -1);
}

test('letter date is blank before notification and the notification date after; two printed pages', async () => {
  await load(seed());
  await ff.click('.liasse-print-one');
  assert.match(await text('#liasse-preview .liasse-convocation-date'), /^Ville, le …+$/);
  assert.match(await text('#liasse-preview .liasse-convocation-meeting'), /lundi 13 avril 2026 à 18 h 45/);
  assert.match(await text('#liasse-preview .liasse-convocation-majorities'), /article 25-1/);
  const draft = await pdfPages();
  const convocationPages = draft.findIndex((p) => /ORDRE DU JOUR/.test(p));
  assert.equal(convocationPages, 2, 'convocation takes two A4 pages with typical data');
  assert.match(draft[0], /Alpha/);
  assert.match(draft[1], /Syndic Exemple, syndic bénévole/);

  await ff.click('#liasse-preview .liasse-close');
  await ff.run('const e = document.querySelector(".pub-date"); e.value = "2026-03-13"; e.dispatchEvent(new Event("input", {bubbles:true}));');
  await ff.click('.pub-publish');
  await ff.click('.liasse-print-one');
  assert.equal(await text('#liasse-preview .liasse-convocation-date'), 'Ville, le 13 mars 2026');
  assert.match(await text('#liasse-preview .liasse-convocation-annexes'), /Bilan/);
});

test('empty annexes and consultation text leave no heading', async () => {
  const d = seed({ annexes: '' });
  d.meeting.consultationText = '';
  await load(d);
  await ff.click('.liasse-print-one');
  const t = await text('#liasse-preview .liasse-doc-convocation');
  assert.doesNotMatch(t, /Documents annexés/);
  assert.doesNotMatch(t, /Vérification des documents/);
  assert.match(t, /Voix et majorités requises/);
});
