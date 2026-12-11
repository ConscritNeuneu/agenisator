// Mail-in form of the liasse (ticket 81). Synthetic data only.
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

const res = (id, title, extra = {}) => ({ id, title, text: 'Texte', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...extra });

function seed(count) {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', defaultAddress: '1 rue Test\n75000 Ville' };
  d.syndic = { ...d.syndic, name: 'Syndic Exemple', email: 'syndic@exemple.test', volunteer: true };
  d.meeting = { ...d.meeting, date: '2026-04-13', openingTime: '18:45', place: 'Salle test', host: 'Hôte Test', accountingYear: 2025 };
  d.register = { keys: ['Tantièmes Généraux', 'Garages'], holders: [
    { id: 'h1', name: 'Alpha Testeur', lots: ['1', '2'], address: '5 rue A', comment: '', weights: { 'Tantièmes Généraux': 100, Garages: 30 } },
    { id: 'h2', name: 'Beta', lots: ['3'], address: '', comment: '', weights: { 'Tantièmes Généraux': 200, Garages: 0 } },
  ] };
  const items = [res('r1', 'Président', { kind: 'bureau' }), res('r2', 'Information', { rule: 'information' })];
  for (let i = 3; i <= count; i++) items.push(res(`r${i}`, `Question numéro ${i}`));
  d.resolutions = { nextId: count + 1, items };
  return d;
}

async function load(d) {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.view('preparation');
}

async function mailinPages() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mailin-')), 'p.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  const pages = execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' }).split('\f').slice(0, -1);
  if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, pages.join('\n=====PAGE=====\n'));
  return pages.slice(pages.findIndex((p) => /FORMULAIRE DE VOTE PAR\s+CORRESPONDANCE/.test(p)));
}

test('front page: deadline, syndic, holder, shares; rows struck; legal recap with placeholders', async () => {
  await load(seed(5));
  await ff.run('document.querySelector(".liasse-holder-select").value = "h1"');
  await ff.click('.liasse-print-one');
  const m = '#liasse-preview .liasse-doc-mailin';
  const front = await ff.text(`${m} .liasse-mailin-front`);
  assert.match(front, /FORMULAIRE DE VOTE PAR CORRESPONDANCE/);
  assert.match(front, /9 avril 2026/); // meeting 13 April minus 4 days
  assert.match(front, /Syndic Exemple/); assert.match(front, /syndic@exemple\.test/);
  assert.match(front, /Alpha Testeur/); assert.match(front, /Copropriétaire des lots : 1, 2/);
  assert.match(front, /100 tantièmes sur 300 \(Tantièmes Généraux\)/); assert.match(front, /30 tantièmes sur 30 \(Garages\)/);
  assert.match(front, /18 h 45/);
  const rows = await ff.run(`return [...document.querySelectorAll(arguments[0] + " .liasse-mailin-row")].map((r) => [r.classList.contains("liasse-mailin-struck"), r.querySelectorAll(".liasse-mailin-choice").length, r.querySelector(".liasse-mailin-question").textContent])`, [m]);
  assert.deepEqual(rows.map((r) => r[0]), [true, true, false, false, false]);
  assert.ok(rows.every((r) => r[1] === 3));
  assert.match(rows[2][2], /^03 – Question numéro 3/);
  const legal = await ff.text(`${m} .liasse-mailin-legal`);
  assert.match(legal, /assimilé à un copropriétaire défaillant/);
  assert.match(legal, /Il est tenu une feuille de présence/);
  assert.match(legal, /Au moment du vote, le formulaire de vote par correspondance n'est pas pris en compte/);
  assert.match(legal, /Le procès-verbal comporte, sous l'intitulé de chaque question/);
  assert.doesNotMatch(legal, /à compléter|à vérifier/);
  assert.equal(await ff.run('return document.querySelectorAll(arguments[0] + " .liasse-mailin-legal-block:not([data-status=verified])").length', [m]), 0);
});

test('printed with 30 rows: identification and header repeat on each table page, no row split', async () => {
  await load(seed(30));
  await ff.run('document.querySelector(".liasse-holder-select").value = "h1"');
  await ff.click('.liasse-print-one');
  const pages = await mailinPages();
  // front, at least two table pages, legal
  assert.ok(pages.length >= 4, `pages: ${pages.length}`);
  assert.match(pages[0], /Syndic Exemple/);
  const tablePages = pages.slice(1, -1);
  assert.ok(tablePages.length >= 2);
  for (const p of tablePages) {
    assert.match(p, /Nom du copropriétaire : Alpha Testeur/);
    assert.match(p, /Identification de/); assert.match(p, /Question\s+Pour\*/);
    assert.match(p, /Abstention/);
  }
  assert.match(pages.at(-1), /DISPOSITIONS LÉGALES/);
  // Every question title appears exactly once, whole, on a single page.
  const all = tablePages.join('\n');
  for (let i = 3; i <= 30; i++) {
    const n = (all.match(new RegExp(`${String(i).padStart(2, '0')} – Question numéro ${i}\\b`, 'g')) ?? []).length;
    assert.equal(n, 1, `row ${i}`);
  }
});
