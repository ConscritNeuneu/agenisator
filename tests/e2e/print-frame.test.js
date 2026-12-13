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


const TITLE = 'Assemblée générale ordinaire 2025 (10 mars 2026)';

// Prints the open preview and returns per-page words (pdftotext -bbox).
async function printedPages() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-')), 'p.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  const html = execFileSync('pdftotext', ['-bbox', out, '-'], { encoding: 'utf8' });
  return html.split('<page ').slice(1).map((chunk) => [...chunk.matchAll(/<word xMin="[\d.]+" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">([^<]*)<\/word>/g)]
    .map((m) => ({ yMin: Number(m[1]), yMax: Number(m[2]), text: m[3] })));
}

// Footer words sit in the last 8 mm of the printable area (A4 842 pt, 18 mm margin => y > 790 - 20).
function checkFrame(pages) {
  assert.ok(pages.length >= 3, `pages: ${pages.length}`);
  pages.forEach((words, i) => {
    const footer = words.filter((w) => w.yMin > 750);
    const body = words.filter((w) => w.yMin <= 750);
    assert.equal(footer.map((w) => w.text).join(' '), TITLE.replace(/&/g, '&amp;'), `footer on page ${i + 1}`);
    const footerTop = Math.min(...footer.map((w) => w.yMin));
    const bodyBottom = Math.max(...body.map((w) => w.yMax));
    // Blank paraphe band of at least 15 mm (about 42 pt) between the body and the footer.
    assert.ok(bodyBottom <= footerTop - 42, `page ${i + 1}: body ends at ${bodyBottom}, footer starts at ${footerTop}`);
  });
}

test('the long PV prints the running-title footer and a blank paraphe band on every page', async () => {
  await load(longDossier());
  await ff.click('#pv-open');
  checkFrame(await printedPages());
});

test('the long agenda prints the running-title footer and a blank paraphe band on every page', async () => {
  const d = longDossier();
  d.resolutions.items.forEach((r, i) => { r.text = `${r.text}\n\n${'Un paragraphe de texte synthétique. '.repeat(40)}`; });
  await load(d);
  await ff.click('#agenda-open');
  checkFrame(await printedPages());
});

test('a frozen edition prints the running-title footer on every page', async () => {
  const d = longDossier();
  d.resolutions.items.forEach((r) => { r.text = `${r.text}\n\n${'Un paragraphe de texte synthétique. '.repeat(40)}`; });
  await load(d);
  await ff.run(`const e = document.querySelector('.pub-date'); e.value = '2026-02-01'; e.dispatchEvent(new Event('input', {bubbles: true}));`);
  await ff.click('.pub-publish');
  await ff.click('.pub-print');
  assert.equal(await ff.run('return document.title'), TITLE);
  checkFrame(await printedPages());
});

test('a custom running title is used in the footer and the placeholder shows the default', async () => {
  const d = longDossier();
  await load(d);
  assert.equal(await ff.run('return document.getElementById("meeting-running-title").placeholder'), TITLE);
  await ff.type('#meeting-running-title', 'AG du bâtiment B');
  const stored = JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
  assert.equal(stored.meeting.runningTitle, 'AG du bâtiment B');
  await ff.click('#pv-open');
  assert.equal(await ff.run('return document.title'), 'AG du bâtiment B');
  const foot = await ff.run('return document.querySelector("#pv-preview .print-footer").textContent');
  assert.equal(foot, 'AG du bâtiment B');
});

test('document.title is the running title while a preview is open and is restored on close', async () => {
  await load(longDossier());
  const original = await ff.run('return document.title');
  await ff.click('#agenda-open');
  assert.equal(await ff.run('return document.title'), TITLE);
  await ff.click('#agenda-close');
  assert.equal(await ff.run('return document.title'), original);
  await ff.click('#pv-open');
  assert.equal(await ff.run('return document.title'), TITLE);
  await ff.click('#pv-close');
  assert.equal(await ff.run('return document.title'), original);
});

test('the page URL is "/" only between beforeprint and afterprint, and saving still works afterwards', async () => {
  await load(longDossier());
  const before = await ff.run('return location.href');
  await ff.run('window.dispatchEvent(new Event("beforeprint"))');
  const during = await ff.run('return location.pathname');
  assert.equal(during, '/');
  await ff.run('window.dispatchEvent(new Event("afterprint"))');
  assert.equal(await ff.run('return location.href'), before);
  await ff.type('#meeting-place', 'Cour intérieure');
  await ff.reload();
  assert.equal(await ff.value('#meeting-place'), 'Cour intérieure');
});

test('the previews carry the page-number help text', async () => {
  await load(longDossier());
  const help = await ff.run('return [...document.querySelectorAll(".print-help")].map((e) => e.textContent)');
  assert.equal(help.length, 2);
  for (const t of help) assert.match(t, /Imprimer les en-têtes et pieds de page.*print\.print_headerright/);
});
