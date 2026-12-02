import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyAttendance, setEntry, proposeEventChanges, recordAttendanceEvent,
  openingEntries, describeEvent, eventSubjects, validateAttendance,
} from '../../src/attendance.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { startDraft, startSecondRound, setChoice, recordBallot, toutPour, calculateDraft } from '../../src/ballots.js';
import { buildMinutes } from '../../src/pv.js';
import { applyRegister, replacementEffects } from '../../src/register.js';

const G = 'Tantièmes Généraux';
const register = (weights) => ({
  keys: [G],
  holders: weights.map((w, i) => ({ id: `h${i + 1}`, name: `Nom ${i + 1}`, lots: [String(i + 1)], weights: { [G]: w } })),
});
const ext = (name) => ({ type: 'external', name });
const holder = (holderId) => ({ type: 'holder', holderId });

// h1 (40) and h2 (30) represented by one external proxy; h3 (100) present; h4 (50) absent.
function setup() {
  let d = createEmptyDossier();
  d.register = register([40, 30, 100, 50]);
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'represented', proxy: ext('Tiers') });
  a = setEntry(a, 'h2', { status: 'represented', proxy: ext('Tiers') });
  a = setEntry(a, 'h3', { status: 'present' });
  d.attendance = a;
  d.resolutions = { nextId: 3, items: [
    { id: 'r1', title: 'Première', text: 'Texte un', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null },
    { id: 'r2', title: 'Seconde', text: 'Texte deux', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null },
  ] };
  return d;
}
const at = (h, m) => new Date(2026, 5, 1, h, m);
function vote(d, id, choices, now) {
  let { draft } = startDraft(d, id);
  draft = toutPour(draft);
  for (const [h, c] of Object.entries(choices)) draft = setChoice(draft, h, c);
  const r = recordBallot(d, draft, { now });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}
function record(d, input) {
  const r = recordAttendanceEvent(d.attendance, d.register, { beforeResolutionId: d.resolutions.items[d.ballots.items.length]?.id ?? null, ...input });
  assert.equal(r.ok, true, r.error);
  return { ...d, attendance: r.attendance };
}

test('arrival proposes personal presence for the arriving holder', () => {
  const d = setup();
  const p = proposeEventChanges(d.attendance, d.register, { kind: 'arrival', subject: holder('h1') });
  assert.deepEqual(p.map((c) => [c.holderId, c.after.status, c.after.proxy]), [['h1', 'present', null]]);
});

test('arrival of the 40-weight holder switches later ballots only (spec proxy case)', () => {
  let d = setup();
  d = vote(d, 'r1', { h1: 'contre', h2: 'pour' }, at(9, 0)); // external proxy: 40 against, 30 for
  const frozen = structuredClone(d.ballots.items[0]);
  const p = proposeEventChanges(d.attendance, d.register, { kind: 'arrival', subject: holder('h1') });
  d = record(d, { kind: 'arrival', subject: holder('h1'), time: '09:30', changes: p });
  assert.equal(d.attendance.entries.h1.status, 'present');
  assert.deepEqual(d.ballots.items[0], frozen);
  const next = startDraft(d, 'r2').draft;
  const e1 = next.entries.find((e) => e.holderId === 'h1');
  assert.equal(e1.reason, 'Présent');
  assert.equal(d.attendance.entries.h2.proxy.name, 'Tiers');
  d = vote(d, 'r2', {}, at(10, 0));
  assert.deepEqual(d.ballots.items[0], frozen);
  assert.equal(d.ballots.items[1].entries.find((e) => e.holderId === 'h1').reason, 'Présent');
});

test('proxy departure proposes new channels for the mandants', () => {
  let d = setup();
  d.attendance = setEntry(d.attendance, 'h1', { status: 'represented', proxy: holder('h3') });
  d.attendance = setEntry(d.attendance, 'h2', { status: 'represented', proxy: holder('h3') });
  const p = proposeEventChanges(d.attendance, d.register, { kind: 'departure', subject: holder('h3') });
  assert.deepEqual(p.map((c) => [c.holderId, c.after.status]).sort(), [['h1', 'absent'], ['h2', 'absent'], ['h3', 'absent']]);
  assert.ok(p.find((c) => c.holderId === 'h1').reason.includes('Nom 3'));
  const dep = record(d, { kind: 'departure', subject: holder('h3'), time: '11:00', changes: p });
  assert.equal(dep.attendance.entries.h1.status, 'absent');
  // operator confirms another arrangement for h1 instead: represented by h4's arrival-less external
  const custom = p.map((c) => (c.holderId === 'h1' ? { ...c, after: { status: 'represented', proxy: ext('Autre') } } : c));
  const dep2 = record(d, { kind: 'departure', subject: holder('h3'), time: '11:00', changes: custom });
  assert.deepEqual(dep2.attendance.entries.h1.proxy, ext('Autre'));
  assert.equal(dep2.attendance.entries.h2.status, 'absent');
});

test('external proxy departure proposes absence for their mandants only', () => {
  const d = setup();
  const p = proposeEventChanges(d.attendance, d.register, { kind: 'departure', subject: ext('Tiers') });
  assert.deepEqual(p.map((c) => c.holderId).sort(), ['h1', 'h2']);
});

test('proxy change proposes a represented channel for the mandant', () => {
  const d = setup();
  const p = proposeEventChanges(d.attendance, d.register, { kind: 'proxy-change', subject: holder('h1') });
  assert.equal(p[0].after.status, 'represented');
  const d2 = record(d, { kind: 'proxy-change', subject: holder('h1'), time: '10:05', changes: [{ holderId: 'h1', after: { status: 'represented', proxy: holder('h3') } }] });
  assert.deepEqual(d2.attendance.entries.h1.proxy, holder('h3'));
});

test('events are ordered, timed and positioned relative to ballots; invalid input refused', () => {
  let d = setup();
  d = record(d, { kind: 'arrival', subject: holder('h4'), time: '09:05', changes: [{ holderId: 'h4', after: { status: 'present' } }] });
  d = vote(d, 'r1', {}, at(9, 10));
  d = record(d, { kind: 'departure', subject: holder('h4'), time: '09:20', changes: [{ holderId: 'h4', after: { status: 'absent' } }] });
  assert.deepEqual(d.attendance.events.map((e) => [e.id, e.beforeResolutionId, e.time]), [['a1', 'r1', '09:05'], ['a2', 'r2', '09:20']]);
  const bad = (input) => recordAttendanceEvent(d.attendance, d.register, { beforeResolutionId: 'r2', ...input }).ok;
  assert.equal(bad({ kind: 'arrival', subject: holder('h4'), time: '9h', changes: [{ holderId: 'h4', after: { status: 'present' } }] }), false);
  assert.equal(bad({ kind: 'arrival', subject: holder('h4'), time: '09:30', changes: [] }), false);
  assert.equal(bad({ kind: 'nope', subject: holder('h4'), time: '09:30', changes: [{ holderId: 'h4', after: { status: 'present' } }] }), false);
  assert.equal(bad({ kind: 'arrival', subject: holder('h9'), time: '09:30', changes: [{ holderId: 'h9', after: { status: 'present' } }] }), false);
});

test('opening attendance is reconstructed by undoing events', () => {
  let d = setup();
  d = record(d, { kind: 'arrival', subject: holder('h4'), time: '09:05', changes: [{ holderId: 'h4', after: { status: 'present' } }] });
  d = record(d, { kind: 'arrival', subject: holder('h1'), time: '09:06', changes: [{ holderId: 'h1', after: { status: 'present' } }] });
  const o = openingEntries(d.attendance);
  assert.equal(o.h4, undefined);
  assert.equal(o.h1.status, 'represented');
});

test('events survive JSON round trip, old backups default, invalid events rejected', () => {
  let d = setup();
  d = record(d, { kind: 'arrival', subject: holder('h1'), time: '09:06', changes: [{ holderId: 'h1', after: { status: 'present' } }] });
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.deepEqual(v.dossier.attendance.events, d.attendance.events);
  const old = structuredClone(d); delete old.attendance.events; delete old.attendance.nextEventId;
  assert.deepEqual(validateDossier(old).dossier.attendance.events, []);
  const bad = structuredClone(d); bad.attendance.events[0].changes[0].holderId = 'h99';
  assert.equal(validateDossier(bad).ok, false);
  const bad2 = structuredClone(d); bad2.attendance.events[0].time = 'x';
  assert.equal(validateDossier(bad2).ok, false);
  const bad3 = structuredClone(d); bad3.attendance.nextEventId = 1;
  assert.equal(validateDossier(bad3).ok, false);
});

test('register replacement clears events and says so', () => {
  let d = setup();
  d = record(d, { kind: 'arrival', subject: holder('h1'), time: '09:06', changes: [{ holderId: 'h1', after: { status: 'present' } }] });
  assert.ok(replacementEffects(d).some((l) => /1 événement/.test(l)));
  const r = applyRegister(d, register([10, 20]));
  assert.deepEqual(r.attendance.events, []);
  assert.equal(r.attendance.nextEventId, 1);
});

test('PV prints events in proceedings order with times and keeps opening attendance', () => {
  let d = setup();
  d.meeting = { ...d.meeting, openingTime: '09:00' };
  d = record(d, { kind: 'arrival', subject: holder('h4'), time: '09:05', changes: [{ holderId: 'h4', after: { status: 'present' } }] });
  d = vote(d, 'r1', {}, at(9, 10));
  d = record(d, { kind: 'arrival', subject: holder('h1'), time: '09:20', changes: [{ holderId: 'h1', after: { status: 'present' } }] });
  d = vote(d, 'r2', {}, at(9, 30));
  const pv = buildMinutes(d);
  assert.deepEqual(pv.items.map((i) => [i.kind, i.time]), [['event', '09:05'], ['ballot', '09:10'], ['event', '09:20'], ['ballot', '09:30']]);
  assert.match(pv.items[0].headline, /Arrivée de Nom 4/);
  assert.ok(pv.items[2].lines.some((l) => /représenté par Tiers.*présent/i.test(l)));
  const present = pv.attendance.groups.find((g) => g.kind === 'present').holders.map((h) => h.name);
  assert.deepEqual(present, ['Nom 3']);
});

test('PV event slots survive an omitted draft ballot', () => {
  let d = setup();
  d = vote(d, 'r1', {}, at(9, 10));
  d = record(d, { kind: 'arrival', subject: holder('h4'), time: '09:20', changes: [{ holderId: 'h4', after: { status: 'present' } }] });
  d = vote(d, 'r2', {}, at(9, 30));
  d.resolutions.items[0].completion = 'draft';
  assert.deepEqual(buildMinutes(d).items.map((i) => i.kind), ['event', 'ballot']);
});

test('describeEvent states time, subject and new channels', () => {
  let d = setup();
  d = record(d, { kind: 'departure', subject: ext('Tiers'), time: '09:40', changes: proposeEventChanges(d.attendance, d.register, { kind: 'departure', subject: ext('Tiers') }) });
  const t = describeEvent(d.attendance.events[0], d.register);
  assert.match(t.headline, /Départ du mandataire Tiers/);
  assert.ok(t.lines.some((l) => /Nom 1 : représenté par Tiers → absent/.test(l)));
  assert.ok(t.lines.some((l) => /Participants après cet événement : 1 copropriétaire/.test(l)));
});

test('a departure between a first round and its passerelle second round changes round 2 only', () => {
  let d = setup();
  d.resolutions.items[0].rule = 'art25';
  // First round: only h3 (100) votes pour; h1 and h2 (external proxy) vote contre. 100 of 220 is under half but above a third.
  d = vote(d, 'r1', { h1: 'contre', h2: 'contre' }, at(9, 10));
  const first = d.ballots.items[0];
  assert.equal(first.calculation.passerelle.eligible, true);
  d = record(d, { kind: 'departure', subject: ext('Tiers'), time: '09:15', changes: proposeEventChanges(d.attendance, d.register, { kind: 'departure', subject: ext('Tiers') }) });
  const r = startSecondRound(d, 'r1');
  assert.equal(r.ok, true, r.error);
  const part = (id) => r.draft.entries.find((e) => e.holderId === id).participating;
  assert.equal(part('h1'), false);
  assert.equal(part('h2'), false);
  assert.equal(part('h3'), true);
  const rec = recordBallot(d, toutPour(r.draft), { now: at(9, 20) });
  assert.equal(rec.ok, true, rec.error);
  d = rec.dossier;
  assert.equal(d.ballots.items[1].round, 2);
  assert.deepEqual(d.ballots.items[0], first);
  assert.equal(d.ballots.items[0].entries.find((e) => e.holderId === 'h1').participating, true);
  const pv = buildMinutes(d);
  assert.deepEqual(pv.items.map((i) => [i.kind, i.time, i.round ?? null]), [['ballot', '09:10', 1], ['ballot', '09:20', 2], ['event', '09:15', null]]);
});

test('event subjects are filtered by the current attendance', () => {
  let d = setup(); // h1,h2 represented by external Tiers; h3 present; h4 absent
  const ids = (kind) => eventSubjects(d.attendance, d.register, kind).map((s) => (s.type === 'holder' ? s.holderId : `ext:${s.name}`));
  assert.deepEqual(ids('arrival'), ['h1', 'h2', 'h4']);
  assert.deepEqual(ids('departure'), ['h3', 'ext:Tiers']);
  assert.deepEqual(ids('proxy-change'), ['h1', 'h2']);
  d = record(d, { kind: 'arrival', subject: holder('h4'), time: '09:05', changes: [{ holderId: 'h4', after: { status: 'present' } }] });
  assert.deepEqual(ids('arrival'), ['h1', 'h2']);
  assert.deepEqual(ids('departure'), ['h3', 'h4', 'ext:Tiers']);
  d = record(d, { kind: 'arrival', subject: holder('h1'), time: '09:06', changes: [{ holderId: 'h1', after: { status: 'present' } }] });
  d = record(d, { kind: 'arrival', subject: holder('h2'), time: '09:07', changes: [{ holderId: 'h2', after: { status: 'present' } }] });
  assert.deepEqual(ids('proxy-change'), []);
  assert.deepEqual(ids('departure'), ['h1', 'h2', 'h3', 'h4']);
  assert.deepEqual(ids('nope'), []);
});

test('an arrival of someone already present is refused', () => {
  const d = setup();
  const r = recordAttendanceEvent(d.attendance, d.register, {
    kind: 'arrival', subject: holder('h3'), time: '09:00', beforeResolutionId: 'r1',
    changes: [{ holderId: 'h4', after: { status: 'present' } }],
  });
  assert.equal(r.ok, false);
});
