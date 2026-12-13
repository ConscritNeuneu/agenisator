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

// Panels (by id) displayed in the current view.
const shown = () => ff.run(`return [...document.querySelectorAll('[data-views]')]
  .filter((e) => getComputedStyle(e).display !== 'none' && !e.hidden).map((e) => e.id).filter(Boolean)`);
const shownField = (id) => ff.run('const e = document.getElementById(arguments[0]); return e.offsetParent !== null', [id]);

const EXPECTED = {
  immeuble: ['building-name', 'building-address', 'building-preferred-place', 'building-preferred-host', 'register-file'],
  preparation: ['publication-section', 'meeting-date', 'meeting-place', 'meeting-host', 'meeting-accounting-year', 'meeting-budget-year', 'meeting-running-title', 'resolutions', 'resolution-models', 'agenda-open'],
  'avant-ag': ['correspondence-section', 'attendance-section'],
  assemblee: ['meeting-date', 'meeting-opening', 'attendance-section', 'correspondence-section', 'resolutions', 'pv-open'],
  'apres-ag': ['notification-section'],
  sauvegarde: ['export-button', 'import-file', 'reset-open'],
};
const NOT_EXPECTED = {
  immeuble: ['meeting-date', 'resolutions', 'attendance-section', 'export-button', 'pv-open'],
  preparation: ['building-name', 'register-file', 'attendance-section', 'correspondence-section', 'pv-open', 'export-button'],
  'avant-ag': ['building-name', 'meeting-date', 'resolutions', 'pv-open', 'publication-section', 'export-button'],
  assemblee: ['building-name', 'register-file', 'publication-section', 'resolution-models', 'agenda-open', 'export-button', 'reset-open'],
  'apres-ag': ['building-name', 'meeting-date', 'resolutions', 'attendance-section', 'pv-open', 'publication-section', 'export-button'],
  sauvegarde: ['building-name', 'meeting-date', 'resolutions', 'attendance-section', 'pv-open', 'publication-section'],
};

test('each menu entry shows the listed panels only', async () => {
  for (const view of Object.keys(EXPECTED)) {
    await ff.view(view);
    for (const id of EXPECTED[view]) assert.equal(await shownField(id), true, `${id} visible in ${view}`);
    for (const id of NOT_EXPECTED[view]) assert.equal(await shownField(id), false, `${id} hidden in ${view}`);
  }
});

test('default view is Préparation and the active entry carries aria-current', async () => {
  assert.equal(await ff.run('return location.hash'), '');
  assert.equal(await shownField('publication-section'), true);
  const current = () => ff.run(`return [...document.querySelectorAll('#main-nav a[aria-current]')].map((a) => a.textContent)`);
  assert.deepEqual(await current(), ['Préparation']);
  await ff.click('#main-nav a[href="#avant-ag"]');
  await ff.run('return 1');
  assert.deepEqual(await current(), ["Avant l'AG"]);
  assert.equal(await ff.run('return document.querySelectorAll("#main-nav a").length'), 6);
});

test('hash navigation and reload keep the view', async () => {
  await ff.click('#main-nav a[href="#assemblee"]');
  assert.equal(await ff.run('return location.hash'), '#assemblee');
  await ff.reload();
  assert.equal(await ff.run('return document.body.dataset.view'), 'assemblee');
  assert.equal(await shownField('pv-open'), true);
  assert.equal(await shownField('publication-section'), false);
  await ff.view('sauvegarde');
  await ff.reload();
  assert.equal(await shownField('export-button'), true);
});

test('typed values survive switching views (no DOM rebuild)', async () => {
  await ff.view('immeuble');
  await ff.type('#building-name', 'Résidence Test');
  await ff.view('sauvegarde');
  await ff.view('immeuble');
  assert.equal(await ff.value('#building-name'), 'Résidence Test');
});

test('save-problem banner and notices stay visible in every view', async () => {
  await ff.run(`const e = document.getElementById('notice'); e.textContent = 'x'; e.hidden = false;
    const s = document.getElementById('save-problem'); s.hidden = false;`);
  for (const view of Object.keys(EXPECTED)) {
    await ff.view(view);
    assert.equal(await shownField('notice'), true, `notice in ${view}`);
    assert.equal(await shownField('save-problem'), true, `banner in ${view}`);
  }
});

test('an open print preview stays open when its view is left and returns with it', async () => {
  await ff.click('#agenda-open');
  assert.equal(await ff.run('return document.body.dataset.printPreview'), 'agenda');
  await ff.view('avant-ag');
  assert.equal(await shownField('agenda-preview'), false);
  await ff.view('preparation');
  assert.equal(await shownField('agenda-preview'), true);
});
