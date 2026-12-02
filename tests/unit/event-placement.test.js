import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyAttendance, setEntry, recordAttendanceEvent, entriesAtResolution, updateEvent, deleteEvent, canDeleteEvent,
  reanchorEvents, migrateEventAnchors,
} from '../../src/attendance.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { startDraft, startSecondRound, toutPour, recordBallot } from '../../src/ballots.js';
import { buildMinutes } from '../../src/pv.js';

const G = 'Tantièmes Généraux';
const holder = (holderId) => ({ type: 'holder', holderId });
const res = (id, extra = {}) => ({ id, title: `Titre ${id}`, text: `Texte ${id}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...extra });

// h1 (40) absent, h2 (30) absent, h3 (100) present; resolutions r1..r3.
function setup() {
  const d = createEmptyDossier();
  d.register = { keys: [G], holders: [40, 30, 100].map((w, i) => ({ id: `h${i + 1}`, name: `Nom ${i + 1}`, lots: [String(i + 1)], weights: { [G]: w } })) };
  d.attendance = setEntry(createEmptyAttendance(), 'h3', { status: 'present' });
  d.resolutions = { nextId: 4, items: [res('r1'), res('r2'), res('r3')] };
  return d;
}
const at = (h, m) => new Date(2026, 5, 1, h, m);
function vote(d, id, now = at(9, 0), round = 1) {
  const started = round === 2 ? startSecondRound(d, id) : startDraft(d, id);
  const r = recordBallot(d, toutPour(started.draft), { now });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}
function arrive(d, who, before, time = '09:30') {
  const r = recordAttendanceEvent(d.attendance, d.register, {
    kind: 'arrival', subject: holder(who), time, beforeResolutionId: before, changes: [{ holderId: who, after: { status: 'present' } }],
  });
  assert.equal(r.ok, true, r.error);
  return { ...d, attendance: r.attendance };
}
const kinds = (pv) => pv.items.map((i) => (i.kind === 'event' ? `ev:${i.time}` : i.resolutionId));
const participants = (draft) => draft.entries.filter((e) => e.participating).map((e) => e.holderId).sort();

test('participation at a vote = opening attendance + events placed before that resolution', () => {
  let d = setup();
  d = arrive(d, 'h1', 'r2', '09:10');
  d = arrive(d, 'h2', null, '09:20');
  assert.deepEqual(participants(startDraft(d, 'r1').draft), ['h3']);
  assert.deepEqual(participants(startDraft(d, 'r2').draft), ['h1', 'h3']);
  assert.deepEqual(participants(startDraft(d, 'r3').draft), ['h1', 'h3']);
  assert.equal(entriesAtResolution(d.attendance, d.resolutions.items, 'unknown').h2.status, 'present');
});

test('a second round also takes the events placed just before the next resolution', () => {
  let d = setup();
  d.resolutions.items[0].rule = 'art25';
  d = arrive(d, 'h1', 'r2', '09:15');
  assert.deepEqual(participants(startDraft(d, 'r1').draft), ['h3']);
  assert.deepEqual(entriesAtResolution(d.attendance, d.resolutions.items, 'r1', { extraSlots: 1 }).h1.status, 'present');
});

test('an event placed before an already voted resolution does not rewrite its ballot', () => {
  let d = setup();
  d = vote(d, 'r1');
  const frozen = structuredClone(d.ballots.items[0]);
  d = arrive(d, 'h1', 'r1');
  assert.deepEqual(d.ballots.items[0], frozen);
  assert.equal(frozen.entries.find((e) => e.holderId === 'h1').participating, false);
});

test('PV prints each event just before its anchor, several at the same spot in recorded order, null at the end', () => {
  let d = setup();
  d = vote(d, 'r1', at(9, 0)); d = vote(d, 'r2', at(9, 10)); d = vote(d, 'r3', at(9, 20));
  d = arrive(d, 'h2', 'r2', '09:05');
  d = arrive(d, 'h1', 'r2', '09:04');
  const dep = recordAttendanceEvent(d.attendance, d.register, { kind: 'departure', subject: holder('h3'), time: '09:40', beforeResolutionId: null, changes: [{ holderId: 'h3', after: { status: 'absent' } }] });
  d = { ...d, attendance: dep.attendance };
  assert.deepEqual(kinds(buildMinutes(d)), ['r1', 'ev:09:05', 'ev:09:04', 'r2', 'r3', 'ev:09:40']);
});

test('PV: an omitted draft anchor moves the event before the next printed item, or to the end', () => {
  let d = setup();
  d = vote(d, 'r1', at(9, 0)); d = vote(d, 'r3', at(9, 20));
  d = arrive(d, 'h1', 'r2', '09:10');
  assert.deepEqual(kinds(buildMinutes(d)), ['r1', 'ev:09:10', 'r3']);
  d.resolutions.items[2].completion = 'draft';
  assert.deepEqual(kinds(buildMinutes(d)), ['r1', 'ev:09:10']);
});

test('PV: an event anchored to a dismissed resolution goes before its withdrawal item', () => {
  let d = setup();
  d = vote(d, 'r1', at(9, 0)); d = vote(d, 'r3', at(9, 20));
  d.resolutions.items[1].completion = 'dismissed';
  d = arrive(d, 'h1', 'r2', '09:10');
  assert.deepEqual(kinds(buildMinutes(d)), ['r1', 'ev:09:10', 'r2', 'r3']);
  const e2 = arrive({ ...setup(), ballots: d.ballots, resolutions: d.resolutions }, 'h1', 'r3', '09:15');
  assert.deepEqual(kinds(buildMinutes(e2)), ['r1', 'r2', 'ev:09:15', 'r3']);
});

test('afterBallots dossiers migrate on load and print as before', () => {
  let d = setup();
  d = vote(d, 'r1', at(9, 0));
  d = arrive(d, 'h1', 'r2', '09:05');
  d = vote(d, 'r2', at(9, 10));
  d = arrive(d, 'h2', null, '09:40');
  const old = JSON.parse(JSON.stringify(d));
  old.attendance.events[0].afterBallots = 1; delete old.attendance.events[0].beforeResolutionId;
  old.attendance.events[1].afterBallots = 2; delete old.attendance.events[1].beforeResolutionId;
  const v = validateDossier(old);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.deepEqual(v.dossier.attendance.events.map((e) => [e.beforeResolutionId, e.afterBallots]), [['r2', undefined], [null, undefined]]);
  assert.deepEqual(kinds(buildMinutes(v.dossier)), ['r1', 'ev:09:05', 'r2', 'ev:09:40']);
  // an event between two rounds of one resolution goes before the next different resolution
  const rounds = { ...setup() };
  rounds.resolutions.items[0].rule = 'art25';
  const att = { ...createEmptyAttendance(), events: [{ ...d.attendance.events[0], afterBallots: 1, beforeResolutionId: undefined }] };
  delete att.events[0].beforeResolutionId;
  const ballotItems = [{ position: 1, resolutionId: 'r1' }, { position: 2, resolutionId: 'r1' }, { position: 3, resolutionId: 'r2' }];
  assert.equal(migrateEventAnchors(att, ballotItems).events[0].beforeResolutionId, 'r2');
});

test('an event placed before an unknown resolution is refused on import', () => {
  let d = setup();
  d = arrive(d, 'h1', 'r2');
  const bad = JSON.parse(JSON.stringify(d));
  bad.attendance.events[0].beforeResolutionId = 'zzz';
  assert.equal(validateDossier(bad).ok, false);
});

test('updateEvent changes time and note only; deleteEvent only when no later event touches the same holders', () => {
  let d = setup();
  d = arrive(d, 'h1', 'r1', '09:05');
  d = arrive(d, 'h2', 'r2', '09:06');
  const u = updateEvent(d.attendance, 'a1', { time: '09:07', note: 'Retard' });
  assert.equal(u.ok, true);
  assert.deepEqual([u.attendance.events[0].time, u.attendance.events[0].note, u.attendance.events[0].beforeResolutionId], ['09:07', 'Retard', 'r1']);
  assert.equal(updateEvent(d.attendance, 'a1', { time: 'x', note: '' }).ok, false);
  assert.equal(canDeleteEvent(d.attendance, 'a1'), true);
  // a later departure of h1 locks the arrival
  const dep = recordAttendanceEvent(d.attendance, d.register, { kind: 'departure', subject: holder('h1'), time: '09:30', beforeResolutionId: null, changes: [{ holderId: 'h1', after: { status: 'absent' } }] });
  assert.equal(canDeleteEvent(dep.attendance, 'a1'), false);
  assert.equal(deleteEvent(dep.attendance, 'a1', d.register).ok, false);
  const del = deleteEvent(d.attendance, 'a2', d.register);
  assert.equal(del.ok, true);
  assert.equal(del.attendance.entries.h2, undefined);
  assert.deepEqual(del.attendance.events.map((e) => e.id), ['a1']);
  const del1 = deleteEvent(d.attendance, 'a1', d.register);
  assert.equal(del1.attendance.events[0].participating.count, 2); // h3 + h2 after the remaining event
});

test('deleting a resolution moves its events before the next remaining one', () => {
  let d = setup();
  d = arrive(d, 'h1', 'r2');
  d = arrive(d, 'h2', 'r3');
  const a = reanchorEvents(d.attendance, d.resolutions.items, d.resolutions.items.filter((r) => r.id !== 'r2'));
  assert.deepEqual(a.events.map((e) => e.beforeResolutionId), ['r3', 'r3']);
  const b = reanchorEvents(d.attendance, d.resolutions.items, d.resolutions.items.filter((r) => r.id === 'r1'));
  assert.deepEqual(b.events.map((e) => e.beforeResolutionId), [null, null]);
});
