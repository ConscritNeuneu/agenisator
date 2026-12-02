import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyAttendance, setEntry, mandateWarnings, acknowledgeWarning,
  openingTotals, validateAttendance, setBlankProxyAllocator,
} from '../../src/attendance.js';
import { applyRegister, replacementEffects } from '../../src/register.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';

const G = 'Tantièmes Généraux';
function register(weights) {
  return {
    keys: [G],
    holders: weights.map((w, i) => ({ id: `h${i + 1}`, name: `Nom ${i + 1}`, lots: [String(i + 1)], weights: { [G]: w } })),
  };
}
const ext = (name) => ({ type: 'external', name });
const holder = (holderId) => ({ type: 'holder', holderId });

test('records present, absent and represented with one channel per holder', () => {
  const reg = register([100, 100, 100]);
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: holder('h1') });
  a = setEntry(a, 'h3', { status: 'represented', proxy: ext('Tiers') });
  assert.equal(validateAttendance(a, reg).ok, true);
  // switching to present drops the proxy: a single effective channel
  a = setEntry(a, 'h3', { status: 'present', proxy: ext('Tiers') });
  assert.equal(a.entries.h3.proxy, null);
});

test('rejects invalid entries: unknown holder, self proxy', () => {
  const reg = register([100, 100]);
  const bad = (entries) => validateAttendance({ ...createEmptyAttendance(), entries }, reg);
  assert.equal(bad({ h9: { status: 'present', proxy: null } }).ok, false);
  assert.equal(bad({ h1: { status: 'represented', proxy: null } }).ok, true); // draft, prompted below
  assert.equal(bad({ h1: { status: 'represented', proxy: holder('h1') } }).ok, false);
  assert.equal(bad({ h1: { status: 'represented', proxy: holder('h7') } }).ok, false);
  assert.equal(bad({ h1: { status: 'represented', proxy: { type: 'external', name: 5 } } }).ok, false);
});

function fourMandates(personalWeight) {
  // total 1000: proxy h1 holds `personalWeight`, mandants h2..h5 (4 mandates) total 80
  const reg = register([personalWeight, 20, 20, 20, 20, 1000 - personalWeight - 80]);
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  for (const id of ['h2', 'h3', 'h4', 'h5']) a = setEntry(a, id, { status: 'represented', proxy: holder('h1') });
  return { reg, a };
}

test('four mandates: 80 delegated + 20 personal of 1000 passes (10 % exception)', () => {
  const { reg, a } = fourMandates(20);
  assert.deepEqual(mandateWarnings(a, reg).filter((w) => w.code === 'mandate-limit'), []);
});

test('four mandates: one more personal vote triggers the warning', () => {
  const { reg, a } = fourMandates(21);
  const w = mandateWarnings(a, reg).filter((x) => x.code === 'mandate-limit');
  assert.equal(w.length, 1);
  assert.equal(w[0].acknowledged, false);
  assert.match(w[0].message, /mandats/);
});

test('three mandates never warn; external proxy counts only delegated weight', () => {
  const reg = register([100, 100, 100, 100, 600]);
  let a = createEmptyAttendance();
  for (const id of ['h1', 'h2', 'h3']) a = setEntry(a, id, { status: 'represented', proxy: ext('Tiers') });
  assert.equal(mandateWarnings(a, reg).length, 0);
  a = setEntry(a, 'h4', { status: 'represented', proxy: ext('Tiers') });
  const w = mandateWarnings(a, reg);
  assert.equal(w.length, 1); // 400 > 10 % of 1000
  const reg2 = register([40, 20, 20, 20, 900]);
  a = createEmptyAttendance();
  for (const id of ['h1', 'h2', 'h3', 'h4']) a = setEntry(a, id, { status: 'represented', proxy: ext('Tiers') });
  assert.equal(mandateWarnings(a, reg2).length, 0); // exactly 100 of 1000
});

test('flags, absent proxy and acknowledgement with explanation', () => {
  const reg = register([100, 100, 100]);
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'absent' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: holder('h1'), flags: { ineligible: true, subdelegated: true, unusual: true } });
  const codes = mandateWarnings(a, reg).map((w) => w.code).sort();
  assert.deepEqual(codes, ['proxy-not-present', 'unusual-mandate', 'ineligible-proxy', 'subdelegation'].sort());
  const w = mandateWarnings(a, reg)[0];
  assert.equal(acknowledgeWarning(a, w.key, { disposition: 'retained', explanation: '  ' }).ok, false);
  const ack = acknowledgeWarning(a, w.key, { disposition: 'retained', explanation: 'Vérifié avec le syndic' });
  assert.equal(ack.ok, true);
  const after = mandateWarnings(ack.attendance, reg).find((x) => x.key === w.key);
  assert.equal(after.acknowledged, true);
  assert.equal(after.explanation, 'Vérifié avec le syndic');
  assert.equal(validateAttendance(ack.attendance, reg).ok, true);
});

test('changing a mandate removes stale acknowledgements', () => {
  const { reg, a } = fourMandates(21);
  const w = mandateWarnings(a, reg)[0];
  const acked = acknowledgeWarning(a, w.key, { disposition: 'retained', explanation: 'ok' }).attendance;
  const changed = setEntry(acked, 'h5', { status: 'present' });
  assert.deepEqual(Object.keys(changed.acknowledgments), []);
});

test('opening totals: counts and weight per key', () => {
  const reg = register([100, 200, 300, 400]);
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: holder('h1') });
  a = setEntry(a, 'h3', { status: 'absent' });
  const t = openingTotals(a, reg); // h4 unrecorded = absent
  assert.deepEqual(t.present, { count: 1, weights: { [G]: 100 } });
  assert.deepEqual(t.represented, { count: 1, weights: { [G]: 200 } });
  assert.deepEqual(t.absent, { count: 2, weights: { [G]: 700 } });
  assert.deepEqual(t.participating, { count: 2, weights: { [G]: 300 } });
  assert.deepEqual(t.total, { count: 4, weights: { [G]: 1000 } });
});

test('blank proxy allocator is recorded and must be text', () => {
  const reg = register([1]);
  const a = setBlankProxyAllocator(createEmptyAttendance(), 'Le syndic');
  assert.equal(a.blankProxyAllocator, 'Le syndic');
  assert.equal(validateAttendance({ ...a, blankProxyAllocator: 5 }, reg).ok, false);
});

test('attendance round-trips through dossier validation and is rejected when invalid', () => {
  const d = createEmptyDossier();
  d.register = register([100, 100]);
  d.attendance = setBlankProxyAllocator(setEntry(createEmptyAttendance(), 'h2', { status: 'represented', proxy: ext('Tiers') }), 'Mme X');
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.deepEqual(v.dossier.attendance, d.attendance);
  d.attendance.entries.h9 = { status: 'present', proxy: null, flags: {} };
  assert.equal(validateDossier(JSON.parse(JSON.stringify(d))).ok, false);
  const old = createEmptyDossier(); delete old.attendance;
  assert.deepEqual(validateDossier(JSON.parse(JSON.stringify(old))).dossier.attendance, createEmptyAttendance());
});

test('confirmed register replacement clears attendance, mandates and acknowledgements', () => {
  const d = createEmptyDossier();
  d.register = register([100, 100]);
  d.attendance = setBlankProxyAllocator(setEntry(createEmptyAttendance(), 'h1', { status: 'present' }), 'Mme X');
  const next = applyRegister(d, register([50, 50, 50]));
  assert.deepEqual(next.attendance, createEmptyAttendance());
  assert.match(replacementEffects(d).join(' '), /présences/);
});

test('represented without a named proxy prompts instead of blocking', () => {
  const reg = register([100]);
  const a = setEntry(createEmptyAttendance(), 'h1', { status: 'represented', proxy: null });
  assert.deepEqual(mandateWarnings(a, reg).map((w) => w.code), ['proxy-missing']);
});
