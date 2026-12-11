// Ticket 57: Firefox ignores break-after: avoid, so shifting the filler length of the printouts
// dossier (printouts-fixture.js) moves every PV page boundary; no page may end on an orphan line.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, dossier, fillerOf, printDossier, lastLines } from './printouts-fixture.js';

let ff;
before(async () => { ff = await openApp(); });
after(async () => { await ff.quit(); });

test('PV pagination varied: no page ends on a band, council heading, candidate name or requirement line', async () => {
  const orphan = /^(RÉSOLUTION N°\d+|Sont élus :|Ne sont pas élus :|Ont réuni la majorité requise :|N'ont pas réuni la majorité requise :|Alice|Bob|Chloé|Dan|Majorité requise\b.*|\d{2}(-[A-Z])? – .*)$/;
  for (let repeat = 6; repeat <= 22; repeat++) {
    const last = lastLines(await printDossier(ff, dossier(fillerOf(repeat)), 'pv', `pv-filler-${repeat}.pdf`));
    last.forEach((l, i) => assert.doesNotMatch(l, orphan, `filler ${repeat}, PV page ${i + 1} ends with "${l}"`));
  }
});
