import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyResolutionList, insertResolution, moveResolution, updateResolution,
  deleteResolution, validateResolutionList, RULES,
} from '../../src/resolutions.js';

const ids = (l) => l.items.map((r) => r.id);

function listOf(...titles) {
  let l = emptyResolutionList();
  for (const t of titles) l = insertResolution(l, l.items.length, { title: t }).list;
  return l;
}

test('insert at any position keeps others in order and gives unique ids', () => {
  let l = listOf('A', 'C');
  const { list, id } = insertResolution(l, 1, { title: 'B' });
  assert.deepEqual(list.items.map((r) => r.title), ['A', 'B', 'C']);
  assert.equal(list.items[1].id, id);
  assert.equal(new Set(ids(list)).size, 3);
});

test('insert clamps out-of-range positions', () => {
  const l = listOf('A');
  assert.deepEqual(insertResolution(l, -5, { title: 'X' }).list.items.map((r) => r.title), ['X', 'A']);
  assert.deepEqual(insertResolution(l, 99, { title: 'X' }).list.items.map((r) => r.title), ['A', 'X']);
});

test('new resolution defaults: art. 24, recurrent off, draft, key unset', () => {
  const r = listOf('A').items[0];
  assert.equal(r.rule, 'art24');
  assert.equal(r.recurrent, false);
  assert.equal(r.completion, 'draft');
  assert.equal(r.keyId, null);
});

test('insert uses the given default key', () => {
  const l = insertResolution(emptyResolutionList(), 0, { title: 'A' }, 'generaux').list;
  assert.equal(l.items[0].keyId, 'generaux');
});

test('move keeps ids and reorders', () => {
  const l = listOf('A', 'B', 'C');
  const [a, b, c] = ids(l);
  assert.deepEqual(ids(moveResolution(l, a, 2)), [b, c, a]);
  assert.deepEqual(ids(moveResolution(l, c, 0)), [c, a, b]);
});

test('move of unknown id leaves the list unchanged', () => {
  const l = listOf('A', 'B');
  assert.deepEqual(moveResolution(l, 'nope', 0), l);
});

test('update changes only given fields and keeps the id', () => {
  const l = listOf('A', 'B');
  const id = l.items[0].id;
  const u = updateResolution(l, id, { text: 'Nouveau', rule: 'art26', recurrent: true });
  assert.equal(u.items[0].id, id);
  assert.equal(u.items[0].title, 'A');
  assert.equal(u.items[0].text, 'Nouveau');
  assert.equal(u.items[0].rule, 'art26');
  assert.equal(u.items[0].recurrent, true);
});

test('delete removes the item and ids are never reused', () => {
  let l = listOf('A', 'B');
  const [a, b] = ids(l);
  l = deleteResolution(l, b);
  assert.deepEqual(ids(l), [a]);
  const again = insertResolution(l, 1, { title: 'C' });
  assert.notEqual(again.id, b);
});

test('temporary numbers follow the working list', () => {
  const l = listOf('A', 'B', 'C');
  assert.deepEqual(l.items.map((_, i) => i + 1), [1, 2, 3]);
});

test('rules offered are 24, 25, 26, unanimity and information', () => {
  assert.deepEqual(RULES.map((r) => r.id), ['art24', 'art25', 'art26', 'unanimite', 'information']);
});

test('valid list round-trips through validation', () => {
  const l = listOf('A', 'B');
  const v = validateResolutionList(JSON.parse(JSON.stringify(l)));
  assert.equal(v.ok, true);
  assert.deepEqual(v.list, l);
});

test('validation rejects bad rule, duplicate id, bad completion and stale counter', () => {
  const l = listOf('A', 'B');
  const bad = (mut) => { const c = structuredClone(l); mut(c); return validateResolutionList(c); };
  assert.equal(bad((c) => { c.items[0].rule = 'x'; }).ok, false);
  assert.equal(bad((c) => { c.items[1].id = c.items[0].id; }).ok, false);
  assert.equal(bad((c) => { c.items[0].completion = 'x'; }).ok, false);
  assert.equal(bad((c) => { c.items[0].recurrent = 'yes'; }).ok, false);
  assert.equal(bad((c) => { c.items[0].text = 5; }).ok, false);
  assert.equal(bad((c) => { c.nextId = 1; }).ok, false);
  assert.equal(validateResolutionList('x').ok, false);
});

test('validation drops unknown fields', () => {
  const l = listOf('A');
  l.items[0].extra = 1;
  const v = validateResolutionList(l);
  assert.equal(v.ok, true);
  assert.equal('extra' in v.list.items[0], false);
});

test('council kind: editable, validated and kept in a JSON round trip', async () => {
  const { emptyResolutionList, insertResolution, updateResolution, validateResolutionList } = await import('../../src/resolutions.js');
  let { list, id } = insertResolution(emptyResolutionList(), 0, { title: 'CS' }, null);
  assert.equal(list.items[0].kind, undefined);
  list = updateResolution(list, id, { kind: 'council' });
  assert.equal(list.items[0].kind, 'council');
  const back = validateResolutionList(JSON.parse(JSON.stringify(list)));
  assert.equal(back.ok, true);
  assert.equal(back.list.items[0].kind, 'council');
  list = updateResolution(list, id, { kind: null });
  assert.equal('kind' in validateResolutionList(JSON.parse(JSON.stringify(list))).list.items[0], false);
  const bad = JSON.parse(JSON.stringify(updateResolution(list, id, {})));
  bad.items[0].kind = 'autre';
  assert.equal(validateResolutionList(bad).ok, false);
});
