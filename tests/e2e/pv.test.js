import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, setChoice, toutPour, recordBallot, markDiscussed } from '../../src/ballots.js';
import { groupWithNext } from '../../src/resolutions.js';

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

const KEYS = ['Tantièmes Généraux', 'Tantièmes Ascenseur'];
const NOW = new Date(2026, 2, 10, 19, 5);
const res = (id, title, o = {}) => ({ id, title, text: `Texte de la résolution ${title}.`, rule: 'art24', keyId: null, recurrent: false, completion: 'done', groupId: null, templateId: null, ...o });

// Long synthetic dossier: 30 holders, tables, a group, an information point, drafts and a pending item.
function longDossier() {
  let d = createEmptyDossier();
  d.building = { name: 'Résidence Exemple', address: '12 rue des Tests, 75000 Ville' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'Salle commune', host: 'Mme Hôte', openingTime: '18:00', sessionOpenedAt: '18:30', closingTime: '21:15', accountingYear: 2025, budgetYear: 2026 };
  d.register = { keys: KEYS, holders: Array.from({ length: 30 }, (_, i) => ({ id: `h${i + 1}`, name: `COPRO${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: 100 + i * 7, [KEYS[1]]: 0 } })) };
  const rows = Array.from({ length: 60 }, (_, i) => `| Poste ${i + 1} | ${i * 10 + 5} € |`).join('\n');
  d.resolutions = { nextId: 11, items: [
    res('r1', 'Élection du président'), res('r2', 'Approbation des comptes', { text: `Tableau :\n\n| Poste | Montant |\n|---|---|\n${rows}\n\nFin du tableau.` }),
    res('r3', 'Affectation du résultat'), res('r4', 'Rapport du conseil syndical', { rule: 'information' }),
    res('r5', 'Travaux de toiture', { rule: 'art25' }), res('r6', 'Question rejetée'),
    res('r7', 'Brouillon à ne pas imprimer', { completion: 'draft' }), res('r8', 'Point jamais traité', { completion: 'ready' }),
    res('r9', 'Budget prévisionnel'), res('r10', 'Questions diverses', { rule: 'information' }),
  ] };
  d.resolutions = groupWithNext(d.resolutions, 'r2').list;
  let a = createEmptyAttendance();
  for (let i = 1; i <= 30; i++) {
    if (i <= 16) a = setEntry(a, `h${i}`, { status: 'present' });
    else if (i <= 22) a = setEntry(a, `h${i}`, { status: 'represented', proxy: { type: 'holder', holderId: `h${i - 16}` } });
  }
  d.attendance = { ...a, blankProxyAllocator: 'Mme Hôte' };
  const cast = (id, pattern) => {
    let draft = startDraft(d, id).draft;
    for (let i = 1; i <= 22; i++) { const c = pattern(i); if (c) draft = setChoice(draft, `h${i}`, c); }
    const r = recordBallot(d, toutPour(draft), { now: NOW });
    assert.equal(r.ok, true, r.error);
    d = r.dossier;
  };
  cast('r1', () => 'pour');
  cast('r2', (i) => (i % 9 === 0 ? 'contre' : 'pour'));
  cast('r3', (i) => (i % 5 === 0 ? 'abstention' : 'pour'));
  d = markDiscussed(d, 'r4', { now: NOW }).dossier;
  cast('r5', (i) => (i % 2 ? 'contre' : 'pour'));
  cast('r6', (i) => (i <= 5 ? 'pour' : 'contre'));
  cast('r9', () => 'pour');
  d = markDiscussed(d, 'r10', { now: NOW }).dossier;
  d.ballots.items[2].override = { adopted: !d.ballots.items[2].adopted, reason: 'MOTIF-INTERNE-SECRET', calculatedAdopted: d.ballots.items[2].adopted, at: '2026-03-10T19:00:00.000Z' };
  d.minutes = { ...d.minutes,
    roles: { president: 'Mme Présidente', scrutateur1: 'M. Premier', scrutateur2: 'Mme Seconde', secretary: '', syndic: 'M. Syndic', syndicIsSecretary: true, additionalSyndicBlock: false },
    reservations: 'COPRO4 émet des réserves sur la résolution 3.', incidents: 'Coupure de courant de dix minutes pendant la séance.',
    closingRemarks: 'Le secrétaire rappelle que le procès-verbal sera notifié dans les délais légaux.' };
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, v.errors?.join());
  return v.dossier;
}

async function load(d) {
  const json = JSON.stringify({ ...d, revision: 1 });
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [json]);
  await ff.reload();
}

test('editing roles and remarks persists, and the preview warns about unresolved proceedings', async () => {
  await load(longDossier());
  await ff.run(`const e = document.getElementById('pv-president'); e.value = 'Mme Changée'; e.dispatchEvent(new Event('input', {bubbles: true}));
    const t = document.getElementById('pv-incidents'); t.value = 'Incident un\\nIncident deux'; t.dispatchEvent(new Event('input', {bubbles: true}));`);
  const stored = JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
  assert.equal(stored.minutes.roles.president, 'Mme Changée');
  await ff.click('#pv-open');
  assert.equal(await ff.isVisible('#pv-preview'), true);
  assert.equal(await ff.isVisible('#pv-warnings'), true);
  const warn = await ff.text('#pv-warnings');
  assert.match(warn, /Point jamais traité/);
  const text = await ff.run('return document.querySelector("#pv-preview .pv-page").textContent');
  assert.match(text, /Mme Changée/);
  assert.match(text, /Incident deux/);
  assert.doesNotMatch(text, /Brouillon à ne pas imprimer/);
  assert.doesNotMatch(text, /MOTIF-INTERNE-SECRET|override/i);
  await ff.click('#pv-close');
  assert.equal(await ff.isVisible('#pv-preview'), false);
});

test('long PV prints to a multi-page A4 PDF with every section and signature spaces', async () => {
  await load(longDossier());
  await ff.click('#pv-open');
  const pdf = await ff.printPdf();
  const out = process.env.PV_SAMPLE_PDF ?? path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pv-')), 'pv.pdf');
  fs.writeFileSync(out, pdf);
  const text = execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' });
  const pages = execFileSync('pdfinfo', [out], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1];
  assert.ok(Number(pages) >= 4, `pages: ${pages}`);
  assert.match(execFileSync('pdfinfo', [out], { encoding: 'utf8' }), /Page size:\s+59[56] x 84[12] pts \(A4\)/);
  for (const re of [/Procès-verbal/i, /Copropriétaires présents/, /Résolution n°01/i, /02-A – Approbation/i, /02-B – A\S+ectation/i, /Votent POUR/, /Vote CONTRE|Votent CONTRE/, /S.abstien/, /n'ayant pas fait l'objet d'un vote/, /Poste 60/, /Réserves/, /Incidents/, /21 h 15/, /Important :/, /feuille de présence/, /Le président/, /Le secrétaire/, /Les Scrutateurs/]) {
    assert.match(text, re);
  }
  assert.doesNotMatch(text, /Brouillon à ne pas imprimer|Point jamais traité|MOTIF-INTERNE-SECRET/);
  // Ticket 44: compact wording, names inline, no separate paragraphs.
  assert.doesNotMatch(text, /Opposants à la décision|Abstentionnistes|Copropriétaires favorables/);
  const flat = text.replace(/\s+/g, ' ');
  assert.match(flat, /Votent POUR : 22 copropriétaires sur 30, représentant [^:]*tantièmes\. Ne participent/, 'unanimous: single POUR line, no names');
  assert.match(flat, /S'abstiennent : \d+ copropriétaires sur 30, représentant [^:]*tantièmes : COPRO\d+ \(\d+\)/, 'abstainers named inline');
  assert.match(flat, /Votent CONTRE : \d+ copropriétaires sur 30, représentant [^:]*tantièmes : COPRO\d+ \(\d+\)/, 'adopted: contre named');
  assert.match(flat, /Votent POUR : \d+ copropriétaires sur 30, représentant [^:]*tantièmes : COPRO1 \(\d+\)/, 'rejected: pour named');
  assert.match(flat, /Votent CONTRE : \d+ copropriétaires sur 30, représentant [^:]*tantièmes\. Ne participent/, 'rejected: contre not named');
  // numbering: 1, 2-A, 2-B, 3, 4, 5, 6, 7 (information points share it): no gaps
  const nums = [...text.matchAll(/Résolution n°(\d+)/gi)].map((m) => Number(m[1]));
  assert.deepEqual([...new Set(nums)], [1, 2, 3, 4, 5, 6, 7]);
});

// Ticket 27: only one print preview at a time, so the PDF is never blank.
async function printedText() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pp-')), 'p.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  return execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' });
}

for (const [first, second, title] of [['#pv-open', '#agenda-open', /ORDRE DU JOUR/], ['#agenda-open', '#pv-open', /Procès-verbal/i]]) {
  test(`opening ${second} after ${first} closes the other preview and prints it`, async () => {
    await load(longDossier());
    await ff.click(first);
    await ff.click(second);
    const kind = second === '#pv-open' ? 'pv' : 'agenda';
    assert.equal(await ff.run('return document.body.dataset.printPreview'), kind);
    assert.equal(await ff.isVisible('#pv-preview'), kind === 'pv');
    assert.equal(await ff.isVisible('#agenda-preview'), kind === 'agenda');
    const text = await printedText();
    assert.match(text, title);
    assert.ok(text.trim().length > 200);
    await ff.click(kind === 'pv' ? '#pv-close' : '#agenda-close');
    assert.equal(await ff.run('return document.body.dataset.printPreview ?? null'), null);
  });
}

test('the preview offers a one-click fix for voted resolutions still in draft', async () => {
  const d = longDossier();
  d.resolutions.items.find((r) => r.id === 'r1').completion = 'draft';
  d.resolutions.items.find((r) => r.id === 'r3').completion = 'draft';
  await load(d);
  await ff.click('#pv-open');
  assert.equal(await ff.isVisible('.pv-fix-drafts-btn'), true);
  assert.match(await ff.text('.pv-fix-drafts'), /^2 /);
  await ff.click('.pv-fix-drafts-btn');
  assert.equal(await ff.isVisible('.pv-fix-drafts-btn'), false);
  const stored = JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
  assert.deepEqual(['r1', 'r3'].map((id) => stored.resolutions.items.find((r) => r.id === id).completion), ['done', 'done']);
  assert.equal(stored.resolutions.items.find((r) => r.id === 'r7').completion, 'draft');
  assert.match(await ff.run('return document.querySelector("#pv-preview .pv-page").textContent'), /Élection du président/);
});

test('an open PV preview still prints when another view is shown (top menu)', async () => {
  await load(longDossier());
  await ff.click('#pv-open');
  await ff.view('sauvegarde');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pv-nav-')), 'pv.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  const text = execFileSync('pdftotext', ['-layout', out, '-'], { encoding: 'utf8' });
  assert.match(text, /Résolution n°01/i);
  assert.doesNotMatch(text, /Exporter le dossier|Agenisator/);
});
