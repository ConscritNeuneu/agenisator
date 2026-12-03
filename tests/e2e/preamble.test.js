import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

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

const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const type = (sel, v) => ff.run('const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event("input", {bubbles:true}))', [sel, v]);
const toText = (pdf) => {
  const f = path.join(os.tmpdir(), `preamble-${process.pid}.pdf`);
  fs.writeFileSync(f, pdf);
  const t = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
  fs.unlinkSync(f);
  return t;
};

test('the context field is collapsed when empty, persists, prints in the agenda only and is optional', async () => {
  await ff.click('.res-insert-end .res-insert-resolution');
  await ff.click('.res-insert-end .res-insert-resolution');
  assert.equal(await ff.run('return document.querySelector(".res-preamble-box").open'), false);
  assert.match(await ff.text('.res-preamble-box summary'), /Contexte \(facultatif\)/);
  assert.match(await ff.text('.res-preamble-box .res-hint'), /non repris au procès-verbal/);
  await type('.res-title', 'Premier point');
  await type('.res-text', 'TEXTE-UN');
  await type('.res-preamble', 'CONTEXTE-UN rappel.');
  const s = await stored();
  assert.equal(s.resolutions.items[0].preamble, 'CONTEXTE-UN rappel.');
  assert.equal('preamble' in s.resolutions.items[1], false);
  await ff.run('document.querySelectorAll(".res-completion").forEach((c) => { c.value = "ready"; c.dispatchEvent(new Event("change", {bubbles:true})); })');
  await ff.reload();
  assert.equal(await ff.run('return document.querySelectorAll(".res-preamble-box")[0].open'), true);
  assert.equal(await ff.run('return document.querySelectorAll(".res-preamble-box")[1].open'), false);
  await ff.click('#agenda-open');
  assert.equal(await ff.run('return document.querySelectorAll(".agenda-preamble").length'), 1);
  const t = toText(await ff.printPdf());
  assert.match(t, /01 –\s+Premier point[\s\S]*CONTEXTE-UN rappel\.[\s\S]*Projet de résolution :\s*\n\s*TEXTE-UN/);
  await ff.click('#agenda-close');
  await ff.click('#pv-open');
  const pv = toText(await ff.printPdf());
  assert.doesNotMatch(pv, /CONTEXTE-UN/);
});
