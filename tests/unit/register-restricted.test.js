import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restrictedDraft, applyRestrictedEdit, splitPreview } from '../../src/register-restricted.js';
import { parseRegisterCsv, validateRegister } from '../../src/register.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { setEntry } from '../../src/attendance.js';

const G = 'Tantièmes Généraux';
const A = 'Tantièmes Ascenseur';
const HEAD = `Nom du copropriétaire;Numéro des lots;${G};${A};Tantièmes Eau`;
function dossierWith() {
  const d = createEmptyDossier();
  d.register = parseRegisterCsv(`${HEAD}\nDupont;1,2,3;100;10;7\nMartin;4;200;0;0\nDurand;5,6;300;5;3\n`).register;
  return d;
}
const total = (reg, k) => reg.holders.reduce((s, h) => s + h.weights[k], 0);
const split = (over = {}) => ({ holderId: 'h1', lots: ['2'], name: 'Acheteur', address: '', weights: { [G]: '30', [A]: '0', 'Tantièmes Eau': '7' }, ...over });

test('draft holds names and addresses only', () => {
  const d = dossierWith();
  assert.deepEqual(restrictedDraft(d.register), [
    { id: 'h1', name: 'Dupont', grammaticalForm: 'singular', mailName: '', address: '', email: '', notificationChannel: 'lre', choiceDate: '' },
    { id: 'h2', name: 'Martin', grammaticalForm: 'singular', mailName: '', address: '', email: '', notificationChannel: 'lre', choiceDate: '' },
    { id: 'h3', name: 'Durand', grammaticalForm: 'singular', mailName: '', address: '', email: '', notificationChannel: 'lre', choiceDate: '' },
  ]);
});

test('rename and address edit change only those fields', () => {
  const d = dossierWith();
  const rows = restrictedDraft(d.register);
  rows[1].name = ' Martin-Roux '; rows[1].address = '1 rue A\n  75001 Paris\n';
  const r = applyRestrictedEdit(d, rows, null);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.dossier.register.holders[1].name, 'Martin-Roux');
  assert.equal(r.dossier.register.holders[1].address, '1 rue A\n75001 Paris');
  assert.deepEqual(r.dossier.register.holders[0], d.register.holders[0]);
  assert.deepEqual(r.dossier.register.holders[1].lots, ['4']);
  assert.equal(r.dossier.register.holders[1].weights[G], 200);
});

test('empty name is refused', () => {
  const d = dossierWith();
  const rows = restrictedDraft(d.register); rows[0].name = ' ';
  const r = applyRestrictedEdit(d, rows, null);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /nom/);
});

test('split moves lots and weights, keeps totals per key, new id right after the original', () => {
  const d = dossierWith();
  const r = applyRestrictedEdit(d, restrictedDraft(d.register), split({ address: '2 rue B' }));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const h = r.dossier.register.holders;
  assert.deepEqual(h.map((x) => x.id), ['h1', 'h4', 'h2', 'h3']);
  assert.deepEqual(h[0].lots, ['1', '3']);
  assert.deepEqual(h[1].lots, ['2']);
  assert.equal(h[1].name, 'Acheteur');
  assert.equal(h[1].address, '2 rue B');
  // key with partial transfer, zero transfer, full-weight transfer
  assert.deepEqual([h[0].weights[G], h[1].weights[G]], [70, 30]);
  assert.deepEqual([h[0].weights[A], h[1].weights[A]], [10, 0]);
  assert.deepEqual([h[0].weights['Tantièmes Eau'], h[1].weights['Tantièmes Eau']], [0, 7]);
  for (const k of d.register.keys) assert.equal(total(r.dossier.register, k), total(d.register, k));
  assert.equal(validateRegister(r.dossier.register).ok, true);
});

test('split keeps linked data with the original; id is never reused; ballot draft dropped', () => {
  const d = dossierWith();
  d.attendance = setEntry(d.attendance, 'h1', { status: 'present' });
  d.council.candidates.push({ id: 'c1', name: 'Dupont', holderId: 'h1' });
  d.ballotDraft = { x: 1 };
  d.notes = 'trace h9';
  const r = applyRestrictedEdit(d, restrictedDraft(d.register), split());
  assert.equal(r.dossier.register.holders[1].id, 'h10');
  assert.equal(r.dossier.attendance.entries.h1.status, 'present');
  assert.equal(r.dossier.council.candidates[0].holderId, 'h1');
  assert.equal(r.dossier.ballotDraft, null);
  assert.equal(JSON.stringify(r.dossier.attendance), JSON.stringify(d.attendance));
});

test('split together with a rename in the same save', () => {
  const d = dossierWith();
  const rows = restrictedDraft(d.register); rows[0].name = 'Dupont SCI';
  const r = applyRestrictedEdit(d, rows, split());
  assert.equal(r.dossier.register.holders[0].name, 'Dupont SCI');
});

test('split refused: all lots, no lot, foreign lot, too much weight, bad weight, missing name', () => {
  const d = dossierWith();
  const rows = restrictedDraft(d.register);
  const bad = (over, re) => {
    const r = applyRestrictedEdit(d, rows, split(over));
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.match(r.errors.join(' '), re);
  };
  bad({ lots: ['1', '2', '3'] }, /tous les lots/);
  bad({ lots: [] }, /au moins un lot/);
  bad({ lots: ['5'] }, /n'appartient pas/);
  bad({ weights: { [G]: '101', [A]: '0', 'Tantièmes Eau': '0' } }, /Tantièmes Généraux.*100/);
  bad({ weights: { [G]: '-1', [A]: '0', 'Tantièmes Eau': '0' } }, /invalide/);
  bad({ weights: { [G]: '1.5', [A]: '0', 'Tantièmes Eau': '0' } }, /invalide/);
  bad({ weights: { [G]: '1', [A]: '0' } }, /invalide/);
  bad({ name: '  ' }, /nom/);
  bad({ holderId: 'h2', lots: ['4'] }, /au moins deux lots/);
  bad({ holderId: 'h99' }, /introuvable/);
});

test('splitPreview gives the remaining weights, never negative', () => {
  const d = dossierWith();
  assert.deepEqual(splitPreview(d.register, 'h1', { [G]: '30', [A]: 'x', 'Tantièmes Eau': '7' }),
    { [G]: 70, [A]: null, 'Tantièmes Eau': 0 });
  assert.equal(splitPreview(d.register, 'h1', { [G]: '500' })[G], null);
});

test('input dossier is not mutated', () => {
  const d = dossierWith();
  const copy = JSON.stringify(d);
  applyRestrictedEdit(d, restrictedDraft(d.register), split());
  assert.equal(JSON.stringify(d), copy);
});

test('99: restricted edit keeps and edits grammaticalForm and mailName; a split holder takes its own values', () => {
  const d = dossierWith();
  const rows = restrictedDraft(d.register);
  rows[0].grammaticalForm = 'plural';
  rows[0].mailName = ' M. et Mme Dupont ';
  const r = applyRestrictedEdit(d, rows, { holderId: 'h1', lots: ['3'], name: 'Nouveau', grammaticalForm: 'plural', mailName: 'Les Nouveau', address: '', weights: { [G]: '10', [A]: '0', 'Tantièmes Eau': '0' } });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const [h1, added] = r.dossier.register.holders;
  assert.equal(h1.grammaticalForm, 'plural');
  assert.equal(h1.mailName, 'M. et Mme Dupont');
  assert.equal(added.grammaticalForm, 'plural');
  assert.equal(added.mailName, 'Les Nouveau');
  const plain = applyRestrictedEdit(d, restrictedDraft(d.register), { holderId: 'h1', lots: ['3'], name: 'N', address: '', weights: { [G]: '1', [A]: '0', 'Tantièmes Eau': '0' } });
  assert.equal(plain.dossier.register.holders[1].grammaticalForm, 'singular');
  assert.equal(plain.dossier.register.holders[1].mailName, '');
  rows[1].grammaticalForm = 'legal';
  assert.equal(applyRestrictedEdit(d, rows, null).ok, false);
});

test('113: restricted edit and split carry e-mail, channel and choice date', () => {
  const d = dossierWith();
  const rows = restrictedDraft(d.register);
  assert.deepEqual([rows[0].email, rows[0].notificationChannel, rows[0].choiceDate], ['', 'lre', '']);
  rows[0].email = 'a@example.org';
  rows[0].notificationChannel = 'lrar';
  rows[0].choiceDate = '2026-03-05';
  const r = applyRestrictedEdit(d, rows, split({ email: ' n@example.org ', notificationChannel: 'lrar', choiceDate: '2026-04-01' }));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const [h1, added] = r.dossier.register.holders;
  assert.deepEqual([h1.email, h1.notificationChannel, h1.choiceDate], ['a@example.org', 'lrar', '2026-03-05']);
  assert.deepEqual([added.email, added.notificationChannel, added.choiceDate], ['n@example.org', 'lrar', '2026-04-01']);
  const plain = applyRestrictedEdit(d, restrictedDraft(d.register), split());
  const h = plain.dossier.register.holders[1];
  assert.deepEqual([h.email, h.notificationChannel, h.choiceDate], ['', 'lre', '']);
  const bad = restrictedDraft(d.register);
  bad[0].notificationChannel = 'fax';
  assert.equal(applyRestrictedEdit(d, bad, null).ok, false);
});
