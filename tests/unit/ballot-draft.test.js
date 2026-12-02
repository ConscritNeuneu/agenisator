import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, setChoice } from '../../src/ballots.js';
import { applyRegister } from '../../src/register.js';
import { applyAnnualReset } from '../../src/annual-reset.js';

const KEYS = ['Tantièmes Généraux'];
function setup() {
  const d = createEmptyDossier();
  d.register = { keys: KEYS, holders: [100, 200].map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w } })) };
  d.resolutions = { nextId: 2, items: [{ id: 'r1', title: 'T', text: 'X', rule: 'art24', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null, passerelle: null, competitionId: null }] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  d.attendance = a;
  const draft = setChoice(startDraft(d, 'r1').draft, 'h1', 'pour');
  d.ballotDraft = { draft, linking: null };
  return d;
}

test('a dossier has no in-progress ballot by default, and old backups load without one', () => {
  assert.equal(createEmptyDossier().ballotDraft, null);
  const old = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete old.ballotDraft;
  assert.equal(validateDossier(old).dossier.ballotDraft, null);
});

test('the in-progress ballot is exported, restored from JSON and keeps the choices entered so far', () => {
  const d = setup();
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.ok, true, back.errors?.join('\n'));
  assert.deepEqual(back.dossier.ballotDraft, d.ballotDraft);
  assert.equal(back.dossier.ballotDraft.draft.entries[0].choice, 'pour');
});

test('a malformed in-progress ballot is refused; one that points at a deleted resolution is dropped', () => {
  const bad = JSON.parse(JSON.stringify(setup()));
  bad.ballotDraft.draft.entries[0].choice = 'peut-être';
  assert.equal(validateDossier(bad).ok, false);
  const stale = JSON.parse(JSON.stringify(setup()));
  stale.resolutions = { nextId: 2, items: [] };
  const r = validateDossier(stale);
  assert.equal(r.ok, true, r.errors?.join('\n'));
  assert.equal(r.dossier.ballotDraft, null);
});

test('register replacement and annual reset clear the in-progress ballot', () => {
  const d = setup();
  assert.equal(applyRegister(d, d.register).ballotDraft, null);
  assert.equal(applyAnnualReset(d).ballotDraft, null);
});
