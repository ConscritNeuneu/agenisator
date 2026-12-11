// Ticket 62: a draft that starts with a table gets its « Projet de résolution : » label as a separate
// paragraph. Every draft here starts with a table, so the label must stay with the table and never
// end a page, whatever the filler length of the printouts dossier (printouts-fixture.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, dossier, fillerOf, printDossier, lastLines } from './printouts-fixture.js';

let ff;
before(async () => { ff = await openApp(); });
after(async () => { await ff.quit(); });

function withTables(d, filler) {
  const table = (n) => `| Poste | Montant |\n|---|---|\n${Array.from({ length: n }, (_, i) => `| Ligne ${i + 1} | ${i * 7 + 3} euros |`).join('\n')}`;
  d.resolutions.items = d.resolutions.items.map((r, i) => (r.rule === 'information' || r.completion === 'draft' ? r : { ...r, text: `${table(3 + (i % 5))}\n\n${filler}`, preamble: '' }));
  return d;
}

test('agenda pagination varied, drafts starting with a table: no page ends on a resolution label', async () => {
  const label = /^(Projets? de résolution :?|\d+(-[A-Z])? – .*)$/;
  // As before the split: the varied filler only reaches the items kept as built (information points
  // and drafts); the table texts always carry the default filler (fillerOf(14)).
  for (let repeat = 2; repeat <= 24; repeat++) {
    const last = lastLines(await printDossier(ff, withTables(dossier(fillerOf(repeat)), fillerOf(14)), 'agenda', `agenda-table-${repeat}.pdf`));
    last.forEach((l, i) => assert.doesNotMatch(l, label, `filler ${repeat}, agenda page ${i + 1} ends with "${l}"`));
  }
});
