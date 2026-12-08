// French date/time entry must not depend on the browser locale: run in an en-US profile.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
let ff;

before(async () => {
  ff = await Firefox.launch({ locale: 'en-US' });
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});
after(async () => { await ff.quit(); });

const stored = () => ff.run('return JSON.parse(localStorage.getItem("agenisator.dossier"))');
const blur = (sel) => ff.run('document.querySelector(arguments[0]).blur()', [sel]);
// Replaces the visible text in one step (as a paste would), without an empty intermediate state.
const paste = (sel, text) => ff.run('const e = document.querySelector(arguments[0]); e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, arguments[1]); e.dispatchEvent(new Event("input", {bubbles: true}));', [sel, text]);
const shown = (sel) => ff.run('return nativeText(arguments[0])'.replace('nativeText(arguments[0])', 'Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(document.querySelector(arguments[0]))'), [sel]);

test('the browser really runs in en-US', async () => {
  assert.equal(await ff.run('return navigator.language'), 'en-US');
});

test('no native date or time input is left in the page', async () => {
  assert.equal(await ff.run('return document.querySelectorAll("input[type=date], input[type=time]").length'), 0);
});

test('05/12/2026 and 19h42 are stored as ISO and shown in French form', async () => {
  await ff.type('#meeting-date', '05/12/2026');
  await ff.type('#meeting-opening', '19h42');
  await blur('#meeting-opening');
  assert.equal((await stored()).meeting.date, '2026-12-05');
  assert.equal((await stored()).meeting.openingTime, '19:42');
  assert.equal(await shown('#meeting-opening'), '19:42');
  assert.equal(await shown('#meeting-date'), '05/12/2026');
  await ff.reload();
  assert.equal(await shown('#meeting-date'), '05/12/2026');
  assert.equal(await ff.value('#meeting-date'), '2026-12-05');
});

test('an invalid entry shows a message, is not saved and keeps the previous value', async () => {
  await paste('#meeting-date', '31/02/2026');
  await blur('#meeting-date');
  assert.match(await ff.text('#meeting-date + .dt-error'), /Date invalide/);
  assert.equal((await stored()).meeting.date, '2026-12-05');
  assert.equal(await shown('#meeting-date'), '05/12/2026');
  await ff.view('assemblee');
  await paste('#meeting-closing', '25h');
  await blur('#meeting-closing');
  assert.match(await ff.text('#meeting-closing + .dt-error'), /Heure invalide/);
  assert.equal((await stored()).meeting.closingTime, '');
});

test('« Maintenant » fills the session opening time; it stays editable; the convened time is separate', async () => {
  await ff.view('preparation');
  await ff.type('#meeting-opening', '18:00');
  await blur('#meeting-opening');
  await ff.click('#meeting-session-now');
  const s = (await stored()).meeting;
  assert.match(s.sessionOpenedAt, /^\d\d:\d\d$/);
  assert.equal(s.openingTime, '18:00');
  assert.equal(await shown('#meeting-session-opened'), s.sessionOpenedAt);
  await ff.type('#meeting-session-opened', '18h35');
  await blur('#meeting-session-opened');
  assert.equal((await stored()).meeting.sessionOpenedAt, '18:35');
});
