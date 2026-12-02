import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMinutes } from '../../src/pv.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, startSecondRound, startRevote, setChoice, setParticipation, recordBallot, confirmCollege } from '../../src/ballots.js';
import { recordLinkedBallot } from '../../src/corrections.js';
import { addCandidate } from '../../src/council.js';

const KEYS = ['Tantièmes Généraux'];
const NOW = new Date(2026, 2, 10, 19, 5);
const res = (id, rule, o = {}) => ({ id, title: `Titre ${id}`, text: `Texte ${id}`, rule, keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });
function setup(resolutions) {
  const d = createEmptyDossier();
  d.register = { keys: KEYS, holders: [100, 100, 100, 100, 100].map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [], weights: { [KEYS[0]]: w } })) };
  d.resolutions = { nextId: resolutions.length + 1, items: resolutions };
  let a = createEmptyAttendance();
  for (let i = 1; i <= 5; i++) a = setEntry(a, `h${i}`, { status: 'present' });
  d.attendance = a;
  return d;
}
// pours = number of "pour" votes (rest contre); absent holders do not take part.
function fill(draft, pours, absent = []) {
  draft.entries.forEach((e, i) => {
    draft = absent.includes(e.holderId) ? setParticipation(draft, e.holderId, false) : setChoice(draft, e.holderId, i < pours ? 'pour' : 'contre');
  });
  return confirmCollege(draft);
}
function record(d, started, pours, absent) {
  assert.equal(started.ok, true, started.error);
  const r = recordBallot(d, fill(started.draft, pours, absent), { now: NOW, linked: Boolean(started.draft.revote || started.draft.replaces) });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}
const vote = (d, id, pours, opts) => record(d, startDraft(d, id, opts), pours);
function revote(d, ballotId, pours, absent) {
  const started = startRevote(d, ballotId);
  assert.equal(started.ok, true, started.error);
  const r = recordLinkedBallot(d, fill(started.draft, pours, absent), { linkedTo: ballotId, operative: 'new', reason: 'Nouveau vote' }, { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}
const operative = (d, resolutionId) => d.ballots.items.filter((b) => b.resolutionId === resolutionId && b.operative !== false);

test('revoting resolution 1 after resolution 3 still prints 1, 2, 3 with the revote figures only', () => {
  let d = setup([res('r1', 'art24'), res('r2', 'art24'), res('r3', 'art24')]);
  d = vote(d, 'r1', 5); d = vote(d, 'r2', 5); d = vote(d, 'r3', 5);
  const first = d.ballots.items.find((b) => b.resolutionId === 'r1');
  d = revote(d, first.id, 3);
  assert.equal(d.ballots.items.filter((b) => b.resolutionId === 'r1').length, 2);
  const items = buildMinutes(d).items;
  assert.deepEqual(items.map((i) => i.label), ['1', '2', '3']);
  assert.equal(items[0].ballot.pour.weight, 300);
  assert.equal(items[0].ballot.contre.weight, 200);
  assert.equal(items.filter((i) => i.resolutionId === 'r1').length, 1);
});

test('a revoted second round stays in agenda order', () => {
  let d = setup([res('r1', 'art25'), res('r2', 'art24')]);
  d = vote(d, 'r1', 2);               // 200 of 500: below art. 25, above a third
  d = record(d, startSecondRound(d, 'r1'), 2);
  d = vote(d, 'r2', 5);
  const second = operative(d, 'r1').find((b) => b.round === 2);
  d = revote(d, second.id, 4);
  const items = buildMinutes(d).items;
  assert.deepEqual(items.map((i) => [i.label, i.round]), [['1', 1], ['1', 2], ['2', 1]]);
  assert.equal(items[1].ballot.pour.weight, 400);
});

test('a revoted council candidate ballot stays under its resolution, candidates in recorded order', () => {
  let d = setup([res('r1', 'art25', { templateId: 'conseil-syndical' }), res('r2', 'art24')]);
  let c = d.council;
  const ids = [];
  for (const n of ['Alice', 'Bob']) { const r = addCandidate(c, d.register, { name: n }); c = r.council; ids.push(r.candidate.id); }
  d = { ...d, council: c };
  d = vote(d, 'r1', 5, { candidateId: ids[0] });
  d = vote(d, 'r1', 5, { candidateId: ids[1] });
  d = vote(d, 'r2', 5);
  const alice = operative(d, 'r1').find((b) => b.candidateId === ids[0]);
  d = revote(d, alice.id, 1);
  const items = buildMinutes(d).items;
  assert.deepEqual(items.map((i) => i.label), ['1', '2']);
  assert.deepEqual(items[0].council.candidates.map((x) => x.name), ['Bob', 'Alice']);
  assert.equal(items[0].council.candidates[1].ballot.pour.weight, 100);
});
