import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyResolutionList, insertResolution, deleteResolution, updateResolution,
  validateResolutionList, groupWithNext, ungroup, tryMoveResolution, numberResolutions,
  MAX_GROUP_SIZE,
} from '../../src/resolutions.js';

function listOf(n) {
  let l = emptyResolutionList();
  for (let i = 0; i < n; i++) l = insertResolution(l, l.items.length, { title: `T${i + 1}` }).list;
  return l;
}
const ids = (l) => l.items.map((r) => r.id);
const labels = (l, include) => numberResolutions(l, include).map((n) => n.label);

test('grouping two neighbours labels them N-A and N-B and changes no other field', () => {
  const l = listOf(4);
  const g = groupWithNext(l, 'r2');
  assert.equal(g.ok, true);
  assert.deepEqual(labels(g.list), ['1', '2-A', '2-B', '3']);
  assert.deepEqual(g.list.items.map(({ groupId, ...r }) => r), l.items.map(({ groupId, ...r }) => r));
});

test('grouping extends an existing group and merges two groups', () => {
  let l = groupWithNext(listOf(5), 'r1').list;
  l = groupWithNext(l, 'r2').list;
  assert.deepEqual(labels(l), ['1-A', '1-B', '1-C', '2', '3']);
  l = groupWithNext(l, 'r4').list; // r4-r5
  l = groupWithNext(l, 'r3').list; // merge groups
  assert.deepEqual(labels(l), ['1-A', '1-B', '1-C', '1-D', '1-E']);
});

test('grouping the last item or two already-grouped neighbours is refused', () => {
  const l = groupWithNext(listOf(3), 'r1').list;
  assert.equal(groupWithNext(l, 'r3').ok, false);
  assert.equal(groupWithNext(l, 'r1').ok, false);
  assert.match(groupWithNext(l, 'r1').error, /déjà/);
  assert.equal(groupWithNext(l, 'nope').ok, false);
});

test('a 27th member is refused with an explanation, 26 is accepted', () => {
  let l = listOf(27);
  for (let i = 1; i < MAX_GROUP_SIZE; i++) {
    const r = groupWithNext(l, `r${i}`);
    assert.equal(r.ok, true);
    l = r.list;
  }
  assert.equal(labels(l)[25], '1-Z');
  const refused = groupWithNext(l, 'r26');
  assert.equal(refused.ok, false);
  assert.match(refused.error, /26/);
  assert.deepEqual(refused.list ?? l, l);
});

test('ungroup dissolves the whole group of any member', () => {
  const l = groupWithNext(groupWithNext(listOf(3), 'r1').list, 'r2').list;
  const u = ungroup(l, 'r2');
  assert.deepEqual(labels(u), ['1', '2', '3']);
  assert.deepEqual(ungroup(u, 'r2'), u);
});

test('numbering starts at 1 and follows the order', () => {
  assert.deepEqual(labels(listOf(3)), ['1', '2', '3']);
  assert.deepEqual(labels(emptyResolutionList()), []);
});

test('filtering drafts out of a group re-letters without gaps', () => {
  let l = listOf(4);
  l = groupWithNext(groupWithNext(l, 'r1').list, 'r2').list; // r1,r2,r3 grouped
  const notR2 = (r) => r.id !== 'r2';
  const n = numberResolutions(l, notR2);
  assert.deepEqual(n.map((x) => [x.id, x.label]), [['r1', '1-A'], ['r3', '1-B'], ['r4', '2']]);
  const notR1 = (r) => r.id !== 'r1';
  assert.deepEqual(labels(l, notR1), ['1-A', '1-B', '2']);
});

test('a single surviving group member gets a plain number and later items shift', () => {
  let l = groupWithNext(listOf(4), 'r2').list;
  assert.deepEqual(labels(l, (r) => r.id !== 'r3'), ['1', '2', '3']);
  // everything of a group filtered out: group takes no number
  assert.deepEqual(labels(l, (r) => r.id !== 'r2' && r.id !== 'r3'), ['1', '2']);
});

test('a filtered-out item has no entry; entries carry the item id', () => {
  const l = listOf(2);
  assert.deepEqual(numberResolutions(l, (r) => r.id === 'r2').map((x) => x.id), ['r2']);
});

test('moving inside the group is allowed; leaving the run or splitting it is refused', () => {
  const l = groupWithNext(groupWithNext(listOf(4), 'r1').list, 'r2').list; // r1 r2 r3 | r4
  const inside = tryMoveResolution(l, 'r1', 2);
  assert.equal(inside.ok, true);
  assert.deepEqual(ids(inside.list), ['r2', 'r3', 'r1', 'r4']);
  const out = tryMoveResolution(l, 'r3', 3);
  assert.equal(out.ok, false);
  assert.match(out.error, /groupe/);
  const split = tryMoveResolution(l, 'r4', 1);
  assert.equal(split.ok, false);
  const plain = tryMoveResolution(l, 'r4', 0);
  assert.equal(plain.ok, true);
  assert.deepEqual(ids(plain.list), ['r4', 'r1', 'r2', 'r3']);
});

test('moving a whole-group boundary neighbour past the group is allowed', () => {
  const l = groupWithNext(listOf(3), 'r1').list; // r1 r2 | r3
  assert.deepEqual(ids(tryMoveResolution(l, 'r3', 0).list), ['r3', 'r1', 'r2']);
  assert.deepEqual(ids(tryMoveResolution(l, 'r3', 2).list), ['r1', 'r2', 'r3']);
});

test('inserting inside a group joins it; into a full group goes after it with a notice', () => {
  const l = groupWithNext(listOf(2), 'r1').list;
  const ins = insertResolution(l, 1, { title: 'X' });
  assert.deepEqual(labels(ins.list), ['1-A', '1-B', '1-C']);
  assert.equal(ins.list.items[1].groupId, ins.list.items[0].groupId);

  let full = listOf(26);
  for (let i = 1; i < 26; i++) full = groupWithNext(full, `r${i}`).list;
  const ins2 = insertResolution(full, 5, { title: 'X' });
  assert.equal(ins2.list.items.length, 27);
  assert.equal(ins2.list.items[26].title, 'X');
  assert.equal(ins2.list.items[26].groupId, null);
  assert.ok(ins2.notice);
});

test('deleting down to one member dissolves the group', () => {
  const l = groupWithNext(listOf(3), 'r1').list;
  const d = deleteResolution(l, 'r1');
  assert.equal(d.items[0].groupId, null);
  assert.deepEqual(labels(d), ['1', '2']);
});

test('group membership round-trips through validation', () => {
  const l = groupWithNext(listOf(3), 'r2').list;
  const v = validateResolutionList(JSON.parse(JSON.stringify(l)));
  assert.equal(v.ok, true);
  assert.deepEqual(v.list, l);
});

test('old data without groupId is valid and ungrouped', () => {
  const l = listOf(2);
  const old = JSON.parse(JSON.stringify(l));
  old.items.forEach((r) => delete r.groupId);
  const v = validateResolutionList(old);
  assert.equal(v.ok, true);
  assert.deepEqual(v.list, l);
});

test('validation rejects non-consecutive groups, oversize groups and bad ids', () => {
  const l = listOf(3);
  const bad = (mut) => { const c = structuredClone(l); mut(c); return validateResolutionList(c); };
  assert.equal(bad((c) => { c.items[0].groupId = 'g1'; c.items[2].groupId = 'g1'; }).ok, false);
  assert.equal(bad((c) => { c.items[0].groupId = 5; }).ok, false);
  assert.equal(bad((c) => { c.items[0].groupId = 'x'; }).ok, false);
  const big = listOf(27);
  big.items.forEach((r) => { r.groupId = 'g1'; });
  assert.equal(validateResolutionList(big).ok, false);
});

test('a single-member group in imported data is normalised to ungrouped', () => {
  const l = listOf(2);
  l.items[0].groupId = 'g1';
  const v = validateResolutionList(l);
  assert.equal(v.ok, true);
  assert.equal(v.list.items[0].groupId, null);
});

test('updateResolution cannot change group membership', () => {
  const l = groupWithNext(listOf(2), 'r1').list;
  const u = updateResolution(l, 'r1', { groupId: null });
  assert.equal(u.items[0].groupId, l.items[0].groupId);
});
