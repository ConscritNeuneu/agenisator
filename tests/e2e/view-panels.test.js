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

test('AG view: date, place, convened time and host are read-only; session opening and closing are editable', async () => {
  await ff.view('preparation');
  await ff.type('#meeting-date', '12/03/2027');
  await ff.type('#meeting-place', 'Salle');
  await ff.type('#meeting-opening', '19:00');
  await ff.type('#meeting-host', 'Mme Hôte');
  assert.equal(await visible('#meeting-session-opened'), false);
  assert.equal(await visible('#meeting-closing'), false);
  await ff.view('assemblee');
  for (const id of ['meeting-date', 'meeting-place', 'meeting-opening', 'meeting-host']) {
    assert.equal(await ff.run('return document.getElementById(arguments[0]).readOnly', [id]), true, `${id} read-only`);
  }
  assert.equal(await ff.run('return document.getElementById("meeting-host").value'), 'Mme Hôte');
  assert.equal(await ff.run('return document.getElementById("meeting-session-opened").readOnly'), false);
  assert.equal(await ff.run('return document.getElementById("meeting-closing").readOnly'), false);
  // Locked fields are grey like the disabled select, with readable text; editable ones stay white (ticket 118).
  const bg = (id) => ff.run('return getComputedStyle(document.getElementById(arguments[0])).backgroundColor', [id]);
  const greyBg = await bg('meeting-type'); // disabled in this view
  assert.equal(await ff.run('return document.getElementById("meeting-type").disabled'), true);
  const whiteBg = await bg('meeting-session-opened');
  assert.notEqual(greyBg, whiteBg);
  for (const id of ['meeting-date', 'meeting-place', 'meeting-opening', 'meeting-host']) assert.equal(await bg(id), greyBg, `${id} grey`);
  for (const id of ['meeting-session-opened', 'meeting-closing']) assert.equal(await bg(id), whiteBg, `${id} white`);
  const ratio = await ff.run(`const lum = (c) => { const v = c.match(/\\d+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    return ['meeting-date', 'meeting-place', 'meeting-opening', 'meeting-host'].map((id) => { const s = getComputedStyle(document.getElementById(id)); const a = lum(s.color), b = lum(s.backgroundColor); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); });`);
  for (const r of ratio) assert.ok(r >= 4.5, `contrast ${r}`);
  // Keyboard focus outline stays visible on a locked field.
  await ff.run('document.getElementById("meeting-place").focus()');
  assert.equal(await ff.run('const s = getComputedStyle(document.getElementById("meeting-place")); return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2'), true);
  await ff.click('#meeting-session-now');
  await ff.type('#meeting-closing', '21:30');
  const d = await stored();
  assert.match(d.meeting.sessionOpenedAt, /^\d\d:\d\d$/);
  assert.equal(d.meeting.closingTime, '21:30');
  assert.equal(d.meeting.place, 'Salle');
  // Back in preparation the fields are editable again; a host changed there now reaches the AG view and the stored dossier read by the PV.
  await ff.view('preparation');
  for (const id of ['meeting-date', 'meeting-place', 'meeting-opening', 'meeting-host']) {
    assert.equal(await ff.run('return document.getElementById(arguments[0]).readOnly', [id]), false, `${id} editable`);
  }
  assert.equal(await bg('meeting-place'), whiteBg);
  assert.equal(await bg('meeting-date'), whiteBg);
  assert.equal(await bg('meeting-opening'), whiteBg);
  assert.equal(await bg('meeting-host'), whiteBg);
  await ff.type('#meeting-host', 'M. Remplaçant');
  assert.equal((await stored()).meeting.host, 'M. Remplaçant');
  await ff.view('assemblee');
  assert.equal(await ff.run('return document.getElementById("meeting-host").value'), 'M. Remplaçant');
  await ff.click('#pv-open');
  assert.match(await ff.run('return document.querySelector("#pv-preview .pv-page").textContent'), /chez M\. Remplaçant/);
  await ff.click('#pv-close');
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
