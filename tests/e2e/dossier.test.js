// Final verification: one complete synthetic dossier driven through the Firefox UI,
// then JSON restore and the printed agenda / minutes checked as PDF.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { tempDir } from './tmp.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = tempDir('agn-dossier-');
let ff;

before(async () => {
  ff = await Firefox.launch();
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});
after(async () => { await ff.quit(); });

const sleep = (ms) => ff.run('return new Promise(r => setTimeout(r, arguments[0]))', [ms]);
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const q = (sel, i = 0) => ff.run('return document.querySelectorAll(arguments[0])[arguments[1]] ? 1 : 0', [sel, i]);
async function waitFor(fn, what, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(50);
  }
}
const setInput = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("input", {bubbles:true})); e.dispatchEvent(new Event("change", {bubbles:true}));', [sel, v]);
const choose = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("change", {bubbles:true}));', [sel, v]);
const check = (sel) => ff.run('const c = document.querySelector(arguments[0]); if (!c.checked) c.click();', [sel]);
const res = (id, sel) => `.resolution[data-id="${id}"] ${sel}`;
const row = (id, sel) => `.ballot-row[data-resolution="${id}"] ${sel}`;
const pdfText = (file) => execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
// Words with their page and box, to check clipping and signature space.
function pdfWords(file) {
  const xml = execFileSync('pdftotext', ['-bbox', file, '-'], { encoding: 'utf8' });
  const words = [];
  let page = 0;
  for (const line of xml.split('\n')) {
    if (line.includes('<page ')) page++;
    const m = line.match(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*)<\/word>/);
    if (m) words.push({ page, x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], text: m[5] });
  }
  return words;
}
function assertInsidePage(file) {
  for (const w of pdfWords(file)) {
    assert.ok(w.x0 >= 20 && w.x1 <= 595.3 - 20 && w.y0 >= 20 && w.y1 <= 841.9 - 20, `word "${w.text}" outside the printable area on page ${w.page}: ${JSON.stringify(w)}`);
  }
}
const pdfInfo = (file) => execFileSync('pdfinfo', [file], { encoding: 'utf8' });

const csv = ['Nom du copropriétaire;Numéro des lots;Tantièmes Généraux',
  ...Array.from({ length: 12 }, (_, i) => `Copro ${i + 1};${i + 1};${50 * (i + 1)}`)].join('\n') + '\n';

async function vote(id, choices = {}) {
  await ff.click(row(id, '.ballot-open'));
  await waitFor(() => ff.isVisible('#vote-dialog[open]'), 'ballot panel');
  await ff.click('#ballot-tout-pour');
  for (const [h, c] of Object.entries(choices)) await choose(`tr[data-holder="${h}"] .ballot-choice`, c);
  await ff.click('#ballot-record');
  await waitFor(async () => !(await ff.isVisible('#vote-dialog[open]')), 'ballot panel closed');
}

let beforeRestore;
let pvText;

test('dossier workflow: register, resolutions, publication, correspondence, attendance, ballots', async () => {
  // Meeting details
  await setInput('#building-name', 'Résidence Exemple');
  await setInput('#building-address', '12 rue des Tests, 75000 Ville');
  await setInput('#meeting-date', '2026-09-08');
  await setInput('#meeting-place', 'Salle commune');
  await setInput('#meeting-host', 'Mme Hôte');
  await setInput('#meeting-opening', '18:30');
  await setInput('#meeting-closing', '21:15');
  await setInput('#meeting-accounting-year', '2025');
  await setInput('#meeting-budget-year', '2026');

  // Register: preview then confirm
  const file = path.join(tmp, 'registre.csv');
  fs.writeFileSync(file, csv);
  await ff.sendKeys('#register-file', file);
  await waitFor(() => ff.isVisible('#register-preview'), 'register preview');
  assert.equal((await stored()).register.holders.length, 0, 'nothing stored before confirmation');
  await ff.click('#register-confirm');
  const reg = (await stored()).register;
  assert.equal(reg.holders.length, 12);
  assert.equal(reg.holders.reduce((s, h) => s + h.weights['Tantièmes Généraux'], 0), 3900);

  // Resolutions: models, then keep only some as non-draft
  await ff.click('#generate-models');
  await waitFor(async () => (await stored()).resolutions.items.length === 14, 'models');
  const ready = { r1: 'ready', r5: 'ready', r6: 'ready', r7: 'ready', r10: 'ready', r11: 'ready', r13: 'ready', r14: 'ready' };
  for (const [id, c] of Object.entries(ready)) await choose(res(id, '.res-completion'), c);
  // r8 (third of the accounts group) stays a draft: the group is renumbered 2-A, 2-B.
  const rows = Array.from({ length: 60 }, (_, i) => `| Poste ${i + 1} | ${i * 10 + 5} € |`).join('\n');
  await setInput(res('r6', '.res-text'), `Tableau des comptes :\n\n| Poste | Montant |\n|---|---|\n${rows}\n\nFin du tableau.`);
  await setInput(res('r10', '.res-text'), 'Le budget prévisionnel est approuvé pour 120 000 euros.');
  await setInput(res('r1', '.res-title'), 'Élection du président de séance');
  const items = (await stored()).resolutions.items;
  assert.deepEqual(items.filter((r) => r.completion !== 'draft').map((r) => r.id), ['r1', 'r5', 'r6', 'r7', 'r10', 'r11', 'r13', 'r14']);

  // Publication of the notified agenda
  await setInput('.pub-date', '2026-08-01');
  await ff.click('.pub-publish');
  await waitFor(async () => (await stored()).publications.notified !== null, 'notified agenda');

  // Correspondence on the notified agenda: Copro 9 votes favourably on the budget
  await choose('.corr-holder', 'h9');
  await ff.click('.corr-add');
  await choose('#corr-dialog .cm-channel', 'post');
  await setInput('#corr-dialog .cm-received', '2026-09-02');
  await choose('#corr-dialog [data-resolution="r10"] .cm-choice', 'pour');
  await ff.click('#corr-dialog .cm-save');
  await waitFor(async () => (await stored()).correspondence.forms.length === 1, 'form');
  assert.equal('editionId' in (await stored()).correspondence.forms[0], false);

  // Text amended after the notification (not republished): the form is now an amendment question
  await setInput(res('r10', '.res-text'), 'Le budget prévisionnel est approuvé pour 135 000 euros.');

  // Attendance: Copro 1-6 present, 7 and 10 represented, 8 arrives later
  for (let i = 1; i <= 6; i++) await choose(`tr[data-holder="h${i}"] .att-status`, 'present');
  await choose('tr[data-holder="h7"] .att-status', 'represented');
  await choose('tr[data-holder="h7"] .att-proxy', 'h1');
  await choose('tr[data-holder="h10"] .att-status', 'represented');
  await choose('tr[data-holder="h10"] .att-proxy', 'h2');
  await setInput('#attendance-allocator', 'Mme Hôte');
  assert.match(await ff.text('#attendance-totals'), /Participants à l'ouverture : 8 copropriétaire\(s\) ; Tantièmes Généraux 1\u202f900/);

  // Ballots before the arrival
  await vote('r1');
  await ff.click(row('r5', '.info-discuss'));
  await ff.click('#info-confirm');
  await waitFor(async () => (await stored()).ballots.items.length === 2, 'information');
  await vote('r6');
  await vote('r7', { h4: 'contre', h5: 'contre', h6: 'contre', h7: 'contre', h2: 'contre', h10: 'contre', h1: 'contre' });
  { const b = (await stored()).ballots.items[3]; assert.equal(b.adopted, false, JSON.stringify([b.resolutionId, b.calculation, b.entries.map((e) => [e.holderId, e.choice, e.participating])])); }

  // Correction on r6, override on r7 (interface-only flag)
  const dlg = (sel) => `#vote-dialog ${sel}`;
  await ff.click(row('r6', '.ballot-manage-open'));
  await ff.run('document.querySelector("#vote-dialog .ballot-tools").open = true');
  await setInput(dlg('.tool-reason'), 'Erreur de saisie');
  await choose(dlg('.tool-choice[data-holder="h3"]'), 'abstention');
  await ff.click(dlg('.tool-correct-go'));
  await waitFor(async () => (await stored()).ballots.items[2].revisions?.length === 1, 'correction');
  await ff.click(dlg('.manage-close'));
  await ff.click(row('r7', '.ballot-manage-open'));
  await ff.run('document.querySelector("#vote-dialog .ballot-tools").open = true');
  await setInput(dlg('.tool-reason'), 'Décision de séance MOTIF-INTERNE');
  await ff.click(dlg('.tool-override-go'));
  await waitFor(async () => (await stored()).ballots.items[3].override, 'override');
  assert.equal((await stored()).ballots.items[3].adopted, true);
  await ff.click(dlg('.manage-close'));

  // Arrival of Copro 8
  await ff.click('.res-insert-row[data-before="r10"] .res-insert-event');
  await choose('.ev-kind', 'arrival');
  await choose('.ev-subject', 'holder:h8');
  await ff.run('document.querySelector(".ev-time").value = "19:40"');
  await ff.click('.ev-propose');
  await ff.click('.ev-confirm');
  await waitFor(async () => (await stored()).attendance.events.length === 1, 'arrival event');

  // Amendment qualification: Copro 9's favourable form becomes défaillant on the budget
  await choose('.ct-resolution', 'r10');
  await waitFor(() => q('.ct-amendment'), 'amendment prompt');
  await ff.click('.ct-amendment');
  await waitFor(async () => /Assimilé à défaillant/.test(await ff.text('.ct-row[data-holder="h9"]')), 'défaillant');
  await vote('r10');
  const budget = (await stored()).ballots.items.at(-1).entries.find((e) => e.holderId === 'h9');
  assert.equal(budget.correspondence.treatment, 'defaillant');

  // No decision on r11
  await ff.click(row('r11', '.ballot-manage-open'));
  await ff.run('document.querySelector("#vote-dialog .nodecision-tools").open = true');
  await setInput(dlg('.nodecision-reason'), 'Reportée à une prochaine assemblée');
  await ff.click(dlg('.nodecision-go'));
  await waitFor(async () => (await stored()).ballots.items.some((b) => b.kind === 'no-decision'), 'no decision');
  await ff.click(dlg('.manage-close'));

  // Passerelle: art 25 fails (P = 2300 - 350 - 500 = 1450 < 1950) but reaches a third
  await vote('r13', { h7: 'contre', h10: 'contre' });
  await waitFor(async () => /Second vote en attente/.test(await ff.text(row('r13', '.passerelle-state'))), 'passerelle pending');
  await ff.click(row('r13', '.passerelle-open'));
  await waitFor(() => ff.isVisible('#vote-dialog[open]'), 'second round panel');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  await waitFor(async () => (await stored()).ballots.items.filter((b) => b.resolutionId === 'r13').length === 2, 'second round');

  // Council election: two candidates, one seat
  await ff.type('.council-new-name', 'Alice Exemple');
  await ff.click('.council-add');
  await ff.type('.council-new-name', 'Bob Exemple');
  await ff.click('.council-add');
  await waitFor(async () => (await stored()).council.candidates.length === 2, 'candidates');
  await ff.click('.council-list tr[data-candidate="c1"] .council-vote');
  await waitFor(() => ff.isVisible('#vote-dialog[open]'), 'candidate ballot');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  await waitFor(async () => (await stored()).ballots.items.some((b) => b.candidateName === 'Alice Exemple'), 'Alice ballot');
  await ff.click('.council-list tr[data-candidate="c2"] .council-vote');
  await waitFor(() => ff.isVisible('#vote-dialog[open]'), 'candidate ballot');
  await ff.click('#ballot-tout-pour');
  for (const h of ['h4', 'h5', 'h6', 'h7', 'h10']) await choose(`tr[data-holder="${h}"] .ballot-choice`, 'contre');
  await ff.click('#ballot-record');
  await waitFor(async () => (await stored()).ballots.items.some((b) => b.candidateName === 'Bob Exemple'), 'Bob ballot');
  await setInput('.council-seats', '1');
  await check('.council-review-rows tr[data-candidate="c1"] .council-elected');
  await check('.council-confirm');
  await ff.click('.council-record-review');
  await waitFor(async () => (await stored()).ballots.items.some((b) => b.kind === 'council-review'), 'council review');

  // Revote of the president election: opening the vote again is prefilled and recorded as a linked ballot
  await ff.click(row('r1', '.ballot-open'));
  await waitFor(() => ff.isVisible('#vote-dialog[open]'), 'revote panel');
  assert.equal(await ff.value('tr[data-holder="h1"] .ballot-choice'), 'pour', 'earlier choices prefilled');
  await ff.click('#ballot-tout-pour'); // the holder who arrived since has no earlier choice
  await ff.type('#ballot-link-reason', 'Décompte à refaire');
  await ff.click('input[name="ballot-operative"][value="new"]');
  await ff.click('#ballot-record');
  await waitFor(async () => (await stored()).ballots.items.filter((b) => b.resolutionId === 'r1').length === 2, 'revote ' + await ff.text('#ballot-error'));
  { const [old, now] = (await stored()).ballots.items.filter((b) => b.resolutionId === 'r1'); assert.equal(old.operative, false); assert.equal(now.operative, true); assert.equal(now.linkedTo, old.id); }
  // Competition marker set in the resolution settings
  await ff.run('document.querySelector(arguments[0]).open = true', [res('r13', '.res-advanced')]);
  await setInput(res('r13', '.res-competition'), '__new');
  assert.equal((await stored()).resolutions.items.find((r) => r.id === 'r13').competitionId, 'devis-1');

  // Minutes
  await setInput('#pv-president', 'Mme Présidente');
  await setInput('#pv-scrutateur1', 'M. Premier');
  await setInput('#pv-scrutateur2', 'Mme Seconde');
  await setInput('#pv-syndic', 'M. Syndic');
  await setInput('#pv-incidents', 'Coupure de courant de dix minutes.');
  await sleep(200);
});

test('JSON export then restore into an empty browser state preserves the dossier and the minutes', async () => {
  const d = await stored();
  beforeRestore = d;
  await ff.run('window.__blob = null; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };');
  await ff.click('#export-button');
  const json = await waitFor(() => ff.run('return window.__blob ? window.__blob.text() : null'), 'export');
  assert.deepEqual(JSON.parse(json), d);
  await ff.click('#pv-open');
  const before = await ff.text('#pv-preview');
  await ff.click('#pv-close');

  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  assert.equal((await stored()), null);
  const f = path.join(tmp, 'backup.json');
  fs.writeFileSync(f, json);
  await ff.sendKeys('#import-file', f);
  await waitFor(() => ff.isVisible('#import-preview'), 'import preview');
  await ff.click('#import-confirm');
  await waitFor(async () => (await stored()).register.holders.length === 12, 'restore');
  const after = await stored();
  assert.deepEqual({ ...after, revision: 0 }, { ...d, revision: 0 });
  await ff.reload();
  await ff.click('#pv-open');
  assert.equal(await ff.text('#pv-preview'), before);
  await ff.click('#pv-close');
  assert.equal(after.ballots.items.filter((b) => b.resolutionId === 'r13').map((b) => b.round).join(), '1,2');
  assert.equal(after.attendance.events[0].kind, 'arrival');
  assert.equal(after.minutes.roles.president, 'Mme Présidente');
  assert.equal(after.meeting.date, '2026-09-08');
  assert.equal(after.correspondence.forms.length, 1);
  assert.ok(Object.keys(after.correspondence.amendments).length >= 1);
});

test('printed agenda and minutes: A4, totals, no votes in the agenda, no override flag in the minutes', async () => {
  const outDir = process.env.FINAL_PDF_DIR ?? tmp;
  // Agenda (frozen notified snapshot), printed from its view
  await ff.view('preparation');
  await ff.run('document.querySelectorAll(".pub-print")[document.querySelectorAll(".pub-print").length - 1].click()');
  const agendaPdf = path.join(outDir, 'final-agenda.pdf');
  fs.writeFileSync(agendaPdf, await ff.printPdf());
  await ff.click('#agenda-close');
  const at = pdfText(agendaPdf);
  assert.match(pdfInfo(agendaPdf), /Page size:\s+59[56] x 84[12] pts \(A4\)/);
  assert.ok(Number(pdfInfo(agendaPdf).match(/Pages:\s+(\d+)/)[1]) >= 2, 'agenda spans pages');
  assertInsidePage(agendaPdf);
  assert.match(at, /Poste 1\b/);
  assert.match(at, /Poste 60\b/);
  assert.match(at, /Fin du tableau/);
  assert.match(at, /120 000 euros/);
  assert.doesNotMatch(at, /135 000 euros/);
  assert.doesNotMatch(at, /Pour|Contre|Abstention|Adoptée|Rejetée|MOTIF-INTERNE/);
  // drafts are left out of the agenda: the accounts group (r8 is a draft) is 3-A and 3-B
  assert.match(at, /\b03-A –/);
  assert.match(at, /\b03-B –/);
  assert.doesNotMatch(at, /3-C/);

  // Minutes
  await ff.click('#pv-open');
  const pvPdf = path.join(outDir, 'final-pv.pdf');
  fs.writeFileSync(pvPdf, await ff.printPdf());
  await ff.click('#pv-close');
  pvText = pdfText(pvPdf);
  assert.match(pdfInfo(pvPdf), /Page size:\s+59[56] x 84[12] pts \(A4\)/);
  assert.ok(Number(pdfInfo(pvPdf).match(/Pages:\s+(\d+)/)[1]) >= 4, 'PV spans pages');
  for (const re of [/Poste 1\b/, /Poste 60\b/, /n'ayant pas fait l'objet d'un vote/, /Arrivée de Copro 8/, /Second vote|seconde|deuxième/i, /Sont élus :/, /Alice Exemple/, /Bob Exemple/, /sans décision|Reportée à une prochaine/i, /défaillants?/, /Coupure de courant/, /Le président/, /Les Scrutateurs/, /Le secrétaire/]) {
    assert.match(pvText, re);
  }
  assert.doesNotMatch(pvText, /MOTIF-INTERNE|forcé|Résultat forcé|Erreur de saisie/);
  assert.doesNotMatch(pvText, /Brouillon|Élection du premier scrutateur|Cotisation au fonds de travaux|Répartition des comptes/);
  assertInsidePage(pvPdf);
  // No page ends on a lone resolution heading.
  const nPages = Number(pdfInfo(pvPdf).match(/Pages:\s+(\d+)/)[1]);
  for (let p = 1; p <= nPages; p++) {
    const lines = execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', pvPdf, '-'], { encoding: 'utf8' }).split('\n').filter((l) => l.trim());
    assert.doesNotMatch(lines.at(-1), /^\s*Résolution n°\d+\s*$/i, `page ${p} ends with a heading`);
  }
  // Usable signature space: a blank band of at least 50 pt (about 1.8 cm) under each name, above the next title.
  const w = pdfWords(pvPdf);
  const name = w.findLast((x) => x.text === 'Présidente');
  const next = w.findLast((x) => x.text === 'Important' && x.page === name.page);
  assert.ok(next && next.y0 - name.y1 >= 50, `signature space too small: ${next && next.y0 - name.y1}pt`);
});
