// Ticket 117: long notification letters (one per co-owner) over several pages, printed to PDF.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { markDiscussed } from '../../src/ballots.js';
import { publishAgenda } from '../../src/publications.js';
import { openApp, dossier, fillerOf, save, pageCount, flatten } from './printouts-fixture.js';

let ff;
before(async () => { ff = await openApp(); });
after(async () => { await ff.quit(); });

// Many extra ballot-free information points make the letters run over several pages.
function longDossier() {
  const d = dossier(fillerOf(1));
  const extra = Array.from({ length: 45 }, (_, i) => ({ id: `r${40 + i}`, title: `Point d'information synthétique numéro ${i + 1} avec un intitulé assez long pour passer à la ligne dans le tableau`, text: 'Texte', rule: 'information', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null }));
  d.resolutions = { ...d.resolutions, nextId: 100, items: [...d.resolutions.items, ...extra] };
  // The letters follow the notified agenda: republish it with the extra points.
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-02-05', now: '2026-02-05T10:00:00Z', confirmReplace: true }).publications;
  return extra.reduce((acc, r) => markDiscussed(acc, r.id, { now: new Date(2026, 2, 10, 19, 5) }).dossier, d);
}

async function printAll(d, name) {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...d, revision: 1 })]);
  await ff.reload();
  await ff.view('apres-ag');
  await ff.click('.notification-print-all');
  const pdf = save(name, await ff.printPdf());
  return pdf;
}

const pageText = (pdf, p) => execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', pdf, '-'], { encoding: 'utf8' });

test('long notification letters: each holder starts on a new page, no blank page, blocks kept together', async () => {
  const d = longDossier();
  const pdf = await printAll(d, 'notification-long.pdf');
  const n = pageCount(pdf);
  const texts = Array.from({ length: n }, (_, i) => pageText(pdf, i + 1));
  texts.forEach((t, i) => assert.ok(t.replace(/\s+/g, '').length > 80, `page ${i + 1} is blank or almost`));
  // 12 letters, each starting on its own page with the sender block.
  const starts = texts.map((t, i) => (/^\s*Syndicat des copropriétaires/.test(t) ? i : -1)).filter((i) => i >= 0);
  assert.equal(starts.length, 12, 'one letter start per holder');
  assert.ok(n >= 12, `pages: ${n}`);
  starts.forEach((s, k) => assert.ok(k === 0 || s > starts[k - 1], 'letters start on distinct pages'));
  const ends = starts.map((s, k) => (k + 1 < starts.length ? starts[k + 1] : n) - 1);
  starts.forEach((s, k) => {
    const letter = texts.slice(s, ends[k] + 1);
    // The formal block's heading stays with its content (the list or the art. 42 text).
    letter.forEach((t, i) => {
      const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
      assert.doesNotMatch(lines.at(-1), /^Notification du procès-verbal$|^Vous avez la qualité|^Conformément à l'article 18|^loi du 10 juillet 1965 :$/, `holder ${k + 1}, page ${i + 1} ends on the formal block's lead-in: ${lines.at(-1)}`);
    });
    // The closing and the signature share the letter's last page.
    const last = letter.at(-1);
    assert.match(last, /Nous vous prions de croire/, `holder ${k + 1}: closing on the last page`);
    assert.match(last, /syndic\s*$/, `holder ${k + 1}: signature after the closing`);
  });
});
