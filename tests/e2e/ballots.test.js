import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-bal-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

async function waitFor(fn, what, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn()) return;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}
const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const CSV = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nAlpha;1;100\nBeta;2;200\nGamma;3;300\n';
const choose = (sel, value) => ff.run(
  'const s = document.querySelector(arguments[0]); s.value = arguments[1]; s.dispatchEvent(new Event("change", {bubbles:true}));', [sel, value]);

async function prepare() {
  const p = path.join(tmp, 'r.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  // seed resolutions and attendance directly, then reload
  const d = await stored();
  d.resolutions = { nextId: 3, items: [
    { id: 'r1', title: 'Comptes', text: 'Texte voté', rule: 'art24', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null },
    { id: 'r2', title: 'Rapport', text: 'Rapport du conseil', rule: 'information', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null },
  ] };
  d.attendance.entries = {
    h1: { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } },
    h2: { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } },
  };
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
}

test('vote dialog: tout pour, live calculation, cancel discards, record persists a snapshot', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  assert.match(await ff.text('#ballot-calc'), /pour : 0/);
  await ff.click('#ballot-tout-pour');
  assert.match(await ff.text('#ballot-calc'), /P = 300/);
  await choose('tr[data-holder="h2"] .ballot-choice', 'contre');
  assert.match(await ff.text('#ballot-calc'), /C = 200/);
  await ff.click('#ballot-cancel');
  await ff.click('#ballot-cancel-yes');
  assert.equal((await stored()).ballots.items.length, 0);
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  const d = await stored();
  assert.equal(d.ballots.items.length, 1);
  assert.equal(d.ballots.items[0].calculation.P, 300);
  assert.equal(d.ballots.items[0].outcome, 'adopted');
  assert.match(await ff.text('.ballot-row[data-resolution="r1"]'), /Adoptée/);
  assert.equal(await ff.isVisible('#vote-dialog[open]'), false);
});

test('information point marked discussed; register replacement clears ballots', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r2"] .info-discuss');
  await ff.click('#info-confirm');
  assert.equal((await stored()).ballots.items[0].kind, 'information');
  const p = path.join(tmp, 'r2.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  assert.equal((await stored()).ballots.items.length, 0);
});

test('passerelle: a failed art 25 round stays pending, second round recorded in the dialog, survives reload', async () => {
  await prepare();
  const d = await stored();
  d.resolutions.items[0].rule = 'art25';
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h1"] .ballot-choice', 'contre');
  await choose('tr[data-holder="h2"] .ballot-choice', 'pour');
  await ff.click('#ballot-record');
  assert.match(await ff.text('.ballot-row[data-resolution="r1"] .passerelle-state'), /Second vote en attente/);
  // skipping needs a reason
  await ff.click('.ballot-row[data-resolution="r1"] .passerelle-skip');
  assert.match(await ff.text('.ballot-row[data-resolution="r1"] .ballot-card-error'), /pourquoi/);
  await ff.click('.ballot-row[data-resolution="r1"] .passerelle-open');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  await wait();
  const b = (await stored()).ballots.items;
  assert.deepEqual(b.map((x) => x.round), [1, 2]);
  assert.equal(b[1].adopted, true);
  assert.equal(b[1].firstRoundId, b[0].id);
  await ff.reload();
  assert.match(await ff.text('.ballot-row[data-resolution="r1"] .passerelle-state'), /Second vote enregistré/);
});

test('an in-progress ballot survives a reload with the choices entered so far', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h1"] .ballot-choice', 'pour');
  assert.equal((await stored()).ballotDraft.draft.entries[0].choice, 'pour');
  await ff.reload();
  assert.equal(await ff.isVisible('#vote-dialog[open]'), true);
  assert.equal(await ff.value('tr[data-holder="h1"] .ballot-choice'), 'pour');
  await ff.click('#ballot-cancel');
  await ff.click('#ballot-cancel-yes');
  assert.equal((await stored()).ballotDraft, null);
  await ff.reload();
  assert.equal(await ff.isVisible('#vote-dialog[open]'), false);
});

test('opening the vote again is a revote: prefilled, needs a reason and an explicit operative choice, no duplicate', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h1"] .ballot-choice', 'pour');
  await choose('tr[data-holder="h2"] .ballot-choice', 'contre');
  await ff.click('#ballot-record');
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  assert.equal(await ff.value('tr[data-holder="h1"] .ballot-choice'), 'pour');
  assert.equal(await ff.value('tr[data-holder="h2"] .ballot-choice'), 'contre');
  await choose('tr[data-holder="h2"] .ballot-choice', 'pour');
  await ff.click('#ballot-record');
  assert.match(await ff.text('#ballot-error'), /motif|résultat retenu/i);
  await ff.type('#ballot-link-reason', 'Erreur de décompte');
  await ff.click('input[name="ballot-operative"][value="new"]');
  await ff.click('#ballot-record');
  const items = (await stored()).ballots.items;
  assert.equal(items.length, 2);
  assert.equal(items[0].operative, false);
  assert.equal(items[1].operative, true);
  assert.equal(items[1].linkedTo, items[0].id);
});

test('competition group is hidden when empty, chosen in advanced options, shared by id and kept after reload', async () => {
  await prepare();
  const card = (id, sel) => `.resolution[data-id="${id}"] ${sel}`;
  const pick = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("change", {bubbles:true}));', [sel, v]);
  assert.equal(await ff.run('return document.querySelector(arguments[0]).open', [card('r1', '.res-advanced')]), false);
  assert.equal(await ff.run('return !!document.querySelector(arguments[0] + " .res-competition-help p").textContent', [card('r1', '.res-advanced')]), true);
  await ff.run('document.querySelector(arguments[0]).open = true', [card('r1', '.res-advanced')]);
  await pick(card('r1', '.res-competition'), '__new');
  const id = (await stored()).resolutions.items[0].competitionId;
  assert.ok(id);
  await ff.run('document.querySelector(arguments[0]).open = true', [card('r2', '.res-advanced')]);
  await pick(card('r2', '.res-competition'), id);
  assert.equal((await stored()).resolutions.items[1].competitionId, id);
  assert.equal(await ff.isVisible(card('r1', '.res-competition-badge')), true);
  await ff.reload();
  assert.equal(await ff.value(card('r2', '.res-competition')), id);
  assert.equal(await ff.run('return document.querySelector(arguments[0]).open', [card('r2', '.res-advanced')]), true);
});

test('Escape closes the dialog but keeps the draft; Voter reopens it; a reload reopens it; backdrop dialog is modal', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  assert.match(await ff.text('#vote-dialog .app-dialog-title'), /Résolution 1.*Comptes/);
  assert.equal(await ff.run('return document.querySelector("#vote-dialog").matches(":modal")'), true);
  await choose('tr[data-holder="h1"] .ballot-choice', 'pour');
  await ff.sendKeys('#vote-dialog', '');
  await waitFor(async () => !(await ff.isVisible('#vote-dialog[open]')), 'dialog closed by Escape');
  assert.equal((await stored()).ballotDraft.draft.entries[0].choice, 'pour');
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  assert.equal(await ff.value('tr[data-holder="h1"] .ballot-choice'), 'pour');
  await ff.sendKeys('#vote-dialog', '');
  await waitFor(async () => !(await ff.isVisible('#vote-dialog[open]')), 'dialog closed again');
  await ff.reload();
  assert.equal(await ff.isVisible('#vote-dialog[open]'), true);
  assert.equal(await ff.value('tr[data-holder="h1"] .ballot-choice'), 'pour');
});

test('Annuler with choices asks first; keeping going leaves the draft; recording closes the dialog and shows the result on the card', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h1"] .ballot-choice', 'pour');
  await ff.click('#ballot-cancel');
  assert.equal(await ff.isVisible('#ballot-cancel-confirm'), true);
  await ff.click('#ballot-cancel-no');
  assert.equal(await ff.isVisible('#vote-dialog[open]'), true);
  assert.equal((await stored()).ballotDraft.draft.entries[0].choice, 'pour');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  assert.equal(await ff.isVisible('#vote-dialog[open]'), false);
  assert.equal((await stored()).ballotDraft, null);
  assert.match(await ff.text('.ballot-row[data-resolution="r1"] .ballot-recorded'), /Adoptée/);
  assert.equal(await ff.run('return document.querySelector(".ballot-row[data-resolution=r1] .ballot-open").textContent'), 'Revoter');
  await waitFor(async () => ff.run('return document.activeElement.classList.contains("ballot-open")'), 'focus back on the card button');
});

async function withKeptDraft() {
  await prepare();
  const d = await stored();
  d.resolutions.nextId = 4;
  d.resolutions.items.push({ id: 'r3', title: 'Budget', text: 'Texte budget', rule: 'art24', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null });
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h1"] .ballot-choice', 'pour');
  await ff.sendKeys('#vote-dialog', '');
  await waitFor(async () => !(await ff.isVisible('#vote-dialog[open]')), 'dialog closed');
  await ff.click('.ballot-row[data-resolution="r3"] .ballot-open');
  assert.match(await ff.text('#replace-text, .replace-text'), /Un vote en cours sur .*Comptes.* sera abandonné/);
}

test('opening another vote while a draft with choices is kept asks; « Reprendre » reopens the kept draft', async () => {
  await withKeptDraft();
  await ff.click('#replace-resume');
  assert.equal((await stored()).ballotDraft.draft.resolutionId, 'r1');
  assert.equal(await ff.value('tr[data-holder="h1"] .ballot-choice'), 'pour');
});

test('opening another vote while a draft with choices is kept: « Abandonner et ouvrir » replaces it; an empty kept draft is replaced silently', async () => {
  await withKeptDraft();
  await ff.click('#replace-go');
  assert.equal((await stored()).ballotDraft.draft.resolutionId, 'r3');
  assert.equal(await ff.isVisible('#ballot-panel'), true);
  assert.equal(await ff.value('tr[data-holder="h1"] .ballot-choice'), '');
  await ff.sendKeys('#vote-dialog', '');
  await waitFor(async () => !(await ff.isVisible('#vote-dialog[open]')), 'closed');
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  assert.equal(await ff.isVisible('#replace-panel'), false);
  assert.equal((await stored()).ballotDraft.draft.resolutionId, 'r1');
});

test('vote time: edit before recording, nudge, PV shows it, edit afterwards keeps counts, JSON keeps it', async () => {
  await prepare();
  const d0 = await stored();
  d0.meeting.sessionOpenedAt = '09:00'; d0.meeting.closingTime = '12:00'; d0.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d0)]);
  await ff.reload();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  assert.match(await ff.run('return document.querySelector("#ballot-time").value'), /^\d\d:\d\d$/);
  await choose('#ballot-time', '08:00');
  await ff.run('const t = document.querySelector("#ballot-time"); t.value = "08:00"; t.dispatchEvent(new Event("input", {bubbles:true}));');
  assert.equal(await ff.isVisible('#ballot-time-nudge'), true);
  await ff.run('const t = document.querySelector("#ballot-time"); t.value = "10:42"; t.dispatchEvent(new Event("input", {bubbles:true}));');
  assert.equal(await ff.isVisible('#ballot-time-nudge'), false);
  assert.equal((await stored()).ballotDraft.draft.time, '10:42');
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  let d = await stored();
  assert.equal(d.ballots.items[0].time, '10:42');
  await ff.click('#pv-open');
  assert.match(await ff.run('return document.querySelector("#pv-preview .pv-page").textContent'), /À 10 h 42/);
  await ff.click('#pv-close');
  // after the fact, from the manage mode
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-manage-open');
  await ff.run('const t = document.querySelector(".recorded-time"); t.value = "10:50"; t.dispatchEvent(new Event("input", {bubbles:true}));');
  await ff.click('.recorded-time-go');
  d = await stored();
  assert.equal(d.ballots.items[0].time, '10:50');
  assert.equal(d.ballots.items[0].calculation.P, 300);
  assert.equal(d.ballots.items[0].timeEdits.length, 1);
  await ff.click('.manage-close');
  // information point
  await ff.click('.ballot-row[data-resolution="r2"] .info-discuss');
  await ff.run('const t = document.querySelector("#info-time"); t.value = "11:15"; t.dispatchEvent(new Event("input", {bubbles:true}));');
  await ff.click('#info-confirm');
  assert.equal((await stored()).ballots.items[1].time, '11:15');
});

test('card shows the result lines from the snapshot (one contre, named), not for replaced ballots, unchanged by later attendance', async () => {
  await prepare();
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h1"] .ballot-choice', 'pour');
  await choose('tr[data-holder="h2"] .ballot-choice', 'contre');
  await ff.click('#ballot-record');
  const sel = '.ballot-row[data-resolution="r1"] .ballot-result';
  const before = await ff.text(sel);
  assert.match(before, /Vote POUR : 1 copropriétaire sur 3, représentant 100\/600 tantièmes\./);
  assert.match(before, /Vote CONTRE : 1 copropriétaire sur 3, représentant 200\/600 tantièmes : Beta \(200\)\./);
  assert.match(before, /Ne participe pas au vote : 1 copropriétaire sur 3, représentant 300\/600 tantièmes\./);
  assert.doesNotMatch(before, /S'abstien/);
  // later attendance change does not rewrite the card
  await choose('tr[data-holder="h2"] .att-status', 'absent');
  await wait();
  assert.equal(await ff.text(sel), before);
  // a revote replacing the first ballot: only the operative one shows the lines
  await ff.click('.ballot-row[data-resolution="r1"] .ballot-open');
  await choose('tr[data-holder="h1"] .ballot-choice', 'pour');
  await ff.type('#ballot-link-reason', 'Erreur de décompte');
  await ff.click('input[name="ballot-operative"][value="new"]');
  await ff.click('#ballot-record');
  const count = await ff.run('return document.querySelectorAll(arguments[0]).length', ['.ballot-row[data-resolution="r1"] .ballot-result']);
  assert.equal(count, 1);
});
