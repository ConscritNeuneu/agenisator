import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier, validateDossier, SCHEMA_VERSION } from '../../src/dossier.js';

function valid() {
  const d = createEmptyDossier();
  d.building.name = 'Résidence Test';
  d.meeting.date = '2026-03-08';
  d.meeting.openingTime = '18:30';
  d.meeting.accountingYear = 2025;
  d.meeting.budgetYear = 2026;
  return d;
}

test('empty dossier is valid and keeps building apart from meeting', () => {
  const d = createEmptyDossier();
  assert.equal(d.schemaVersion, SCHEMA_VERSION);
  assert.ok(d.building && d.meeting);
  assert.equal(validateDossier(d).ok, true);
});

test('a filled dossier is accepted', () => {
  assert.equal(validateDossier(valid()).ok, true);
});

test('accounting and budget years are independent', () => {
  const r = validateDossier(valid());
  assert.equal(r.dossier.meeting.accountingYear, 2025);
  assert.equal(r.dossier.meeting.budgetYear, 2026);
});

test('non-objects are rejected', () => {
  for (const v of [null, 3, 'x', []]) assert.equal(validateDossier(v).ok, false);
});

test('unsupported or missing version is rejected in French', () => {
  for (const v of [undefined, 0, 2, '1', 99]) {
    const d = { ...valid(), schemaVersion: v };
    const r = validateDossier(d);
    assert.equal(r.ok, false);
    assert.match(r.errors[0], /version/i);
  }
});

test('impossible dates are rejected', () => {
  for (const date of ['2026-02-30', '08/03/2026', '2026-13-01', 'abc']) {
    const d = valid();
    d.meeting.date = date;
    assert.equal(validateDossier(d).ok, false, date);
  }
});

test('bad times are rejected', () => {
  for (const t of ['25:00', '9h', '18:61']) {
    const d = valid();
    d.meeting.closingTime = t;
    assert.equal(validateDossier(d).ok, false, t);
  }
});

test('years out of bounds or non-integer are rejected', () => {
  for (const y of [1800, 2300, 2025.5, '2025']) {
    const d = valid();
    d.meeting.budgetYear = y;
    assert.equal(validateDossier(d).ok, false, String(y));
  }
});

test('missing sections and wrong string types are rejected', () => {
  const d = valid();
  delete d.meeting;
  assert.equal(validateDossier(d).ok, false);
  const e = valid();
  e.building.name = 12;
  assert.equal(validateDossier(e).ok, false);
});

test('validation does not mutate input and returns a copy', () => {
  const d = valid();
  const r = validateDossier(d);
  r.dossier.building.name = 'Autre';
  assert.equal(d.building.name, 'Résidence Test');
});

test('resolutions survive validation and old dossiers without them get an empty list', async () => {
  const { createEmptyDossier, validateDossier } = await import('../../src/dossier.js');
  const { insertResolution } = await import('../../src/resolutions.js');
  const d = createEmptyDossier();
  d.resolutions = insertResolution(d.resolutions, 0, { title: 'A', text: 'x' }).list;
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true);
  assert.deepEqual(v.dossier.resolutions, d.resolutions);
  const old = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete old.resolutions;
  const vo = validateDossier(old);
  assert.equal(vo.ok, true);
  assert.deepEqual(vo.dossier.resolutions.items, []);
  d.resolutions.items[0].rule = 'bogus';
  assert.equal(validateDossier(JSON.parse(JSON.stringify(d))).ok, false);
});
