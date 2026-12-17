import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';
import { tempFile } from './tmp.js';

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
  assert.match(text, /ORDRE DU JOUR\s*de l'assemblée générale ordinaire/);
  assert.match(text, /01 –\s+Budget brouillon/);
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

test('printed agenda layout: title, 01 – numbering, procedure under the title, labels, groups', async () => {
  const { execFileSync } = await import('node:child_process');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const mk = (i, extra = {}) => ({ id: `r${i}`, title: `Point ${i}`, text: `Texte du point ${i}.`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, ...extra });
  const items = [
    mk(1), mk(2, { rule: 'information' }),
    mk(3, { groupId: 'g1' }), mk(4, { groupId: 'g1' }), mk(5, { groupId: 'g1' }),
    mk(6, { groupId: 'g2' }), mk(7, { groupId: 'g2', rule: 'art25' }),
  ];
  await ff.click('.res-insert-end .res-insert-resolution');
  await ff.run(`
    const d = JSON.parse(localStorage.getItem('agenisator.dossier'));
    d.revision += 1;
    d.meeting.date = '2026-03-10'; d.meeting.place = 'SALLE-DU-LIEU';
    d.resolutions = { nextId: 8, items: ${JSON.stringify(items)}, groupTitles: { g1: 'Approbation des comptes' } };
    localStorage.setItem('agenisator.dossier', JSON.stringify(d));
  `);
  await ff.reload();
  const toText = (pdf) => {
    const f = tempFile('agenda.pdf');
    fs.writeFileSync(f, pdf);
    const t = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
    fs.unlinkSync(f);
    return t;
  };
  const check = (t) => {
    assert.match(t, /ORDRE DU JOUR/);
    assert.doesNotMatch(t, /SALLE-DU-LIEU/);
    assert.match(t, /01 –\s+Point 1\n\s*Condition de majorité de l'article 24\n[\s\S]*?Projet de résolution :\s*\n\s*Texte du point 1\./);
    assert.match(t, /02 –\s+Point 2\n\s*Point d'information sans vote\n\s*Texte du point 2\./);
    assert.doesNotMatch(t, /Projet de résolution :\s*\n\s*Texte du point 2/);
    assert.match(t, /03 –\s+Approbation des comptes\n\s*Condition de majorité de l'article 24\n\s*Projets de résolution :/);
    assert.match(t, /03-A –\s+Point 3[\s\S]*03-B –\s+Point 4[\s\S]*03-C –\s+Point 5/);
    assert.equal((t.match(/Condition de majorité de l'article 24/g) || []).length, 3); // 01, group 03 once, 04-A
    assert.match(t, /04 –\s+Point 6\n\s*Projets de résolution :\s*\n\s*04-A –\s+Point 6\n\s*Condition de majorité de l'article 24\n[\s\S]*04-B –\s+Point 7\n\s*Condition de majorité de l'article 25/);
  };
  await ff.click('#agenda-open');
  const live = toText(await ff.printPdf());
  check(live);
  assert.match(live, /ORDRE DU JOUR[\s\S]*01 –/);
  // The frozen edition prints with the same layout.
  await ff.click('#agenda-close');
  await ff.run(`const e = document.querySelector('.pub-date'); e.value = '2026-02-01'; e.dispatchEvent(new Event('input', {bubbles: true}));`);
  await ff.click('.pub-publish');
  await ff.click('.pub-print');
  check(toText(await ff.printPdf()));
});
