import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyAttendance, entriesAtResolution, moveEvent, MOVE_SAME_HOLDER_ERROR } from '../../src/attendance.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { startDraft, setChoice, recordBallot, toutPour } from '../../src/ballots.js';
import { buildMinutes } from '../../src/pv.js';

const G = 'Tantièmes Généraux';
const items = ['r1', 'r2', 'r3'].map((id) => ({ id, title: id, text: id, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null }));
const entry = (status) => ({ status, proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } });
const ev = (id, holderId, before, after, beforeResolutionId, time = '10:00') => ({
  id, kind: after === 'present' ? 'arrival' : 'departure', subject: { type: 'holder', holderId }, time, note: '', beforeResolutionId,
  changes: [{ holderId, before: entry(before), after: entry(after) }],
  participating: { key: G, count: 0, weight: 0 },
});
// Opening: h1 present, others absent. Stored entries are the current state, after every event.
const att = (events) => {
  const entries = { h1: entry('present') };
  for (const e of events) for (const c of e.changes) { if (c.after.status === 'absent') delete entries[c.holderId]; else entries[c.holderId] = c.after; }
  return { ...createEmptyAttendance(), entries, events };
};
const order = (a) => a.events.map((e) => `${e.id}@${e.beforeResolutionId}`);

test('swap within a slot', () => {
  const a = att([ev('a', 'h2', 'absent', 'present', 'r2'), ev('b', 'h3', 'absent', 'present', 'r2')]);
  const up = moveEvent(a, 'b', -1, items);
  assert.equal(up.ok, true);
  assert.deepEqual(order(up.attendance), ['b@r2', 'a@r2']);
  const down = moveEvent(a, 'a', 1, items);
  assert.deepEqual(order(down.attendance), ['b@r2', 'a@r2']);
  assert.deepEqual(order(a), ['a@r2', 'b@r2']); // input untouched
});

test('crossing a resolution up and down', () => {
  const a = att([ev('a', 'h2', 'absent', 'present', 'r1'), ev('b', 'h3', 'absent', 'present', 'r2'), ev('c', 'h4', 'absent', 'present', 'r2')]);
  const up = moveEvent(a, 'b', -1, items);
  assert.deepEqual(order(up.attendance), ['a@r1', 'b@r1', 'c@r2']); // end of previous slot
  assert.equal(up.crossed, 'r1');
  const down = moveEvent(a, 'c', 1, items);
  assert.deepEqual(order(down.attendance), ['a@r1', 'b@r2', 'c@r3']);
  assert.equal(down.crossed, 'r2');
  const toEnd = moveEvent(down.attendance, 'c', 1, items);
  assert.deepEqual(order(toEnd.attendance), ['a@r1', 'b@r2', 'c@null']);
  const back = moveEvent(toEnd.attendance, 'c', -1, items);
  assert.deepEqual(order(back.attendance), ['a@r1', 'b@r2', 'c@r3']);
  // Down into a slot that already has events: it goes to the start of that slot.
  const into = moveEvent(a, 'a', 1, items);
  assert.deepEqual(order(into.attendance), ['a@r2', 'b@r2', 'c@r2']);
});

test('top and bottom limits are refused', () => {
  const a = att([ev('a', 'h2', 'absent', 'present', 'r1'), ev('b', 'h3', 'absent', 'present', null)]);
  assert.equal(moveEvent(a, 'a', -1, items).ok, false);
  assert.equal(moveEvent(a, 'b', 1, items).ok, false);
  assert.equal(moveEvent(a, 'zz', 1, items).ok, false);
});

test('swapping two events on the same holder is refused', () => {
  const a = att([ev('a', 'h2', 'absent', 'present', 'r2'), ev('b', 'h2', 'present', 'absent', 'r2')]);
  const r = moveEvent(a, 'b', -1, items);
  assert.equal(r.ok, false);
  assert.equal(r.error, MOVE_SAME_HOLDER_ERROR);
  // Crossing a resolution is still allowed for the same holder.
  const c = att([ev('a', 'h2', 'absent', 'present', 'r1'), ev('b', 'h2', 'present', 'absent', 'r2')]);
  assert.equal(moveEvent(c, 'b', -1, items).ok, true);
});

test('attendance at a later unvoted resolution follows the new order', () => {
  const a = att([ev('a', 'h2', 'absent', 'present', 'r2')]);
  assert.equal(entriesAtResolution(a, items, 'r1').h2, undefined);
  const moved = moveEvent(a, 'a', -1, items).attendance;
  assert.equal(entriesAtResolution(moved, items, 'r1').h2.status, 'present');
  const later = moveEvent(a, 'a', 1, items).attendance;
  assert.equal(entriesAtResolution(later, items, 'r2').h2, undefined);
  assert.equal(entriesAtResolution(later, items, 'r3').h2.status, 'present');
});

test('recorded ballots are unchanged and the PV prints the event at its new position', () => {
  let d = createEmptyDossier();
  d.register = { keys: [G], holders: ['h1', 'h2'].map((id, i) => ({ id, name: `Nom ${i + 1}`, lots: [String(i + 1)], weights: { [G]: 100 } })) };
  d.attendance = { ...createEmptyAttendance(), entries: { h1: entry('present'), h2: entry('present') }, events: [ev('a', 'h2', 'absent', 'present', 'r2', '09:30')] };
  d.resolutions = { nextId: 3, items: items.slice(0, 2) };
  let { draft } = startDraft(d, 'r1');
  draft = toutPour(draft);
  draft = setChoice(draft, 'h1', 'pour');
  const rec = recordBallot(d, draft, { now: new Date(2026, 5, 1, 9, 10) });
  assert.equal(rec.ok, true, rec.error);
  d = rec.dossier;
  const frozen = structuredClone(d.ballots.items);
  assert.deepEqual(buildMinutes(d).items.map((i) => i.kind), ['ballot', 'event']);
  const r = moveEvent(d.attendance, 'a', -1, d.resolutions.items, d.register);
  assert.equal(r.crossed, 'r1');
  d = { ...d, attendance: r.attendance };
  assert.deepEqual(d.ballots.items, frozen);
  assert.deepEqual(buildMinutes(d).items.map((i) => i.kind), ['event', 'ballot']);
});
