// Ticket 56: section headings are printed in capitals (BILAN DE LA COPROPRIÉTÉ, ORGANISATION,
// DIVERS); none may end an agenda page. The printouts dossier (printouts-fixture.js) has too few
// sections to hit a page boundary, so a heading is added before most items (PARTIE 3, PARTIE 4, ...),
// which makes a heading at the bottom of a page likely when unprotected.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { insertSection, updateSection } from '../../src/resolutions.js';
import { openApp, dossier, fillerOf, printDossier, lastLines } from './printouts-fixture.js';

let ff;
before(async () => { ff = await openApp(); });
after(async () => { await ff.quit(); });

function withSections(d) {
  for (let at = 3; at <= 22; at++) {
    const s = insertSection(d.resolutions, at, '');
    if (s.ok) d.resolutions = updateSection(s.list, s.id, `partie ${at}`);
  }
  return d;
}

test('agenda pagination varied: no page ends on a section heading', async () => {
  const section = /^(BILAN DE LA COPROPRIÉTÉ|ORGANISATION|DIVERS|PARTIE \d+)$/i;
  let ends = 0;
  for (let repeat = 4; repeat <= 24; repeat++) {
    const last = lastLines(await printDossier(ff, withSections(dossier(fillerOf(repeat))), 'agenda', `agenda-filler-${repeat}.pdf`));
    last.forEach((l, i) => { if (section.test(l)) ends++; assert.doesNotMatch(l, section, `filler ${repeat}, agenda page ${i + 1} ends with "${l}"`); });
  }
  assert.equal(ends, 0);
});
