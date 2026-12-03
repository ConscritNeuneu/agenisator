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
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const raw = () => ff.run('return localStorage.getItem("agenisator.dossier")');

async function seed() {
  await ff.run(`
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); };
    set('building-name', 'Résidence Test'); set('meeting-date', '2026-03-10');
  `);
  await ff.click('.res-insert-end .res-insert-resolution');
  await ff.run(`const e = document.querySelectorAll('.res-title')[0]; e.value = 'Budget brouillon'; e.dispatchEvent(new Event('input', {bubbles: true}));
    const t = document.querySelectorAll('.res-text')[0]; t.value = '| a | b |\\n|---|---|\\n| 1 | 2 |'; t.dispatchEvent(new Event('input', {bubbles: true}));
    const c = document.querySelectorAll('.res-completion')[0]; c.value = 'ready'; c.dispatchEvent(new Event('change', {bubbles: true}));`);
  await ff.click('.res-insert-end .res-insert-resolution');
  await ff.run(`const e = document.querySelectorAll('.res-title')[1]; e.value = 'Brouillon caché'; e.dispatchEvent(new Event('input', {bubbles: true}));`);
}

test('opening the agenda preview omits drafts, shows tables and changes nothing', async () => {
  await seed();
  const before = await raw();
  await ff.click('#agenda-open');
  assert.equal(await ff.isVisible('#agenda-preview'), true);
  const text = await ff.run('return document.querySelector("#agenda-preview .agenda-page").textContent');
  assert.match(text, /Ordre du jour/);
  assert.match(text, /1\. Budget brouillon/);
  assert.equal(await ff.run('return document.querySelector(".agenda-page").textContent.includes("Brouillon caché")'), false);
  assert.equal(await ff.isVisible('.agenda-drafts-note'), true);
  assert.match(text, /10\/03\/2026/);
  assert.equal(await ff.run('return document.querySelectorAll("#agenda-preview .agenda-table td").length'), 2);
  assert.doesNotMatch(text, /pour|contre|résultat/i);
  assert.equal(await raw(), before);
  await ff.click('#agenda-close');
  assert.equal(await ff.isVisible('#agenda-preview'), false);
  assert.equal(await raw(), before);
});

test('long agenda prints to multi-page A4 PDF', async () => {
  await ff.run(`
    const rows = Array.from({length: 120}, (_, i) => '| Lot ' + i + ' | Montant ' + i + ' |').join('\\n');
    const items = [];
    for (let i = 0; i < 12; i++) items.push({ id: 'r' + (i + 1), title: 'Point ' + (i + 1), text: 'Texte du point ' + (i + 1) + '.\\n\\n' + (i === 2 ? '| Lot | Montant |\\n|---|---|\\n' + rows : ''), rule: i === 11 ? 'information' : 'art24', keyId: null, recurrent: false, completion: i % 2 ? 'draft' : 'ready', groupId: (i === 4 || i === 5) ? 'g1' : null });
    const d = JSON.parse(localStorage.getItem('agenisator.dossier')) ?? {};
    localStorage.clear();
    window.__items = items;
  `);
  await ff.click('.res-insert-end .res-insert-resolution');
  await ff.run(`
    const d = JSON.parse(localStorage.getItem('agenisator.dossier'));
    d.revision += 1;
    d.resolutions = { nextId: 13, items: window.__items };
    localStorage.setItem('agenisator.dossier', JSON.stringify(d));
  `);
  await ff.reload();
  await ff.click('#agenda-open');
  const pdf = await ff.printPdf();
  if (process.env.AGENDA_SAMPLE_PDF) (await import('node:fs')).writeFileSync(process.env.AGENDA_SAMPLE_PDF, pdf);
  // Cairo packs page objects in compressed streams: inflate every stream before searching.
  const { inflateSync } = await import('node:zlib');
  let s = pdf.toString('latin1');
  for (const m of pdf.toString('latin1').matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length;
    const end = pdf.indexOf('endstream', start);
    try { s += '\n' + inflateSync(pdf.subarray(start, end)).toString('latin1'); } catch { /* not deflate */ }
  }
  assert.ok(pdf.length > 1000);
  assert.match(s, /MediaBox\s*\[\s*0\s+0\s+59[56](\.\d+)?\s+84[12](\.\d+)?\s*\]/);
  const pages = (s.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  assert.ok(pages >= 3, `pages: ${pages}`);
});
