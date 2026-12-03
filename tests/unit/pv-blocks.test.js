// Ticket 51: layout data of the PV model (bands, labels, information boxes, requirement wording).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMinutes } from '../../src/pv.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, startSecondRound, setChoice, confirmCollege, recordBallot, markDiscussed } from '../../src/ballots.js';
import { groupWithNext } from '../../src/resolutions.js';

const G = 'Tantièmes Généraux';
const L = 'Tantièmes Ascenseur';
const NOW = new Date(2026, 2, 10, 19, 5);
const res = (id, rule, o = {}) => ({ id, title: `Titre ${id}`, text: `Texte ${id}`, rule, keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });
function setup(resolutions) {
  const d = createEmptyDossier();
  d.register = { keys: [G, L], holders: [1, 2, 3].map((i) => ({ id: `h${i}`, name: `Copro ${i}`, lots: [], weights: { [G]: 1000, [L]: i < 3 ? 1000 : 0 } })) };
  d.resolutions = { nextId: resolutions.length + 1, items: resolutions };
  let a = createEmptyAttendance();
  for (const id of ['h1', 'h2', 'h3']) a = setEntry(a, id, { status: 'present' });
  d.attendance = a;
  return d;
}
function vote(d, id, round = 1, against = []) {
  let draft = (round === 1 ? startDraft(d, id) : startSecondRound(d, id)).draft;
  for (const e of draft.entries) draft = setChoice(draft, e.holderId, against.includes(e.holderId) ? 'contre' : 'pour');
  const r = recordBallot(d, confirmCollege(draft), { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}

test('requirement figures use thousands separators and a non-general key is named', () => {
  let d = setup([res('r1', 'art24'), res('r2', 'art25', { keyId: L }), res('r3', 'art26')]);
  for (const id of ['r1', 'r2', 'r3']) d = vote(d, id);
  const req = buildMinutes(d).items.map((i) => i.ballot.requirement.replace(/ /g, ' '));
  assert.equal(req[0], 'Majorité requise : 1 501 tantièmes (article 24)');
  assert.equal(req[1], 'Majorité requise : 1 001 tantièmes ascenseur (article 25)');
  assert.match(req[2], /^Majorité requise : 2 000 tantièmes et plus de la moitié des 3 copropriétaires, soit au moins 2 \(article 26\)$/);
});

test('one band per agenda number, zero-padded labels, group members and second round share the number', () => {
  let d = setup([res('r1', 'art24'), res('r2', 'art24'), res('r3', 'art24'), res('r4', 'art25')]);
  d.resolutions = groupWithNext(d.resolutions, 'r2').list;
  d = vote(d, 'r1'); d = vote(d, 'r2'); d = vote(d, 'r3');
  d = vote(d, 'r4', 1, ['h1', 'h2']); // 1000/3000 for art 25: eligible for art 25-1
  d = vote(d, 'r4', 2);
  const items = buildMinutes(d).items;
  assert.deepEqual(items.map((i) => [i.number, i.letter, i.printLabel, i.band]), [
    [1, null, '01', true], [2, 'A', '02-A', true], [2, 'B', '02-B', false], [3, null, '03', true], [3, null, '03', false],
  ]);
  assert.equal(items[4].roundHeading, 'Second vote (article 25-1)');
  assert.equal(items[3].roundHeading, null);
});

test('information boxes: singular per item, one plural box for a group made only of information items', () => {
  let d = setup([res('r1', 'information'), res('r2', 'information'), res('r3', 'information'), res('r4', 'art24'), res('r5', 'information')]);
  d.resolutions = groupWithNext(d.resolutions, 'r2').list;
  d.resolutions = groupWithNext(d.resolutions, 'r4').list;
  for (const id of ['r1', 'r2', 'r3', 'r5']) d = markDiscussed(d, id, { now: NOW }).dossier;
  d = vote(d, 'r4');
  const items = buildMinutes(d).items;
  assert.deepEqual(items.map((i) => [i.printLabel, i.infoBox ?? null]), [
    ['01', 'singular'], ['02-A', null], ['02-B', 'plural'], ['03-A', null], ['03-B', 'singular'],
  ]);
});

