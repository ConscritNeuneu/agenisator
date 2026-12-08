import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-ct-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const CSV = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nAlpha;1;100\nBeta;2;200\nGamma;3;300\n';
const setInput = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("input", {bubbles:true})); e.dispatchEvent(new Event("change", {bubbles:true}));', [sel, v]);

test('amended text turns a favourable form into a défaillant named in the PV; the form is kept', async () => {
  const p = path.join(tmp, 'r.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  await setInput('#meeting-date', '2026-09-08');
  await ff.click('.res-insert-end .res-insert-resolution');
  await setInput('.res-title', 'Budget');
  await setInput('.res-text', 'Texte notifié');
  await ff.run("const c = document.querySelector('.res-completion'); c.value = 'ready'; c.dispatchEvent(new Event('change', {bubbles: true}));");
  await setInput('.pub-date', '2026-08-01');
  await ff.click('.pub-publish');
  // Gamma (h3) sent a favourable form; Alpha and Beta are present.
  await setInput('.corr-holder', 'h3');
  await ff.click('.corr-add');
  await setInput('#corr-dialog .cm-channel', 'post');
  await setInput('#corr-dialog .cm-received', '2026-09-01');
  await setInput('#corr-dialog .cm-choice', 'pour');
  await ff.click('#corr-dialog .cm-save');
  const d0 = await stored();
  d0.attendance.entries = {
    h1: { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } },
    h2: { status: 'present', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } },
  };
  d0.resolutions.items[0].completion = 'ready';
  d0.revision += 1;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d0)]);
  await ff.reload();
  await setInput('.res-text', 'Texte amendé en séance');
  assert.match(await ff.text('.ct-body'), /[Tt]exte modifié/);
  await ff.click('.ct-amendment');
  assert.match(await ff.text('.ct-row[data-holder="h3"]'), /Assimilé à défaillant/);
  const rid = (await stored()).resolutions.items[0].id;
  await ff.click(`.ballot-row[data-resolution="${rid}"] .ballot-open`);
  await ff.click('#ballot-tout-pour');
  await ff.click('#ballot-record');
  const d = await stored();
  const e = d.ballots.items[0].entries.find((x) => x.holderId === 'h3');
  assert.equal(e.correspondence.treatment, 'defaillant');
  assert.equal(e.participating, false);
  assert.equal(d.correspondence.forms.length, 1);
  await ff.click('#pv-open');
  assert.match(await ff.text('#pv-preview'), /assimilés à défaillants.*Gamma \(300\)/);
});

test('a notified resolution moved back to draft is shown as removed, not unchanged', async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  const csv = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agn-')), 'registre.csv');
  fs.writeFileSync(csv, 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nDupont;1;100\nMartin;2;200\n');
  await ff.sendKeys('#register-file', csv);
  await wait();
  await ff.click('#register-confirm');
  await setInput('#meeting-date', '2026-09-08');
  await ff.click('.res-insert-end .res-insert-resolution');
  await setInput('.res-title', 'Budget');
  await ff.run("const c = document.querySelector('.res-completion'); c.value = 'ready'; c.dispatchEvent(new Event('change', {bubbles: true}));");
  await setInput('.pub-date', '2026-08-01');
  await ff.click('.pub-publish');
  await ff.click('.corr-add');
  await setInput('#corr-dialog .cm-channel', 'post');
  await setInput('#corr-dialog .cm-received', '2026-09-01');
  await setInput('#corr-dialog .cm-choice', 'pour');
  await ff.click('#corr-dialog .cm-save');
  await wait();
  assert.equal(await ff.run('return !!document.querySelector(".ct-notified .ct-removed")'), false);
  await ff.run("const c = document.querySelector('.res-completion'); c.value = 'draft'; c.dispatchEvent(new Event('change', {bubbles: true}));");
  await wait();
  assert.equal(await ff.run('return !!document.querySelector(".ct-notified .ct-removed")'), true);
  await ff.run("const c = document.querySelector('.res-completion'); c.value = 'dismissed'; c.dispatchEvent(new Event('change', {bubbles: true}));");
  await wait();
  assert.equal(await ff.run('return !!document.querySelector(".ct-notified .ct-dismissed")'), true);
  assert.equal(await ff.run('return !!document.querySelector(".ct-notified .ct-removed")'), false);
});
