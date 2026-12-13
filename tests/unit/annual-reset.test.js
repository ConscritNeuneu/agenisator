import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier, validateDossier, DEFAULT_CONSULTATION_TEXT } from '../../src/dossier.js';
import { createEmptyAttendance } from '../../src/attendance.js';
import { createEmptyBallots } from '../../src/ballots.js';
import { createEmptyCorrespondence } from '../../src/correspondence.js';
import { createEmptyPublications } from '../../src/publications.js';
import { createEmptyMinutes } from '../../src/minutes.js';
import { createEmptyCouncil } from '../../src/council.js';
import { insertResolution, groupWithNext, updateResolution } from '../../src/resolutions.js';
import { applyAnnualReset, previewAnnualReset, findLiteralValues } from '../../src/annual-reset.js';

function busyDossier() {
  const d = createEmptyDossier();
  d.building = { name: 'Résidence Test', address: '1 rue Test' };
  d.meeting = { date: '2026-06-10', place: 'Salle', host: 'Mme Martin', openingTime: '18:00', sessionOpenedAt: '18:10', closingTime: '20:00', accountingYear: 2025, budgetYear: 2027 };
  d.register = { keys: ['Tantièmes Généraux'], holders: [{ id: 'h1', name: 'Dupont', lots: ['1'], weights: { 'Tantièmes Généraux': 100 } }] };
  let list = d.resolutions;
  list = insertResolution(list, 0, { title: 'Budget 2027', text: 'Budget de 12 500 € pour 2027, présenté par Mme Durand.', recurrent: true, completion: 'done' }).list;
  list = insertResolution(list, 1, { title: 'Comptes A', text: 'Texte A', recurrent: true, completion: 'ready' }).list;
  list = insertResolution(list, 2, { title: 'Comptes B', text: 'Texte B', recurrent: true, completion: 'ready' }).list;
  list = insertResolution(list, 3, { title: 'Travaux ponctuels', text: 'Ravalement', recurrent: false, completion: 'done' }).list;
  list = groupWithNext(list, list.items[1].id).list;
  d.resolutions = list;
  d.attendance = { ...createEmptyAttendance(), blankProxyAllocator: 'X', events: [{ id: 'a1' }], nextEventId: 2 };
  d.publications = { notified: { notifiedAt: '2026-01-01' } };
  d.ballots = { ...createEmptyBallots(), items: [{ id: 'b1', kind: 'ballot' }] };
  d.correspondence = { ...createEmptyCorrespondence(), forms: [{ id: 'f1' }] };
  d.council = { ...createEmptyCouncil(), seats: 3, candidates: [{ id: 'c1', name: 'Dupont', holderId: 'h1' }] };
  d.minutes = { ...createEmptyMinutes(), reservations: 'Une réserve', closingRemarks: 'Note', incidents: 'Un incident', feuilleExternal: true, bureauCorrespondenceSentence: true, legalRemarks: 'Mentions propres à la résidence.', closingText: 'La séance est levée par le président.' };
  d.minutes.roles = { ...d.minutes.roles, president: 'M. Martin', syndicIsSecretary: false };
  return d;
}

test('reset clears meeting-specific data and keeps building and register', () => {
  const n = applyAnnualReset(busyDossier());
  assert.deepEqual(n.building, { name: 'Résidence Test', address: '1 rue Test' });
  assert.equal(n.register.holders.length, 1);
  assert.deepEqual(n.meeting, createEmptyDossier().meeting);
  assert.deepEqual(n.attendance, createEmptyAttendance());
  assert.deepEqual(n.publications, createEmptyPublications());
  assert.deepEqual(n.ballots, createEmptyBallots());
  assert.deepEqual(n.correspondence, createEmptyCorrespondence());
  assert.deepEqual(n.council, createEmptyCouncil());
  assert.deepEqual(n.minutes, { ...createEmptyMinutes(), legalRemarks: 'Mentions propres à la résidence.', closingText: 'La séance est levée par le président.' });
  assert.equal(n.registerReviewPending, true);
  assert.equal(validateDossier(n).ok, true);
});

test('recurrent grouped resolutions survive with their group, others go, all back to draft', () => {
  const n = applyAnnualReset(busyDossier());
  assert.deepEqual(n.resolutions.items.map((r) => r.title), ['Budget 2027', 'Comptes A', 'Comptes B']);
  assert.ok(n.resolutions.items[1].groupId);
  assert.equal(n.resolutions.items[1].groupId, n.resolutions.items[2].groupId);
  assert.ok(n.resolutions.items.every((r) => r.completion === 'draft'));
  assert.equal(n.resolutions.items[0].text, 'Budget de 12 500 € pour 2027, présenté par Mme Durand.');
});

test('a group left with one recurrent member is dissolved', () => {
  const d = busyDossier();
  d.resolutions = updateResolution(d.resolutions, d.resolutions.items[2].id, { recurrent: false });
  const n = applyAnnualReset(d);
  assert.equal(n.resolutions.items.length, 2);
  assert.equal(n.resolutions.items[1].groupId, null);
});

test('input dossier is not mutated', () => {
  const d = busyDossier();
  const copy = structuredClone(d);
  applyAnnualReset(d);
  assert.deepEqual(d, copy);
});

test('preview lists retained and cleared categories with counts', () => {
  const p = previewAnnualReset(busyDossier());
  const cleared = p.cleared.join('\n');
  assert.match(cleared, /ordre du jour notifié/);
  assert.match(cleared, /1 scrutin/);
  assert.match(cleared, /1 formulaire/);
  assert.match(cleared, /1 candidat/);
  assert.match(cleared, /texte de consultation des pièces \(remis au texte par défaut\)/);
  assert.doesNotMatch(p.retained.join('\n'), /consultation/);
  assert.match(p.retained.join('\n'), /1 copropriétaire/);
  assert.match(p.retained.join('\n'), /3 résolution/);
  assert.deepEqual(p.removedResolutions, ['Travaux ponctuels']);
});

test('literal years, amounts and names in retained text are flagged', () => {
  const p = previewAnnualReset(busyDossier());
  const kinds = p.flags.filter((f) => f.title === 'Budget 2027').map((f) => f.kind).sort();
  assert.ok(kinds.includes('year') && kinds.includes('amount') && kinds.includes('name'));
  assert.ok(p.flags.every((f) => f.title !== 'Travaux ponctuels'));
  assert.equal(p.flags.filter((f) => f.title === 'Comptes A').length, 0);
});

test('findLiteralValues: placeholders and plain words are not flagged; register names are', () => {
  assert.deepEqual(findLiteralValues('Budget [ANNÉE] de [MONTANT]', []), []);
  const f = findLiteralValues('Le budget de 3 000 euros, voté le 12 mars 2026 ; M. Dupont', ['Dupont SCI']);
  assert.deepEqual(f.map((x) => x.kind).sort(), ['amount', 'name', 'year']);
  assert.equal(findLiteralValues('Mandat de Dupont SCI', ['Dupont SCI']).length, 1);
});

test('the building-specific legal remarks and closing wording survive the reset; roles and incidents do not', () => {
  const n = applyAnnualReset(busyDossier());
  assert.equal(n.minutes.legalRemarks, 'Mentions propres à la résidence.');
  assert.equal(n.minutes.closingText, 'La séance est levée par le président.');
  assert.equal(n.minutes.roles.president, '');
  assert.equal(n.minutes.reservations, '');
  assert.equal(n.minutes.incidents, '');
  assert.equal(n.minutes.closingRemarks, '');
  assert.equal(n.minutes.feuilleExternal, false);
  assert.ok(previewAnnualReset(busyDossier()).retained.some((l) => /mentions légales|clôture/i.test(l)));
});

test('the reset puts the consultation text back to the default', () => {
  const d = busyDossier();
  d.meeting.consultationText = 'Texte personnalisé.';
  const n = applyAnnualReset(d);
  assert.equal(n.meeting.consultationText, DEFAULT_CONSULTATION_TEXT);
});

test('the preferred venue is kept by the reset and prefilled into the cleared meeting place and host', () => {
  const d = busyDossier();
  d.building.preferredPlace = 'Salle des fêtes';
  d.building.preferredHost = 'Mme Martin';
  const n = applyAnnualReset(d);
  assert.equal(n.building.preferredPlace, 'Salle des fêtes');
  assert.equal(n.meeting.place, 'Salle des fêtes');
  assert.equal(n.meeting.host, 'Mme Martin');
  assert.equal(n.meeting.date, '');
  assert.equal(validateDossier(n).ok, true);
});

test('annual reset keeps register holder comments', () => {
  const d = createEmptyDossier();
  d.register = { keys: ['Tantièmes Généraux'], holders: [{ id: 'h1', name: 'A', lots: ['1'], comment: 'à relire', weights: { 'Tantièmes Généraux': 1 } }] };
  assert.equal(applyAnnualReset(d).register.holders[0].comment, 'à relire');
});

test('113: annual reset keeps holders\' notification fields and the preview says so', () => {
  const d = busyDossier();
  Object.assign(d.register.holders[0], { email: 'a@example.org', notificationChannel: 'lrar', choiceDate: '2026-03-05' });
  const next = applyAnnualReset(d);
  const h = next.register.holders[0];
  assert.deepEqual([h.email, h.notificationChannel, h.choiceDate], ['a@example.org', 'lrar', '2026-03-05']);
  assert.match(previewAnnualReset(d).retained.join('\n'), /courriel.*mode de notification.*date du choix/i);
});
