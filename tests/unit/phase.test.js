import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meetingPhase } from '../../src/phase.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { applyAnnualReset } from '../../src/annual-reset.js';
import { timeNudge } from '../../src/ballots.js';

const notified = (d) => { d.publications = { notified: { notifiedAt: '2026-01-01', items: [] } }; return d; };

test('meetingPhase: preparation, notified, started', () => {
  const d = createEmptyDossier();
  assert.equal(meetingPhase(d), 'preparation');
  notified(d);
  assert.equal(meetingPhase(d), 'notified');
  d.meeting.sessionOpenedAt = '18:35';
  assert.equal(meetingPhase(d), 'started');
});

test('clearing the opening time goes back to notified', () => {
  const d = notified(createEmptyDossier());
  d.meeting.sessionOpenedAt = '18:35';
  d.meeting.sessionOpenedAt = '';
  assert.equal(meetingPhase(d), 'notified');
});

test('a session time without a notified agenda is still started', () => {
  const d = createEmptyDossier();
  d.meeting.sessionOpenedAt = '18:35';
  assert.equal(meetingPhase(d), 'started');
});

test('sessionOpenedAt: default, validation required, JSON round trip, annual reset', () => {
  const d = createEmptyDossier();
  assert.equal(d.meeting.sessionOpenedAt, '');
  d.meeting.sessionOpenedAt = '18:35';
  const r = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(r.ok, true);
  assert.equal(r.dossier.meeting.sessionOpenedAt, '18:35');
  const missing = JSON.parse(JSON.stringify(d));
  delete missing.meeting.sessionOpenedAt;
  assert.equal(validateDossier(missing).ok, false);
  const bad = JSON.parse(JSON.stringify(d));
  bad.meeting.sessionOpenedAt = '25:99';
  assert.equal(validateDossier(bad).ok, false);
  assert.equal(applyAnnualReset(d).meeting.sessionOpenedAt, '');
});

test('ballot time nudge uses the session opening time, not the convened time', () => {
  const m = { openingTime: '18:00', sessionOpenedAt: '18:30', closingTime: '21:00' };
  assert.match(timeNudge('18:15', m), /antérieure à l'ouverture de la séance \(18:30\)/);
  assert.equal(timeNudge('18:45', m), '');
  assert.equal(timeNudge('08:00', { openingTime: '18:00' }), '');
});
