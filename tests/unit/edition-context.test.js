import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { publishAgenda } from '../../src/publications.js';
import { addForm } from '../../src/correspondence.js';
import { setAmendmentDecision } from '../../src/correspondence-treatment.js';
import { startDraft, setChoice, recordBallot, confirmCollege } from '../../src/ballots.js';
import { buildMinutes } from '../../src/pv.js';

const KEYS = ['Tantièmes Généraux'];
const NOW = new Date(2026, 8, 8, 19, 0);
const res = (id, extra = {}) => ({ id, title: `Titre ${id}`, text: `Texte ${id}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, competitionId: null, ...extra });

function setup() {
  const d = createEmptyDossier();
  d.meeting.date = '2026-09-08';
  d.register = { keys: KEYS, holders: [50, 50, 100].map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w } })) };
  d.resolutions = { nextId: 3, items: [res('r1'), res('r2')] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'present' });
  d.attendance = a;
  return d;
}
const record = (d, id) => {
  let draft = startDraft(d, id).draft;
  for (const e of draft.entries) if (e.participating && e.choice === null) draft = setChoice(draft, e.holderId, 'pour');
  const r = recordBallot(d, confirmCollege(draft), { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r;
};

test('a snapshot records the notified edition in force, or null when none was published', () => {
  const none = record(setup(), 'r1');
  assert.equal(none.ballot.editionId, null);
  let d = setup();
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-08-01', now: '2026-08-01T10:00:00Z' }).publications;
  assert.equal(record(d, 'r1').ballot.editionId, 'e1');
});

test('the PV cites the agenda point only where the voted text differs from the notified edition', () => {
  let d = setup();
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-08-01', now: '2026-08-01T10:00:00Z' }).publications;
  d.resolutions = { ...d.resolutions, items: d.resolutions.items.map((r) => (r.id === 'r2' ? { ...r, text: 'Texte amendé en séance' } : r)) };
  d = record(d, 'r1').dossier;
  d = record(d, 'r2').dossier;
  const items = buildMinutes(d).items;
  assert.equal(items[0].agendaReference, null);
  assert.match(items[1].agendaReference, /point 2 de l'ordre du jour.*édition n° 1.*01\/08\/2026/);
  // a resolution added after notification is flagged as not on the notified agenda
  d.resolutions = { nextId: 4, items: [...d.resolutions.items, res('r3')] };
  d = record(d, 'r3').dossier;
  assert.match(buildMinutes(d).items[2].agendaReference, /non inscrite/);
});

test('where a correspondence form was applied the amendment decision is frozen with the ballot', () => {
  let d = setup();
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-08-01', now: '2026-08-01T10:00:00Z' }).publications;
  d.correspondence = addForm(d.correspondence, d, { holderId: 'h3', receivedOn: '2026-09-01', channel: 'post', editionId: 'e1', resolutionId: 'r1', round: 1, choice: 'pour' }).correspondence;
  d.correspondence = setAmendmentDecision(d.correspondence, d, { editionId: 'e1', resolutionId: 'r1', status: 'correction', note: 'Faute de frappe' }).correspondence;
  const r = record(d, 'r1');
  assert.deepEqual(r.ballot.amendments, [{ editionId: 'e1', status: 'correction', note: 'Faute de frappe' }]);
  // later decisions do not rewrite it
  const changed = structuredClone(r.dossier);
  changed.correspondence = setAmendmentDecision(changed.correspondence, changed, { editionId: 'e1', resolutionId: 'r1', status: 'amendment', note: '' }).correspondence;
  assert.equal(changed.ballots.items[0].amendments[0].status, 'correction');
  assert.equal(validateDossier(JSON.parse(JSON.stringify(r.dossier))).ok, true);
  const bad = JSON.parse(JSON.stringify(r.dossier));
  bad.ballots.items[0].amendments[0].status = 'x';
  assert.equal(validateDossier(bad).ok, false);
  // no form applied: no amendment context
  assert.deepEqual(record(setup(), 'r1').ballot.amendments, []);
});
