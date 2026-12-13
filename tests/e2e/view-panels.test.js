import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-view-panels-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto('about:blank');
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear(); history.replaceState(null, "", location.pathname)');
  await ff.reload();
});

const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const CSV = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nAlpha;1;100\nBeta;2;200\n';
const visible = (sel) => ff.run('const e = document.querySelector(arguments[0]); return !!e && e.getClientRects().length > 0', [sel]);
const count = (sel) => ff.run('return document.querySelectorAll(arguments[0]).length', [sel]);

async function prepare() {
  const p = path.join(tmp, 'r.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  const d = await stored();
  d.resolutions = { nextId: 3, items: [
    { id: 'r1', title: 'Budget', text: 'Texte.', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null },
    { id: 'r2', title: 'Travaux', text: 'Texte.', rule: 'art25', keyId: null, recurrent: false, completion: 'draft', groupId: null, templateId: null },
  ] };
  d.attendance.events = [];
  d.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
}

test('preparation cards keep the working fields and hide voting tools and events', async () => {
  await prepare();
  await ff.view('preparation');
  for (const sel of ['.res-title', '.res-text', '.res-preamble-box', '.res-rule', '.res-completion', '.res-up', '.res-insert-resolution', '.res-insert-section']) {
    assert.equal(await visible(`#resolutions ${sel}`), true, `${sel} visible in preparation`);
  }
  assert.equal(await count('#resolutions .res-insert-event'), 0);
  assert.equal(await count('#resolutions .ballot-vote, #resolutions .ballot-summary, #resolutions .vote-open'), 0);
  assert.deepEqual(await ff.run(`return [...document.querySelector('#resolutions .res-completion').options].map((o) => o.value)`), ['draft', 'ready']);
  // The same card in the AG view is the full one.
  await ff.view('assemblee');
  assert.equal(await visible('#resolutions .res-insert-event'), true);
  assert.ok(await count('#resolutions li.resolution [class*="vote"], #resolutions li.resolution [class*="ballot"]') > 0, 'voting tools in AG view');
  assert.deepEqual(await ff.run(`return [...document.querySelector('#resolutions .res-completion').options].map((o) => o.value)`), ['draft', 'ready', 'done', 'dismissed']);
  // And back: the preparation card is trimmed again.
  await ff.view('preparation');
  assert.equal(await count('#resolutions .res-insert-event'), 0);
});

test('an event recorded in the AG view is not shown in the preparation view', async () => {
  await prepare();
  const d = await stored();
  d.attendance.events = [{ id: 'e1', type: 'arrival', beforeResolutionId: 'r2', time: '19:00', note: '', changes: [] }];
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.reload();
  await ff.view('preparation');
  assert.equal(await count('#resolutions .ev-item'), 0);
});

test('AG view: date, place and convened time are read-only; session opening and closing are editable', async () => {
  await ff.view('preparation');
  await ff.type('#meeting-date', '12/03/2027');
  await ff.type('#meeting-place', 'Salle');
  await ff.type('#meeting-opening', '19:00');
  assert.equal(await visible('#meeting-session-opened'), false);
  assert.equal(await visible('#meeting-closing'), false);
  await ff.view('assemblee');
  for (const id of ['meeting-date', 'meeting-place', 'meeting-opening']) {
    assert.equal(await ff.run('return document.getElementById(arguments[0]).readOnly', [id]), true, `${id} read-only`);
  }
  assert.equal(await ff.run('return document.getElementById("meeting-session-opened").readOnly'), false);
  assert.equal(await ff.run('return document.getElementById("meeting-closing").readOnly'), false);
  await ff.click('#meeting-session-now');
  await ff.type('#meeting-closing', '21:30');
  const d = await stored();
  assert.match(d.meeting.sessionOpenedAt, /^\d\d:\d\d$/);
  assert.equal(d.meeting.closingTime, '21:30');
  assert.equal(d.meeting.place, 'Salle');
  // Back in preparation the fields are editable again.
  await ff.view('preparation');
  for (const id of ['meeting-date', 'meeting-place', 'meeting-opening']) {
    assert.equal(await ff.run('return document.getElementById(arguments[0]).readOnly', [id]), false, `${id} editable`);
  }
});

test('Avant l\'AG shows no resolution cards', async () => {
  await prepare();
  await ff.view('avant-ag');
  assert.equal(await visible('#resolutions'), false);
  assert.equal(await visible('#resolutions li.resolution'), false);
});

test('« Marquer prête » moves a draft onto the agenda; the select moves it back (ticket 84)', async () => {
  await prepare();
  await ff.view('preparation');
  const cards = `#resolutions li.resolution`;
  // Only the draft card (r2) has the button.
  assert.equal(await count('#resolutions .res-mark-ready'), 1);
  const completions = async () => (await stored()).resolutions.items.map((r) => r.completion);
  assert.deepEqual(await completions(), ['ready', 'draft']);
  await ff.click('#resolutions .res-mark-ready');
  await wait();
  assert.deepEqual(await completions(), ['ready', 'ready']);
  assert.equal(await count('#resolutions .res-mark-ready'), 0);
  await ff.click('#agenda-open');
  assert.ok((await ff.run('return document.querySelector("#agenda-preview .agenda-page").textContent')).includes('Travaux'));
  await ff.click('#agenda-close');
  // The select still moves it back to draft; the button reappears.
  await ff.run(`const c = document.querySelectorAll('#resolutions .res-completion')[1]; c.value = 'draft'; c.dispatchEvent(new Event('change', {bubbles: true}));`);
  await wait();
  assert.deepEqual(await completions(), ['ready', 'draft']);
  assert.equal(await count('#resolutions .res-mark-ready'), 1);
  await ff.click('#agenda-open');
  assert.equal((await ff.run('return document.querySelector("#agenda-preview .agenda-page").textContent')).includes('Travaux'), false);
  await ff.click('#agenda-close');
  // Also in the AG view.
  await ff.view('assemblee');
  assert.equal(await count('#resolutions .res-mark-ready'), 1);
});
