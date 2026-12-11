import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); });
beforeEach(async () => {
  await ff.goto('about:blank');
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear(); history.replaceState(null, "", location.pathname)');
  await ff.reload();
});

const setInput = (sel, v) => ff.run(`const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', {bubbles: true}));`);
const banner = async () => ff.run(`const b = document.getElementById('phase-banner'); return b.offsetParent === null ? null : [...b.querySelectorAll('p')].map((p) => p.textContent)`);
const badge = () => ff.run(`return [...document.querySelectorAll('#main-nav a[data-phase]')].map((a) => a.dataset.view + ':' + a.dataset.phase)`);

const NOT_NOTIFIED = ["L'ordre du jour n'a pas encore été notifié."];
const NOTIFIED = ["L'ordre du jour a été notifié le 01/02/2026 : une nouvelle publication remplacera l'ordre du jour notifié. Les liasses déjà imprimées ne correspondront plus."];
const STARTED = [...NOTIFIED, 'La séance est ouverte : ne modifiez la préparation que pour corriger une erreur.'];

async function publish() {
  await ff.view('preparation');
  await ff.click('.res-insert-end .res-insert-resolution');
  await setInput('.res-title', 'Budget');
  await ff.run(`const e = document.querySelector('.res-completion'); e.value = 'ready'; e.dispatchEvent(new Event('change', {bubbles: true}));`);
  await setInput('.pub-date', '2026-02-01');
  await ff.click('.pub-publish');
}

test('AG view warns before notification, only there, and nothing is disabled', async () => {
  await ff.view('assemblee');
  assert.deepEqual(await banner(), NOT_NOTIFIED);
  for (const v of ['preparation', 'avant-ag', 'immeuble', 'sauvegarde']) {
    await ff.view(v);
    assert.equal(await banner(), null, v);
  }
  await ff.view('assemblee');
  // The meeting type select is disabled in this view like the other read-only meeting details (ticket 77).
  assert.equal(await ff.run(`return document.querySelectorAll('#dossier-form :disabled:not(#meeting-type), #resolutions-section :disabled').length`), 0);
  await setInput('#meeting-place', 'Hall');
  assert.equal((await ff.run('return JSON.parse(localStorage.getItem("agenisator.dossier"))')).meeting.place, 'Hall');
});

test('preparation view warns after notification, adds the session note once opened, and clears when the phase changes', async () => {
  await ff.view('preparation');
  assert.equal(await banner(), null);
  assert.deepEqual(await badge(), ['preparation:Préparation']);
  await publish();
  assert.deepEqual(await banner(), NOTIFIED);
  const disabledCount = () => ff.run(`return document.querySelectorAll('#publication-section :disabled, #resolutions-section :disabled').length`);
  const baseline = await disabledCount(); // buttons such as « monter » on the first card are disabled regardless of the banner
  assert.deepEqual(await badge(), ['avant-ag:Notifié']);
  await ff.view('avant-ag');
  assert.equal(await banner(), null);
  await ff.view('assemblee');
  assert.equal(await banner(), null);
  await setInput('#meeting-session-opened', '18:35');
  assert.deepEqual(await badge(), ['assemblee:Séance ouverte']);
  await ff.view('preparation');
  assert.deepEqual(await banner(), STARTED);
  assert.equal(await disabledCount(), baseline);
  await ff.view('assemblee');
  await setInput('#meeting-session-opened', '');
  await ff.view('preparation');
  assert.deepEqual(await banner(), NOTIFIED);
});

test('the banner survives a reload', async () => {
  await publish();
  await ff.reload();
  assert.deepEqual(await banner(), NOTIFIED);
});
