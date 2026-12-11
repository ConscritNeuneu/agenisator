// Ticket 63: the « Réserves » and « Incidents » headings of the PV must stay with their first line,
// whatever the filler length of the printouts dossier (printouts-fixture.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, dossier, fillerOf, printDossier, lastLines } from './printouts-fixture.js';

let ff;
before(async () => { ff = await openApp(); });
after(async () => { await ff.quit(); });

test('PV pagination varied: no page ends on the Réserves or Incidents heading', async () => {
  const heading = /^(Réserves|Incidents)$/i;
  const withNotes = (d) => ({ ...d, minutes: { ...d.minutes, reservations: 'Réserve synthétique un.\nRéserve synthétique deux.', incidents: 'Incident synthétique un.\nIncident synthétique deux.' } });
  let ends = 0;
  for (let repeat = 6; repeat <= 24; repeat++) {
    const last = lastLines(await printDossier(ff, withNotes(dossier(fillerOf(repeat))), 'pv', `pv-notes-filler-${repeat}.pdf`));
    last.forEach((l, i) => { if (heading.test(l)) ends++; assert.doesNotMatch(l, heading, `filler ${repeat}, PV page ${i + 1} ends with "${l}"`); });
  }
  assert.equal(ends, 0);
});
