import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runningTitle, defaultRunningTitle, longDate } from '../../src/running-title.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { exportDossier } from '../../src/backup.js';
import { applyAnnualReset, previewAnnualReset } from '../../src/annual-reset.js';

test('default running title spells the meeting date out', () => {
  assert.equal(defaultRunningTitle({ date: '2026-04-13', accountingYear: 2025 }), 'Assemblée générale 2025 (13 avril 2026)');
  assert.equal(longDate('2026-05-01'), '1er mai 2026');
  assert.equal(defaultRunningTitle({ date: '', accountingYear: null }), 'Assemblée générale');
  assert.equal(defaultRunningTitle({ date: '2026-04-13', accountingYear: null }), 'Assemblée générale (13 avril 2026)');
});

test('an empty running title falls back to the default, a typed one wins', () => {
  const m = { date: '2026-04-13', accountingYear: 2025, runningTitle: '' };
  assert.equal(runningTitle(m), 'Assemblée générale 2025 (13 avril 2026)');
  assert.equal(runningTitle({ ...m, runningTitle: '   ' }), 'Assemblée générale 2025 (13 avril 2026)');
  assert.equal(runningTitle({ ...m, runningTitle: 'AG ordinaire 2026' }), 'AG ordinaire 2026');
});

test('runningTitle is empty by default, validated, and round-trips through JSON', () => {
  const d = createEmptyDossier();
  assert.equal(d.meeting.runningTitle, '');
  d.meeting.runningTitle = 'AG ordinaire 2026';
  const back = validateDossier(JSON.parse(exportDossier(d)));
  assert.equal(back.ok, true);
  assert.equal(back.dossier.meeting.runningTitle, 'AG ordinaire 2026');
  d.meeting.runningTitle = 42;
  assert.equal(validateDossier(JSON.parse(JSON.stringify(d))).ok, false);
});

test('backups without runningTitle still import, with an empty one', () => {
  const old = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete old.meeting.runningTitle;
  const r = validateDossier(old);
  assert.equal(r.ok, true);
  assert.equal(r.dossier.meeting.runningTitle, '');
});

test('the annual reset clears runningTitle and lists it in the preview', () => {
  const d = createEmptyDossier();
  d.meeting.runningTitle = 'AG ordinaire 2026';
  assert.equal(applyAnnualReset(d).meeting.runningTitle, '');
  assert.ok(previewAnnualReset(d).cleared.some((line) => /titre courant/.test(line)));
});
