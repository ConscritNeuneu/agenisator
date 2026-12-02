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

test('preferred venue: defaults, validation, old backups and prefill of empty meeting place and host only', async () => {
  const { prefillVenue } = await import('../../src/dossier.js');
  const d = createEmptyDossier();
  assert.equal(d.building.preferredPlace, '');
  d.building.preferredPlace = 'Salle des fêtes';
  d.building.preferredHost = 'Mme Martin';
  const filled = prefillVenue(d);
  assert.equal(filled.meeting.place, 'Salle des fêtes');
  assert.equal(filled.meeting.host, 'Mme Martin');
  const typed = { ...d, meeting: { ...d.meeting, place: 'Cour' } };
  assert.equal(prefillVenue(typed).meeting.place, 'Cour', 'typed text is kept');
  assert.equal(prefillVenue(typed).meeting.host, 'Mme Martin');
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.dossier.building.preferredPlace, 'Salle des fêtes');
  const old = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete old.building.preferredPlace;
  delete old.building.preferredHost;
  assert.equal(validateDossier(old).dossier.building.preferredHost, '');
  old.building.preferredHost = 4;
  assert.equal(validateDossier(old).ok, false);
});

test('migration: resolutions with candidate ballots or from the council model get the council kind', async () => {
  const { markCouncilResolutions } = await import('../../src/dossier.js');
  const item = (id, extra = {}) => ({ id, title: id, text: '', rule: 'art25', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...extra });
  const res = { nextId: 4, items: [item('r1'), item('r2'), item('r3', { templateId: 'conseil-syndical' })] };
  const out = markCouncilResolutions(res, { items: [{ resolutionId: 'r2', kind: 'ballot', candidateId: 'c1' }] }, { candidates: [{ id: 'c1' }] });
  assert.deepEqual(out.items.map((r) => r.kind ?? null), [null, 'council', 'council']);
  const none = markCouncilResolutions({ nextId: 2, items: [item('r1')] }, { items: [] }, { candidates: [] });
  assert.equal(none.items[0].kind, undefined);
});

test('migration on import: an old dossier with the council model resolution gets the marker', () => {
  const d = valid();
  d.resolutions = { nextId: 2, items: [{ id: 'r1', title: 'CS', text: '', rule: 'art25', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: 'conseil-syndical' }] };
  d.council = { ...d.council, nextId: 2, candidates: [{ id: 'c1', name: 'Alice', holderId: null }] };
  const r = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.dossier.resolutions.items[0].kind, 'council');
});

test('bureau kind: migration from templateId, round trip, no resurrection after an explicit ordinary choice', async () => {
  const { markBureauResolutions } = await import('../../src/dossier.js');
  const { KINDS } = await import('../../src/resolutions.js');
  assert.deepEqual(KINDS.map((k) => k.id), ['bureau', 'council', 'fonds-travaux']);
  const item = (id, extra = {}) => ({ id, title: id, text: '', rule: 'art24', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null, ...extra });
  const res = { nextId: 6, items: [item('r1', { templateId: 'president' }), item('r2', { templateId: 'secretaire' }), item('r3', { templateId: 'president', kind: 'ordinary' }), item('r4', { templateId: 'syndic' }), item('r5')] };
  assert.deepEqual(markBureauResolutions(res).items.map((r) => r.kind ?? null), ['bureau', 'bureau', 'ordinary', null, null]);
  const d = valid();
  d.resolutions = res;
  const first = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(first.ok, true, JSON.stringify(first.errors));
  assert.deepEqual(first.dossier.resolutions.items.map((r) => r.kind ?? null), ['bureau', 'bureau', 'ordinary', null, null]);
  const again = validateDossier(JSON.parse(JSON.stringify(first.dossier)));
  assert.equal(again.ok, true);
  assert.deepEqual(again.dossier.resolutions, first.dossier.resolutions);
});

test('fonds kind: migration from templateId, round trip, no resurrection after an explicit ordinary choice', async () => {
  const { markFondsResolutions } = await import('../../src/dossier.js');
  const item = (id, extra = {}) => ({ id, title: id, text: '', rule: 'information', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null, ...extra });
  const res = { nextId: 4, items: [item('r1', { templateId: 'fonds-travaux' }), item('r2', { templateId: 'fonds-travaux', kind: 'ordinary' }), item('r3')] };
  assert.deepEqual(markFondsResolutions(res).items.map((r) => r.kind ?? null), ['fonds-travaux', 'ordinary', null]);
  const d = valid();
  d.resolutions = res;
  const first = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(first.ok, true, JSON.stringify(first.errors));
  assert.deepEqual(first.dossier.resolutions.items.map((r) => r.kind ?? null), ['fonds-travaux', 'ordinary', null]);
  const again = validateDossier(JSON.parse(JSON.stringify(first.dossier)));
  assert.deepEqual(again.dossier.resolutions, first.dossier.resolutions);
});
