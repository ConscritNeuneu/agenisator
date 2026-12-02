import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyCouncil, addCandidate, updateCandidate, deleteCandidate, clearHolderLinks,
  validateCouncil, candidateRows, recordCouncilReview,
} from '../../src/council.js';
import { startDraft, setChoice, toutPour, recordBallot, validateBallots } from '../../src/ballots.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { applyRegister, replacementEffects } from '../../src/register.js';
import { buildMinutes } from '../../src/pv.js';

const KEYS = ['Tantièmes Généraux'];
const reg = (weights) => ({ keys: KEYS, holders: weights.map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w } })) });
const NOW = new Date(2026, 2, 10, 19, 5);

// 5 holders of 100 each, all present. r1 = council election (art 25, T = 500, majority > 250).
function setup() {
  const d = createEmptyDossier();
  d.register = reg([100, 100, 100, 100, 100]);
  d.resolutions = { nextId: 2, items: [{ id: 'r1', title: 'Désignation du conseil syndical', text: 'Élection.', rule: 'art25', keyId: null, recurrent: true, completion: 'done', groupId: null, templateId: 'conseil-syndical' }] };
  let a = createEmptyAttendance();
  for (let i = 1; i <= 5; i++) a = setEntry(a, `h${i}`, { status: 'present' });
  d.attendance = a;
  return d;
}
function withCandidates(d, names) {
  let c = d.council;
  const ids = [];
  for (const n of names) { const r = addCandidate(c, d.register, { name: n }); assert.equal(r.ok, true); c = r.council; ids.push(r.candidate.id); }
  return { dossier: { ...d, council: c }, ids };
}
// Votes: pours = number of "pour" votes among 5, the rest "contre".
function vote(d, candidateId, pours, at = NOW) {
  const s = startDraft(d, 'r1', { candidateId });
  assert.equal(s.ok, true, s.error);
  let draft = s.draft;
  draft.entries.forEach((e, i) => { draft = setChoice(draft, e.holderId, i < pours ? 'pour' : 'contre'); });
  const r = recordBallot(d, draft, { now: at });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}

test('roster: add, rename, link to a holder, refuse blank, duplicates and unknown holders', () => {
  const d = setup();
  let r = addCandidate(d.council, d.register, { name: '  Alice Martin ', holderId: 'h1' });
  assert.equal(r.ok, true);
  assert.equal(r.candidate.name, 'Alice Martin');
  assert.equal(r.candidate.id, 'c1');
  assert.equal(addCandidate(r.council, d.register, { name: '' }).ok, false);
  assert.equal(addCandidate(r.council, d.register, { name: 'alice martin' }).ok, false, 'duplicate name');
  assert.equal(addCandidate(r.council, d.register, { name: 'Bob', holderId: 'h99' }).ok, false);
  const u = updateCandidate(r.council, d.register, 'c1', { name: 'Alice M.' });
  assert.equal(u.council.candidates[0].name, 'Alice M.');
});

test('one ballot per candidate, each with an independent result', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice', 'Bob', 'Chloé']);
  dossier = vote(dossier, ids[0], 4);   // 400 > 250: adopted
  dossier = vote(dossier, ids[1], 2);   // 200: not adopted
  dossier = vote(dossier, ids[2], 3);   // 300: adopted
  const b = dossier.ballots.items;
  assert.deepEqual(b.map((x) => x.candidateName), ['Alice', 'Bob', 'Chloé']);
  assert.deepEqual(b.map((x) => x.adopted), [true, false, true]);
  assert.deepEqual(b.map((x) => x.calculation.P), [400, 200, 300]);
  const rows = candidateRows(dossier, 'r1');
  assert.deepEqual(rows.map((r) => r.status), ['adopted', 'rejected', 'adopted']);
});

test('a candidate cannot be voted twice, and an unknown candidate is refused', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice']);
  assert.equal(startDraft(dossier, 'r1', { candidateId: 'c99' }).ok, false);
  dossier = vote(dossier, ids[0], 5);
  const again = startDraft(dossier, 'r1', { candidateId: ids[0] });
  assert.equal(again.ok, false);
  assert.match(again.error, /déjà/);
});

test('a recorded candidate ballot keeps its frozen name when the roster is later edited; deleting a voted candidate is refused', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice', 'Bob']);
  dossier = vote(dossier, ids[0], 5);
  const renamed = updateCandidate(dossier.council, dossier.register, ids[0], { name: 'Autre' });
  assert.equal(dossier.ballots.items[0].candidateName, 'Alice');
  assert.equal(deleteCandidate(renamed.council, dossier.ballots, ids[0]).ok, false);
  assert.equal(deleteCandidate(dossier.council, dossier.ballots, ids[1]).ok, true);
});

test('seat and eligibility review needs an explicit confirmation and a seat count', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice', 'Bob']);
  dossier = vote(dossier, ids[0], 4);
  dossier = vote(dossier, ids[1], 3);
  const base = { seats: 2, electedIds: ids, ineligibleIds: [], confirmed: true };
  assert.equal(recordCouncilReview(dossier, 'r1', { ...base, confirmed: false }).ok, false);
  assert.equal(recordCouncilReview(dossier, 'r1', { ...base, seats: 0 }).ok, false);
  assert.equal(recordCouncilReview(dossier, 'r1', { ...base, seats: null }).ok, false);
  const r = recordCouncilReview(dossier, 'r1', base, { now: NOW });
  assert.equal(r.ok, true, r.error);
  const rev = r.dossier.ballots.items.at(-1);
  assert.equal(rev.kind, 'council-review');
  assert.equal(rev.seats, 2);
  assert.deepEqual(rev.entries.map((e) => [e.candidateName, e.elected]), [['Alice', true], ['Bob', true]]);
  assert.equal(rev.position, 3);
});

test('review refuses electing a rejected candidate, an ineligible one, or more candidates than seats', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice', 'Bob', 'Chloé']);
  dossier = vote(dossier, ids[0], 4);
  dossier = vote(dossier, ids[1], 1);   // rejected
  dossier = vote(dossier, ids[2], 3);
  const ok = { seats: 2, electedIds: [ids[0], ids[2]], ineligibleIds: [], confirmed: true };
  assert.equal(recordCouncilReview(dossier, 'r1', ok).ok, true);
  assert.equal(recordCouncilReview(dossier, 'r1', { ...ok, electedIds: [ids[0], ids[1]] }).ok, false);
  assert.equal(recordCouncilReview(dossier, 'r1', { ...ok, ineligibleIds: [ids[0]] }).ok, false);
  const over = recordCouncilReview(dossier, 'r1', { ...ok, seats: 1 });
  assert.equal(over.ok, false);
  assert.equal(over.needsAcknowledgment, true);
  const acked = recordCouncilReview(dossier, 'r1', { ...ok, seats: 1, acknowledgeSeats: true });
  assert.equal(acked.ok, true, 'acknowledged warning lets the secretary proceed');
  assert.equal(acked.dossier.ballots.items.at(-1).seatsExceeded, true);
  assert.ok(buildMinutes(acked.dossier).warnings.some((w) => /siège/.test(w) && /conseil syndical/i.test(w)));
  // Adopted but not seated (more adopted than seats) is allowed: the operator picks.
  const some = recordCouncilReview(dossier, 'r1', { ...ok, seats: 1, electedIds: [ids[0]] });
  assert.equal(some.ok, true);
  assert.equal(some.dossier.ballots.items.at(-1).entries.find((e) => e.candidateId === ids[2]).elected, false);
});

test('no elected candidate requires the explicit "no member designated" statement', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice']);
  dossier = vote(dossier, ids[0], 1);
  const none = { seats: 3, electedIds: [], ineligibleIds: [], confirmed: true };
  assert.equal(recordCouncilReview(dossier, 'r1', none).ok, false);
  const r = recordCouncilReview(dossier, 'r1', { ...none, noMember: true });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.dossier.ballots.items.at(-1).noMember, true);
  // Contradiction: noMember with an elected candidate.
  let e = withCandidates(setup(), ['Alice']);
  e = vote(e.dossier, e.ids[0], 5);
  assert.equal(recordCouncilReview(e, 'r1', { seats: 1, electedIds: ['c1'], ineligibleIds: [], confirmed: true, noMember: true }).ok, false);
});

test('PV lists elected and non-elected candidates under one resolution, with weights', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice', 'Bob', 'Chloé']);
  dossier = vote(dossier, ids[0], 4, new Date(2026, 2, 10, 19, 5));
  dossier = vote(dossier, ids[1], 1, new Date(2026, 2, 10, 19, 6));
  dossier = vote(dossier, ids[2], 3, new Date(2026, 2, 10, 19, 7));
  dossier = recordCouncilReview(dossier, 'r1', { seats: 1, electedIds: [ids[0]], ineligibleIds: [], confirmed: true, notes: 'Un seul siège.' }, { now: NOW }).dossier;
  const pv = buildMinutes(dossier);
  assert.equal(pv.items.length, 1);
  const item = pv.items[0];
  assert.equal(item.kind, 'council');
  assert.equal(item.label, '1');
  assert.deepEqual(item.council.candidates.map((c) => [c.name, c.status]), [['Alice', 'elected'], ['Bob', 'not-elected'], ['Chloé', 'not-elected']]);
  assert.equal(item.council.candidates[0].ballot.pour.weight, 400);
  assert.match(item.council.candidates[2].reason, /sièges/);
  assert.deepEqual(item.council.elected, ['Alice']);
  assert.deepEqual(item.council.notElected, ['Bob', 'Chloé']);
  assert.equal(item.council.seats, 1);
  assert.equal(item.council.noMember, false);
  assert.equal(item.council.reviewed, true);
});

test('PV prints the no-member statement and warns when the review is missing', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice']);
  dossier = vote(dossier, ids[0], 1);
  let pv = buildMinutes(dossier);
  assert.equal(pv.items[0].council.reviewed, false);
  assert.equal(pv.items[0].council.candidates[0].status, 'rejected');
  assert.ok(pv.warnings.some((w) => /conseil syndical/i.test(w) && /sièges|éligibilité/.test(w)));
  dossier = recordCouncilReview(dossier, 'r1', { seats: 3, electedIds: [], ineligibleIds: [], confirmed: true, noMember: true }, { now: NOW }).dossier;
  pv = buildMinutes(dossier);
  assert.equal(pv.items[0].council.noMember, true);
  assert.deepEqual(pv.items[0].council.elected, []);
});

test('PV omits the council item when the resolution is a draft; the latest review wins', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice']);
  dossier = vote(dossier, ids[0], 5);
  const first = recordCouncilReview(dossier, 'r1', { seats: 1, electedIds: [ids[0]], ineligibleIds: [], confirmed: true }).dossier;
  const second = recordCouncilReview(first, 'r1', { seats: 1, electedIds: [], ineligibleIds: [ids[0]], confirmed: true, noMember: true }).dossier;
  assert.equal(buildMinutes(second).items[0].council.noMember, true);
  second.resolutions.items[0].completion = 'draft';
  assert.equal(buildMinutes(second).items.length, 0);
});

test('JSON round trip keeps roster and snapshots; invalid roster or review is rejected on import', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice', 'Bob']);
  dossier = vote(dossier, ids[0], 4);
  dossier = recordCouncilReview(dossier, 'r1', { seats: 1, electedIds: [ids[0]], ineligibleIds: [], confirmed: true }, { now: NOW }).dossier;
  dossier = { ...dossier, council: { ...dossier.council, seats: 1 } };
  const back = validateDossier(JSON.parse(JSON.stringify(dossier)));
  assert.equal(back.ok, true, back.errors?.join('\n'));
  assert.deepEqual(back.dossier.council, dossier.council);
  assert.deepEqual(back.dossier.ballots, dossier.ballots);
  const broken = structuredClone(dossier);
  broken.council.candidates[0].holderId = 'h99';
  assert.equal(validateDossier(broken).ok, false);
  const dup = structuredClone(dossier);
  dup.council.candidates[1].id = 'c1';
  assert.equal(validateDossier(dup).ok, false);
  const badReview = structuredClone(dossier);
  badReview.ballots.items.at(-1).entries[0].elected = 'oui';
  assert.equal(validateDossier(badReview).ok, false);
  assert.equal(validateCouncil({ nextId: 1, seats: -2, candidates: [] }, dossier.register).ok, false);
  assert.equal(validateDossier({ ...JSON.parse(JSON.stringify(createEmptyDossier())) , council: undefined }).ok, true, 'old backups have no council');
});

test('register replacement keeps candidate names but clears holder links, reviews and ballots', () => {
  let d = setup();
  const a = addCandidate(d.council, d.register, { name: 'Alice', holderId: 'h2' });
  d = { ...d, council: a.council };
  d = vote(d, 'c1', 4);
  d = recordCouncilReview(d, 'r1', { seats: 1, electedIds: ['c1'], ineligibleIds: [], confirmed: true }).dossier;
  d.council.seats = 3;
  const next = applyRegister(d, reg([300, 200]));
  assert.deepEqual(next.council.candidates.map((c) => [c.name, c.holderId]), [['Alice', null]]);
  assert.equal(next.council.seats, 3);
  assert.deepEqual(next.ballots.items, []);
  assert.equal(clearHolderLinks(d.council).candidates[0].holderId, null);
  assert.ok(replacementEffects(d).some((l) => /liens|candidat/i.test(l)));
  assert.equal(validateDossier(next).ok, true);
});

test('validateBallots accepts candidate ballots and rejects a non-string candidate name', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice']);
  dossier = vote(dossier, ids[0], 4);
  assert.equal(validateBallots(dossier.ballots, dossier.register).ok, true);
  const bad = structuredClone(dossier.ballots);
  bad.items[0].candidateName = 5;
  assert.equal(validateBallots(bad, dossier.register).ok, false);
});

test('PV warns about a roster candidate who never had a ballot', () => {
  let { dossier, ids } = withCandidates(setup(), ['Alice', 'Bob']);
  dossier = vote(dossier, ids[0], 5);
  assert.ok(buildMinutes(dossier).warnings.some((w) => /Bob/.test(w) && /scrutin/.test(w)));
});

test('a candidate with an art. 25-1 second round shows both rounds in the PV and counts by the last round', async () => {
  const { startSecondRound } = await import('../../src/ballots.js');
  let { dossier, ids } = withCandidates(setup(), ['Alice']);
  dossier = vote(dossier, ids[0], 2);   // 200 of 500: below majority, above one third: passerelle
  const s = startSecondRound(dossier, 'r1', { candidateId: ids[0] });
  assert.equal(s.ok, true, s.error);
  assert.equal(s.draft.candidateId, ids[0]);
  let draft = s.draft;
  draft.entries.forEach((e) => { draft = setChoice(draft, e.holderId, 'pour'); });
  const r = recordBallot(dossier, draft, { now: NOW });
  assert.equal(r.ok, true, r.error);
  assert.equal(candidateRows(r.dossier, 'r1')[0].status, 'adopted');
  const pv = buildMinutes(r.dossier);
  const c = pv.items.find((i) => i.kind === 'council').council.candidates[0];
  assert.equal(c.rounds.length, 2);
  assert.equal(c.status, 'adopted');
});
