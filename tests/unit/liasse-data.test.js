import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier, validateDossier, DEFAULT_CONSULTATION_TEXT } from '../../src/dossier.js';
import { publishAgenda, createEmptyPublications, validatePublications } from '../../src/publications.js';
import { insertResolution } from '../../src/resolutions.js';
import { applyAnnualReset, previewAnnualReset } from '../../src/annual-reset.js';
import { exportDossier, parseBackup } from '../../src/backup.js';

function filled() {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', address: '1 rue Test', defaultAddress: '1 rue Test\n75000 Ville' };
  d.syndic = { name: 'Syndic Exemple', email: 'syndic@example.org', address: '2 rue Autre\n75001 Ville', volunteer: true, sentFrom: 'Ville' };
  d.meeting = { ...d.meeting, date: '2026-06-10', type: 'extraordinaire', annexes: 'Comptes\n- Bilan\n- Annexes', consultationText: 'Texte local.' };
  return d;
}

test('JSON round trip keeps every new field', () => {
  const d = filled();
  const r = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.dossier.building, d.building);
  assert.deepEqual(r.dossier.syndic, d.syndic);
  assert.equal(r.dossier.meeting.consultationText, 'Texte local.');
  assert.equal(r.dossier.meeting.type, 'extraordinaire');
  assert.equal(r.dossier.meeting.annexes, 'Comptes\n- Bilan\n- Annexes');
  const back = parseBackup(exportDossier(d));
  assert.equal(back.ok, true);
  assert.deepEqual(back.dossier.syndic, d.syndic);
});

test('a backup without the new fields loads with the defaults', () => {
  const old = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete old.syndic;
  delete old.building.defaultAddress;
  delete old.meeting.type;
  delete old.meeting.annexes;
  const r = validateDossier(old);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.dossier.building.defaultAddress, '');
  assert.deepEqual(r.dossier.syndic, { name: '', email: '', address: '', volunteer: false, sentFrom: '' });
  assert.equal(r.dossier.meeting.consultationText, DEFAULT_CONSULTATION_TEXT);
  assert.equal(createEmptyDossier().meeting.consultationText, DEFAULT_CONSULTATION_TEXT);
  assert.match(DEFAULT_CONSULTATION_TEXT, /6e jour ouvré/);
  assert.equal(r.dossier.meeting.type, 'ordinaire');
  assert.equal(r.dossier.meeting.annexes, '');
  // A partial syndic section is completed field by field.
  const partial = JSON.parse(JSON.stringify(createEmptyDossier()));
  partial.syndic = { name: 'S' };
  const p = validateDossier(partial);
  assert.equal(p.dossier.syndic.name, 'S');
  assert.equal(p.dossier.syndic.volunteer, false);
  assert.equal(p.dossier.meeting.consultationText, DEFAULT_CONSULTATION_TEXT);
});

test('a legacy syndic.consultationText moves to the meeting and the old key is dropped', () => {
  const old = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete old.meeting.consultationText;
  old.syndic = { name: 'S', consultationText: 'Texte personnalisé.' };
  const r = validateDossier(old);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.dossier.meeting.consultationText, 'Texte personnalisé.');
  assert.equal('consultationText' in r.dossier.syndic, false);
  // An empty legacy text is a deliberate choice and is kept.
  old.syndic.consultationText = '';
  assert.equal(validateDossier(old).dossier.meeting.consultationText, '');
  // The meeting text wins when both exist.
  old.syndic.consultationText = 'Ancien.';
  old.meeting.consultationText = 'Nouveau.';
  assert.equal(validateDossier(old).dossier.meeting.consultationText, 'Nouveau.');
  // A non-string legacy value is still an error.
  old.syndic.consultationText = 5;
  assert.equal(validateDossier(old).ok, false);
  const bad = JSON.parse(JSON.stringify(createEmptyDossier()));
  bad.meeting.consultationText = 5;
  assert.equal(validateDossier(bad).ok, false);
  // Through a JSON backup import.
  const legacy = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete legacy.meeting.consultationText;
  legacy.syndic.consultationText = 'Via sauvegarde.';
  const back = parseBackup(JSON.stringify(legacy));
  assert.equal(back.ok, true, JSON.stringify(back.errors));
  assert.equal(back.dossier.meeting.consultationText, 'Via sauvegarde.');
});

test('wrong types are rejected with a French message', () => {
  const bad = (mutate) => { const d = JSON.parse(JSON.stringify(createEmptyDossier())); mutate(d); return validateDossier(d); };
  for (const m of [
    (d) => { d.building.defaultAddress = 3; },
    (d) => { d.syndic = 'x'; },
    (d) => { d.syndic.name = 3; },
    (d) => { d.syndic.volunteer = 'oui'; },
    (d) => { d.meeting.type = 'annuelle'; },
    (d) => { d.meeting.annexes = ['a']; },
  ]) {
    const r = bad(m);
    assert.equal(r.ok, false);
    assert.match(r.errors.join(' '), /Immeuble|Syndic|Réunion/);
  }
});

test('annual reset keeps syndic and default address, clears annexes and type', () => {
  const d = filled();
  const n = applyAnnualReset(d);
  assert.deepEqual(n.syndic, d.syndic);
  assert.equal(n.building.defaultAddress, '1 rue Test\n75000 Ville');
  assert.equal(n.meeting.annexes, '');
  assert.equal(n.meeting.type, 'ordinaire');
  assert.equal(validateDossier(n).ok, true);
  const p = previewAnnualReset(d);
  assert.match(p.retained.join('\n'), /Syndic/);
  assert.match(p.retained.join('\n'), /adresse postale par défaut/);
  assert.match(p.cleared.join('\n'), /type d'assemblée/);
  assert.match(p.cleared.join('\n'), /documents annexés/);
});

test('publishing freezes meetingType and item kind; syndic and annexes are not frozen', () => {
  const d = filled();
  d.resolutions = insertResolution(d.resolutions, 0, { title: 'Président', text: 't', completion: 'ready', kind: 'bureau' }).list;
  d.resolutions = insertResolution(d.resolutions, 1, { title: 'Budget', text: 't', completion: 'ready' }).list;
  const r = publishAgenda(createEmptyPublications(), d, { notifiedAt: '2026-05-01', now: '2026-05-01T10:00:00.000Z' });
  const n = r.publications.notified;
  assert.equal(n.header.meetingType, 'extraordinaire');
  assert.deepEqual(n.items.map((i) => i.kind), ['bureau', null]);
  assert.equal('syndic' in n, false);
  assert.equal(JSON.stringify(n).includes('Comptes'), false);
  // Later edits do not rewrite the snapshot.
  d.meeting.type = 'ordinaire';
  assert.equal(n.header.meetingType, 'extraordinaire');
  // The snapshot round trips and older snapshots get defaults.
  const v = validatePublications(JSON.parse(JSON.stringify(r.publications)));
  assert.equal(v.ok, true);
  assert.deepEqual(v.publications, r.publications);
  const noType = JSON.parse(JSON.stringify(r.publications));
  delete noType.notified.header.meetingType;
  // Older snapshots keep loading with the defaults.
  const nt = validatePublications(noType);
  assert.equal(nt.ok, true);
  assert.equal(nt.publications.notified.header.meetingType, 'ordinaire');
  const badType = JSON.parse(JSON.stringify(r.publications));
  badType.notified.header.meetingType = 'x';
  assert.equal(validatePublications(badType).ok, false);
  const noKind = JSON.parse(JSON.stringify(r.publications));
  delete noKind.notified.items[0].kind;
  const nk = validatePublications(noKind);
  assert.equal(nk.ok, true);
  assert.equal(nk.publications.notified.items[0].kind, null);
  noKind.notified.items[0].kind = 5;
  assert.equal(validatePublications(noKind).ok, false);
});
