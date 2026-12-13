import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidingBallots } from '../../src/deciding-ballot.js';

// Synthetic snapshots: only the fields the selection reads.
const res = (id, o = {}) => ({ id, title: id, completion: 'ready', ...o });
const snap = (id, resolutionId, position, o = {}) => ({ id, kind: 'ballot', resolutionId, round: 1, position, ...o });
const dossier = (resolutions, items) => ({ resolutions: { items: resolutions }, ballots: { items } });
const pick = (d, id) => decidingBallots(d).byResolution.get(id);

test('a passerelle resolution is decided by its second round', () => {
  const d = dossier([res('r1')], [snap('b1', 'r1', 1), snap('b2', 'r1', 2, { round: 2, firstRoundId: 'b1' })]);
  assert.equal(pick(d, 'r1').snapshot.id, 'b2');
});

test('a ballot replaced by a linked revote is ignored', () => {
  const d = dossier([res('r1')], [snap('b1', 'r1', 1, { operative: false }), snap('b2', 'r1', 2)]);
  assert.equal(pick(d, 'r1').snapshot.id, 'b2');
  const only = dossier([res('r1')], [snap('b1', 'r1', 1, { operative: false })]);
  assert.equal(pick(only, 'r1').kind, 'none');
});

test('competing resolutions each keep their own deciding ballot, in agenda order', () => {
  const d = dossier([res('r1'), res('r2')], [snap('b2', 'r2', 1), snap('b1', 'r1', 2)]);
  const { snapshots, byResolution } = decidingBallots(d);
  assert.deepEqual(snapshots.map((s) => s.id), ['b1', 'b2']);
  assert.equal(byResolution.get('r1').snapshot.id, 'b1');
  assert.equal(byResolution.get('r2').snapshot.id, 'b2');
});

test('council candidates are decided on their last round, with the review', () => {
  const d = dossier([res('r1')], [
    snap('a1', 'r1', 1, { candidateId: 'c1', candidateName: 'Alice' }),
    snap('b1', 'r1', 2, { candidateId: 'c2', candidateName: 'Bob' }),
    snap('a2', 'r1', 3, { candidateId: 'c1', candidateName: 'Alice', round: 2 }),
    { id: 'rev', kind: 'council-review', resolutionId: 'r1', position: 4, entries: [] },
  ]);
  const r = pick(d, 'r1');
  assert.equal(r.kind, 'council');
  assert.deepEqual(r.candidates.map((c) => [c.name, c.snapshot.id]), [['Alice', 'a2'], ['Bob', 'b1']]);
  assert.equal(r.review.id, 'rev');
});

test('a dismissed resolution is a withdrawal, even with a ballot', () => {
  const d = dossier([res('r1', { completion: 'dismissed', dismissReason: 'Devis manquant' })], [snap('b1', 'r1', 1)]);
  assert.deepEqual(pick(d, 'r1'), { kind: 'dismissed', dismissReason: 'Devis manquant' });
});

test('an information point is its information record', () => {
  const d = dossier([res('r1')], [{ id: 'i1', kind: 'information', resolutionId: 'r1', position: 1 }]);
  assert.equal(pick(d, 'r1').kind, 'information');
  assert.equal(pick(d, 'r1').snapshot.id, 'i1');
});

test('a no-decision entry replaces the first round it shows', () => {
  const d = dossier([res('r1')], [snap('b1', 'r1', 1), { id: 'n1', kind: 'no-decision', resolutionId: 'r1', round: 1, position: 2, firstRoundId: 'b1' }]);
  const r = pick(d, 'r1');
  assert.equal(r.kind, 'no-decision');
  assert.equal(r.snapshot.id, 'n1');
});

test('nothing recorded, or a draft, gives none', () => {
  const d = dossier([res('r1'), res('r2', { completion: 'draft' })], [snap('b2', 'r2', 1)]);
  assert.equal(pick(d, 'r1').kind, 'none');
  assert.equal(pick(d, 'r2').kind, 'none');
});
