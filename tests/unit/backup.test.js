import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier } from '../../src/dossier.js';
import { exportDossier, parseBackup } from '../../src/backup.js';

test('export then parse round-trips the whole dossier', () => {
  const d = createEmptyDossier();
  d.building.name = 'Résidence Test';
  d.meeting.place = 'Salle commune';
  const r = parseBackup(exportDossier(d));
  assert.equal(r.ok, true);
  assert.deepEqual(r.dossier, d);
});

test('malformed JSON gets a French explanation', () => {
  const r = parseBackup('{pas du json');
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /JSON/);
});

test('unsupported version is rejected', () => {
  const d = { ...createEmptyDossier(), schemaVersion: 42 };
  const r = parseBackup(JSON.stringify(d));
  assert.equal(r.ok, false);
  assert.match(r.errors.join(' '), /version/i);
});
