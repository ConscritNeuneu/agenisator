// Pouvoir and intentions de vote of the liasse (ticket 82). Synthetic data only.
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
beforeEach(async () => { await ff.goto(URL_APP); await ff.run('localStorage.clear()'); await ff.goto(URL_APP); });

const res = (id, title, extra = {}) => ({ id, title, text: 'Texte', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...extra });
const long = (s, n) => Array.from({ length: n }, () => s).join(' ');

function seed({ resolutions = 3, extreme = false } = {}) {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', address: '1 rue Test, 75000 Ville', defaultAddress: '1 rue Test\n75000 Ville' };
  d.meeting = { ...d.meeting, date: '2026-04-13', openingTime: '18:45', place: 'Salle', host: 'Hôte', accountingYear: 2025 };
  const keys = extreme ? ['Tantièmes Généraux', 'Tantièmes Ascenseur Bâtiment A', 'Tantièmes Garages et Parkings', 'Tantièmes Chauffage Collectif'] : ['Tantièmes Généraux'];
  const weights = Object.fromEntries(keys.map((k, i) => [k, 1000 + i]));
  d.register = { keys, holders: [{
    id: 'h1', name: extreme ? long('Dupont-Martin-Delacroix', 6) : 'Alpha',
    lots: extreme ? Array.from({ length: 12 }, (_, i) => String(i + 1)) : ['1'],
    address: extreme ? 'Appartement 12, bâtiment B, résidence des Grands Chênes\n3 rue de la Très Longue Adresse de Test\nComplément de distribution\n75000 Ville-Sur-Test' : '5 rue A', comment: '', weights } ] };
  const items = [res('r1', 'Bureau', { kind: 'bureau' }), res('r2', 'Information', { rule: 'information' })];
  for (let i = 0; i < resolutions; i++) items.push(res(`r${i + 3}`, `Budget ${i}`));
  d.resolutions = { nextId: 200, items };
  return d;
}

async function load(d) {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.view('preparation');
  await ff.run('document.querySelector(".liasse-holder-select").value = "h1"');
  await ff.click('.liasse-print-one');
}

async function pdfPages() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'liasse-p-')), 'p.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  return execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' }).split('\f').slice(0, -1);
}
const text = (sel) => ff.run('return document.querySelector(arguments[0]).textContent', [sel]);

test('pouvoir content and intentions rows in the preview', async () => {
  await load(seed());
  const norm = (t) => t.replace(/[\u202f\u00a0]/g, ' ');
  const p = norm(await text('#liasse-preview .liasse-doc-pouvoir'));
  for (const s of ['POUVOIR POUR ASSEMBLÉE', 'Je soussigné(e) Alpha', 'Demeurant à : 5 rue A', 'Copropriétaire des lots : 1', '1 000 tantièmes sur 1 000', 'Constitue pour mandataire', 'Ou à son défaut', 'assemblée générale ordinaire convoquée pour le lundi 13 avril 2026 à 18 h 45', 'Hôte, Salle', 'Fait à', 'Signature du Mandant', '10 juillet 1965', 'Bon pour acceptation']) {
    assert.ok(p.replace(/ | /g, ' ').includes(s), s);
  }
  assert.ok(!p.includes('1985'));
  const i = norm(await text('#liasse-preview .liasse-doc-intentions'));
  assert.match(i, /Copropriété du 1 rue Test, 75000 Ville/);
  assert.match(i, /Assemblée générale ordinaire du 13 avril 2026 à 18 h 45/);
  assert.match(i, /au titre de l’année 2025/);
  assert.equal(await ff.run('return document.querySelectorAll("#liasse-preview .liasse-intentions-row").length'), 3);
  assert.doesNotMatch(i, /Bureau|Information/);
  assert.match(i, /oui ☐non ☐abstention ☐/);
});

test('pouvoir stays on exactly one A4 page with extreme data (Firefox PDF)', async () => {
  await load(seed({ extreme: true }));
  const pages = await pdfPages();
  // convocation, agenda, pouvoir, intentions, mail-in: the pouvoir is the only page between the agenda and the intentions.
  const idx = pages.findIndex((p) => p.includes('POUVOIR POUR ASSEMBLÉE'));
  assert.ok(idx >= 0);
  assert.match(pages[idx], /Signature du Mandant/);
  assert.match(pages[idx], /Lu\s+et\s+approuvé/);
  assert.match(pages[idx + 1], /INTENTIONS DE VOTE/);
  assert.equal(pages.filter((p) => p.includes('POUVOIR POUR ASSEMBLÉE')).length, 1);
});

test('a long agenda spreads the intentions over several pages without splitting rows', async () => {
  await load(seed({ resolutions: 60 }));
  const pages = (await pdfPages()).filter((p) => /Résolution n°/.test(p));
  assert.ok(pages.length >= 2);
  assert.match(pages[0], /INTENTIONS DE VOTE/);
  assert.match(pages[pages.length - 1], /indicatives/);
  const rows = pages.join('\n').match(/Résolution n°/g).length;
  assert.equal(rows, 60);
});
