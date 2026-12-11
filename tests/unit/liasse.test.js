import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier } from '../../src/dossier.js';
import { publishAgenda } from '../../src/publications.js';
import { liasseSource, holderDocuments, voteRows, mailInDeadline, annexTree, holdersWithoutAddress } from '../../src/liasse.js';

const res = (id, title, extra = {}) => ({ id, title, text: 'Texte', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...extra });

function dossier() {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', defaultAddress: '1 rue Test\n75000 Ville' };
  d.syndic = { ...d.syndic, name: 'Syndic Exemple', address: '', volunteer: true };
  d.meeting = { ...d.meeting, date: '2026-04-13', openingTime: '18:00', place: 'Salle', host: 'Hôte', type: 'extraordinaire', annexes: 'Comptes\n- Bilan\n\n- Annexe\nPlan' };
  d.register = {
    keys: ['Généraux', 'Ascenseur', 'Garages'],
    holders: [
      { id: 'h1', name: 'Alpha', lots: ['1', '2'], address: '5 rue A\n75001 Ville', comment: '', weights: { Généraux: 100, Ascenseur: 0, Garages: 30 } },
      { id: 'h2', name: 'Beta', lots: ['3'], address: '', comment: '', weights: { Généraux: 200, Ascenseur: 50, Garages: 0 } },
    ],
  };
  d.resolutions = { nextId: 5, items: [
    res('r1', 'Bureau', { kind: 'bureau' }),
    res('r2', 'Information', { rule: 'information' }),
    res('r3', 'Conseil', { kind: 'council' }),
    res('r4', 'Budget'),
  ] };
  return d;
}

test('mailInDeadline is the meeting date minus four days', () => {
  assert.equal(mailInDeadline('2026-04-13'), '2026-04-09');
  assert.equal(mailInDeadline('2026-03-02'), '2026-02-26');
  assert.equal(mailInDeadline('2026-01-03'), '2025-12-30');
  assert.equal(mailInDeadline('2024-03-02'), '2024-02-27');
  assert.equal(mailInDeadline(''), null);
  assert.equal(mailInDeadline('2026-02-30'), null);
});

test('shares list non-zero weights in register key order with totals', () => {
  const d = dossier();
  assert.deepEqual(holderDocuments(d, 'h1').shares, [
    { key: 'Généraux', weight: 100, total: 300 }, { key: 'Garages', weight: 30, total: 30 }]);
  assert.deepEqual(holderDocuments(d, 'h2').shares.map((s) => s.key), ['Généraux', 'Ascenseur']);
  assert.equal(holderDocuments(d, 'nope'), null);
});

test('recipient uses the own address, else the default address', () => {
  const d = dossier();
  assert.deepEqual(holderDocuments(d, 'h1').recipient, ['Alpha', '5 rue A', '75001 Ville']);
  assert.deepEqual(holderDocuments(d, 'h2').recipient, ['Beta', '1 rue Test', '75000 Ville']);
  d.building.defaultAddress = '';
  assert.deepEqual(holderDocuments(d, 'h2').recipient, ['Beta']);
  assert.deepEqual(holdersWithoutAddress(d).map((h) => h.id), ['h2']);
  d.building.defaultAddress = 'x';
  assert.deepEqual(holdersWithoutAddress(d), []);
});

test('header, syndic, signature, sender, annexes, deadline and letter date', () => {
  const d = dossier();
  const x = holderDocuments(d, 'h1');
  assert.equal(x.draft, true);
  assert.equal(x.letterDate, null);
  assert.deepEqual(x.meeting, { date: '2026-04-13', openingTime: '18:00', place: 'Salle', host: 'Hôte', type: 'extraordinaire', accountingYear: null });
  assert.deepEqual(x.syndic.address, ['1 rue Test', '75000 Ville']);
  assert.equal(x.signature, 'Syndic Exemple, syndic bénévole');
  d.syndic.volunteer = false;
  d.syndic.address = '9 rue S';
  const y = holderDocuments(d, 'h1');
  assert.equal(y.signature, 'Syndic Exemple, syndic');
  assert.deepEqual(y.syndic.address, ['9 rue S']);
  assert.deepEqual(y.sender, ['Syndicat des copropriétaires', 'Résidence Test', '1 rue Test', '75000 Ville']);
  assert.deepEqual(y.building, { name: 'Résidence Test', address: ['1 rue Test', '75000 Ville'] });
  assert.equal(y.mailInDeadline, '2026-04-09');
  assert.deepEqual(y.annexes, [{ text: 'Comptes', children: ['Bilan', 'Annexe'] }, { text: 'Plan', children: [] }]);
  assert.deepEqual(annexTree('- seul'), [{ text: 'seul', children: [] }]);
});

test('source: the working agenda is a draft, the notified snapshot is not and stays frozen', () => {
  const d = dossier();
  const s = liasseSource(d);
  assert.equal(s.draft, true);
  assert.equal(s.agenda.items.length, 4);
  const r = publishAgenda(d.publications, d, { notifiedAt: '2026-03-01', now: 'now' });
  d.publications = r.publications;
  d.meeting.place = 'Ailleurs';
  d.resolutions.items[3].title = 'Changé';
  const n = holderDocuments(d, 'h1');
  assert.equal(n.draft, false);
  assert.equal(n.letterDate, '2026-03-01');
  assert.equal(n.meeting.place, 'Salle');
  assert.equal(n.voteRows[3].title, 'Budget');
  assert.equal(n.meeting.type, 'extraordinaire');
});

test('voteRows strike information and bureau only, with the kind frozen in the snapshot', () => {
  const d = dossier();
  const rows = voteRows(liasseSource(d), d.council, new Map(d.resolutions.items.map((r) => [r.id, r.kind ?? null])));
  assert.deepEqual(rows.map((r) => [r.label, r.struck]), [['1', true], ['2', true], ['3', false], ['4', false]]);
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-03-01', now: 'n' }).publications;
  assert.deepEqual(voteRows(liasseSource(d), d.council).map((r) => r.struck), [true, true, false, false]);
});

test('voteRows keeps headings and expands the council resolution per candidate', () => {
  const d = dossier();
  const source = () => liasseSource(d);
  const kinds = new Map([['r3', 'council']]);
  // 0 candidates: the single item row
  assert.deepEqual(voteRows(source(), d.council, kinds).filter((r) => r.id === 'r3').map((r) => [r.label, r.title]), [['3', 'Conseil']]);
  // 1 candidate
  d.council = { nextId: 2, seats: 1, candidates: [{ id: 'c1', name: 'Alpha', holderId: null }] };
  assert.deepEqual(voteRows(source(), d.council, kinds).filter((r) => r.id === 'r3').map((r) => [r.label, r.title]), [['3', 'Conseil – candidature de Alpha']]);
  // several
  d.council = { nextId: 3, seats: 2, candidates: [{ id: 'c1', name: 'Alpha', holderId: null }, { id: 'c2', name: 'Beta', holderId: null }] };
  const rows = voteRows(source(), d.council, kinds);
  assert.deepEqual(rows.filter((r) => r.id === 'r3').map((r) => [r.label, r.title, r.struck]), [['3 A', 'Conseil – candidature de Alpha', false], ['3 B', 'Conseil – candidature de Beta', false]]);
  assert.equal(rows.length, 5);
});
