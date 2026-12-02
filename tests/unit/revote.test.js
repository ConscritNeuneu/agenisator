import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startDraft, startSecondRound, startRevote, setChoice, setParticipation, recordBallot, confirmCollege } from '../../src/ballots.js';
import { recordLinkedBallot, correctBallot } from '../../src/corrections.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { buildMinutes } from '../../src/pv.js';
import { addCandidate } from '../../src/council.js';
import { passerelleStatus } from '../../src/passerelle.js';

const KEYS = ['Tantièmes Généraux'];
const NOW = new Date(2026, 11, 2, 14, 35);
const res = (id, rule, extra = {}) => ({
  id, title: `Titre ${id}`, text: `Texte ${id}`, rule, keyId: null, recurrent: false, completion: 'ready',
  groupId: null, templateId: null, competitionId: null, ...extra,
});
function setup(weights, resolutions) {
  const d = createEmptyDossier();
  d.register = { keys: KEYS, holders: weights.map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w } })) };
  d.resolutions = { nextId: resolutions.length + 1, items: resolutions };
  let a = createEmptyAttendance();
  for (let i = 1; i <= weights.length; i++) a = setEntry(a, `h${i}`, { status: 'present' });
  d.attendance = a;
  return d;
}
function fill(draft, choices) {
  let out = draft;
  for (const e of out.entries) if (e.participating) out = setChoice(out, e.holderId, choices[e.holderId] ?? 'abstention');
  return out;
}
function vote(d, rid, choices, { second = false, candidateId = null } = {}) {
  const s = second ? startSecondRound(d, rid, { candidateId }) : startDraft(d, rid, { candidateId });
  assert.equal(s.ok, true, s.error);
  const r = recordBallot(d, confirmCollege(fill(s.draft, choices)), { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r;
}

test('an unlinked second ballot for the same round is refused: a revote must be linked', () => {
  const d = vote(setup([100, 100, 100], [res('r1', 'art24')]), 'r1', { h1: 'pour', h2: 'contre' }).dossier;
  const again = recordBallot(d, confirmCollege(startDraft(d, 'r1').draft), { now: NOW });
  assert.equal(again.ok, false);
  assert.match(again.error, /revot/i);
});

test('a revote opens prefilled with the earlier choices, amendable, and records a linked ballot with the explicit operative choice', () => {
  let d = vote(setup([100, 100, 100], [res('r1', 'art24')]), 'r1', { h1: 'pour', h2: 'contre', h3: 'abstention' }).dossier;
  const s = startRevote(d, 'b1');
  assert.equal(s.ok, true, s.error);
  assert.equal(s.draft.linkedTo, 'b1');
  assert.deepEqual(s.draft.entries.map((e) => e.choice), ['pour', 'contre', 'abstention']);
  const amended = setChoice(s.draft, 'h2', 'pour');
  const r = recordLinkedBallot(d, amended, { linkedTo: 'b1', operative: 'new', reason: 'Vote à refaire' }, { now: NOW });
  assert.equal(r.ok, true, r.error);
  const [first, second] = r.dossier.ballots.items;
  assert.equal(first.operative, false);
  assert.equal(second.operative, true);
  assert.equal(second.linkedTo, 'b1');
  assert.equal(second.adopted, true);
  assert.equal(buildMinutes(r.dossier).items.filter((i) => i.kind === 'ballot').length, 1, 'superseded ballot is not printed');
});

test('a revote of a round-2 ballot keeps round 2, art. 24 after art. 25, the first round and its candidate', () => {
  let d = setup([110, 100, 90], [res('r1', 'art25', { templateId: 'conseil-syndical' })]);
  d = { ...d, council: addCandidate(d.council, d.register, { name: 'Alice' }).council };
  d = vote(d, 'r1', { h1: 'pour' }, { candidateId: 'c1' }).dossier;
  const second = vote(d, 'r1', { h1: 'pour', h2: 'pour' }, { second: true, candidateId: 'c1' });
  d = second.dossier;
  assert.equal(second.ballot.votingRule, 'art24');
  const s = startRevote(d, second.ballot.id);
  assert.equal(s.ok, true, s.error);
  assert.equal(s.draft.round, 2);
  assert.equal(s.draft.rule, 'art24');
  assert.equal(s.draft.candidateId, 'c1');
  const r = recordLinkedBallot(d, setChoice(s.draft, 'h2', 'contre'), { linkedTo: second.ballot.id, operative: 'new', reason: 'Erreur de comptage' }, { now: NOW });
  assert.equal(r.ok, true, r.error);
  const created = r.ballot;
  assert.equal(created.round, 2);
  assert.equal(created.votingRule, 'art24');
  assert.equal(created.firstRoundId, second.ballot.firstRoundId);
  assert.equal(created.candidateId, 'c1');
  assert.equal(passerelleStatus(r.dossier).find((e) => e.candidateId === 'c1').secondBallotId, created.id);
  assert.equal(validateDossier(JSON.parse(JSON.stringify(r.dossier))).ok, true);
});

test('a revote of art. 26-1 keeps art. 26-1', () => {
  let d = setup([75, 75, 76, 74], [res('r1', 'art26')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre', h4: 'contre' }).dossier;
  const second = vote(d, 'r1', { h1: 'pour', h3: 'pour' }, { second: true });
  const s = startRevote(second.dossier, second.ballot.id);
  assert.equal(s.draft.rule, 'art26-1');
  assert.equal(s.draft.round, 2);
});

test('a revote of a first round that already has a second round is refused rather than orphaning it', () => {
  let d = setup([110, 100, 90], [res('r1', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour' }).dossier;
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour' }, { second: true }).dossier;
  assert.equal(startRevote(d, 'b1').ok, false);
});

test('a linked ballot must be on the same round and candidate as the one it follows', () => {
  let d = setup([110, 100, 90], [res('r1', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour' }).dossier;
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour' }, { second: true }).dossier;
  const wrongRound = recordLinkedBallot(d, startDraft(d, 'r1', { revote: true }).draft, { linkedTo: 'b2', operative: 'new', reason: 'x' });
  assert.equal(wrongRound.ok, false);
});

test('a correction keeps the original passerelle permission, and warns before touching a first round with a second round', () => {
  // passerelle forbidden by the secretary: a correction must not make a passerelle appear
  let d = setup([110, 100, 90], [res('r1', 'art25', { passerelle: false })]);
  const first = vote(d, 'r1', { h1: 'pour', h2: 'contre', h3: 'contre' });
  assert.equal(first.ballot.passerelleAllowed, false);
  const fixed = correctBallot(first.dossier, first.ballot.id, { choices: { h2: 'abstention' }, reason: 'Erreur' });
  assert.equal(fixed.ok, true, fixed.error);
  assert.equal(fixed.ballot.calculation.passerelle.eligible, false);

  let e = setup([110, 100, 90], [res('r1', 'art25')]);
  e = vote(e, 'r1', { h1: 'pour' }).dossier;
  assert.equal(correctBallot(e, 'b1', { choices: { h2: 'pour' }, reason: 'Erreur' }).ok, true, 'no second round yet: plain correction');
  e = vote(e, 'r1', { h1: 'pour', h2: 'pour' }, { second: true }).dossier;
  const warned = correctBallot(e, 'b1', { choices: { h2: 'pour' }, reason: 'Erreur' });
  assert.equal(warned.ok, false);
  assert.equal(warned.needsAcknowledgement, true);
  const acknowledged = correctBallot(e, 'b1', { choices: { h2: 'pour' }, reason: 'Erreur' }, { acknowledgeSecondRound: true });
  assert.equal(acknowledged.ok, true, acknowledged.error);
});
