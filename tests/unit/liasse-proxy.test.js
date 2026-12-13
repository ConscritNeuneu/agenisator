import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier } from '../../src/dossier.js';
import { holderDocuments } from '../../src/liasse.js';
import { holderWording, HOLDER_WORDING, longDateWithDay, frTime, shareLines, identity, whenText, hostText, intentionRows, POUVOIR_LAW } from '../../src/liasse-proxy-text.js';

const res = (id, title, extra = {}) => ({ id, title, text: 'T', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...extra });

function dossier() {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', address: '9 rue Test\n75000 Ville', defaultAddress: '1 rue Défaut' };
  d.meeting = { ...d.meeting, date: '2026-04-13', openingTime: '18:45', place: 'Salle', host: 'Hôte' };
  d.register = { keys: ['Généraux', 'Garages'], holders: [
    { id: 'h1', name: 'Alpha', lots: ['1', '2'], address: '5 rue A\n75001 Ville', comment: '', weights: { Généraux: 1, Garages: 30 } },
    { id: 'h2', name: 'Beta', lots: ['3'], address: '', comment: '', weights: { Généraux: 2000, Garages: 0 } },
  ] };
  d.resolutions = { nextId: 5, items: [res('r1', 'Bureau', { kind: 'bureau' }), res('r2', 'Info', { rule: 'information' }), res('r3', 'Conseil', { kind: 'council' }), res('r4', 'Budget')] };
  d.council = { ...d.council, candidates: [{ id: 'c1', name: 'Ann' }, { id: 'c2', name: 'Bob' }] };
  return d;
}

test('date and time wording', () => {
  assert.equal(longDateWithDay('2026-04-13'), 'lundi 13 avril 2026');
  assert.equal(longDateWithDay('2026-11-01'), 'dimanche 1er novembre 2026');
  assert.equal(longDateWithDay(''), '');
  assert.equal(longDateWithDay('2026-02-30'), '');
  assert.equal(frTime('18:45'), '18\u00a0h\u00a045');
  assert.equal(frTime('09:05'), '9\u00a0h\u00a005');
  assert.equal(frTime(''), '');
});

test('identity: one-line address, lots, shares, building address', () => {
  const d = dossier();
  const a = identity(holderDocuments(d, 'h1'));
  assert.deepEqual(a, { name: 'Alpha', wording: holderWording('singular'), address: '5 rue A, 75001 Ville', lots: '1, 2', shares: ['1 tantième sur 2 001 (Généraux)', '30 tantièmes sur 30 (Garages)'], building: '9 rue Test, 75000 Ville' });
  // No own address: the default address; no building address: the default address as well.
  assert.equal(identity(holderDocuments(d, 'h2')).address, '1 rue Défaut');
  d.building.address = '';
  assert.equal(identity(holderDocuments(d, 'h1')).building, '1 rue Défaut');
  assert.deepEqual(shareLines([]), []);
});

test('meeting wording and missing parts', () => {
  const docs = holderDocuments(dossier(), 'h1');
  assert.equal(whenText(docs), 'lundi 13 avril 2026 à 18\u00a0h\u00a045');
  assert.equal(hostText(docs), 'Hôte, Salle');
  const d = dossier(); d.meeting.date = ''; d.meeting.host = '';
  const x = holderDocuments(d, 'h1');
  assert.equal(whenText(x), 'à 18\u00a0h\u00a045');
  assert.equal(hostText(x), 'Salle');
});

test('intentions rows: exactly the non-struck rows, council candidates expanded', () => {
  const rows = intentionRows(holderDocuments(dossier(), 'h1'));
  assert.deepEqual(rows.map((r) => r.label), ['03 A', '03 B', '04']);
  assert.match(rows[0].title, /candidature de Ann/);
  assert.equal(rows[2].title, 'Budget');
  const d = dossier(); d.council.candidates = [];
  assert.deepEqual(intentionRows(holderDocuments(d, 'h1')).map((r) => r.label), ['03', '04']);
});

test('legal note cites the 1965 law, not 1985', () => {
  assert.match(POUVOIR_LAW.heading, /10 juillet 1965/);
  assert.doesNotMatch(JSON.stringify(POUVOIR_LAW), /1985/);
});

test('legal note quotes the persons barred from holding a proxy', () => {
  assert.equal(POUVOIR_LAW.syndicList.length, 4);
  assert.match(POUVOIR_LAW.syndicList[1], /ascendants et descendants du syndic/);
  assert.match(POUVOIR_LAW.paragraphs[0], /ne soit pas interdit par le mandat\. \[\.\.\.\] Lorsque le syndic/);
});

// Ticket 99: formal name and grammatical form.
test('99: formal name falls back to the short name and feeds the recipient', () => {
  const d = dossier();
  assert.equal(holderDocuments(d, 'h1').holder.formalName, 'Alpha');
  d.register.holders[0].mailName = 'M. et Mme Alpha';
  const docs = holderDocuments(d, 'h1');
  assert.equal(docs.recipient[0], 'M. et Mme Alpha');
  assert.equal(docs.holder.name, 'Alpha');
  assert.equal(identity(docs).name, 'M. et Mme Alpha');
});

test('99: holder wording is one lookup keyed by grammatical form', () => {
  assert.deepEqual(Object.keys(HOLDER_WORDING).sort(), ['plural', 'singular']);
  const keys = Object.keys(HOLDER_WORDING.singular).sort();
  assert.deepEqual(Object.keys(HOLDER_WORDING.plural).sort(), keys);
  assert.equal(holderWording('plural').soussigne, 'Nous soussignés');
  assert.equal(holderWording('plural').lotsLabel, 'Copropriétaires des lots');
  assert.equal(holderWording('plural').wishes, 'souhaitent émettre');
  assert.equal(holderWording('singular').soussigne, 'Je soussigné(e)');
  assert.equal(holderWording('unknown'), HOLDER_WORDING.singular);
  const d = dossier();
  d.register.holders[1].grammaticalForm = 'plural';
  assert.equal(identity(holderDocuments(d, 'h2')).wording.mandataire, 'Constituons pour mandataire :');
  assert.equal(identity(holderDocuments(d, 'h1')).wording.mandataire, 'Constitue pour mandataire :');
});
