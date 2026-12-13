import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftRows, emptyRow, validateRegisterEdit, deletionEffects, applyRegisterEdit, editTotals } from '../../src/register-edit.js';
import { parseRegisterCsv, validateRegister } from '../../src/register.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry } from '../../src/attendance.js';

const HEAD = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux;Tantièmes Ascenseur';
function dossierWith(csv = `${HEAD}\nDupont;1,2;100;10\nMartin;3;200;0\nDurand;4;300;5\n`) {
  const d = createEmptyDossier();
  d.register = parseRegisterCsv(csv).register;
  return d;
}

test('draftRows gives editable text rows keeping ids; emptyRow has zero weights', () => {
  const d = dossierWith();
  const rows = draftRows(d.register);
  assert.deepEqual(rows[0], { id: 'h1', name: 'Dupont', grammaticalForm: 'singular', lots: '1,2', mailName: '', address: '', email: '', notificationChannel: 'lre', choiceDate: '', comment: '', weights: { 'Tantièmes Généraux': '100', 'Tantièmes Ascenseur': '10' } });
  assert.deepEqual(emptyRow(d.register.keys).weights, { 'Tantièmes Généraux': '0', 'Tantièmes Ascenseur': '0' });
  assert.equal(emptyRow(d.register.keys).id, null);
});

test('unchanged rows validate to the same register', () => {
  const d = dossierWith();
  const r = validateRegisterEdit(d, draftRows(d.register));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.register, d.register);
  assert.deepEqual(r.removedIds, []);
});

test('edit keeps id; add gets a fresh id never used before; delete removes', () => {
  const d = dossierWith();
  const rows = draftRows(d.register);
  rows[0].name = '  Dupont-Leroy ';
  rows[0].address = '1 rue A\n75001 Paris';
  rows[0].weights['Tantièmes Généraux'] = '110';
  rows.splice(2, 1); // delete h3
  const added = emptyRow(d.register.keys);
  Object.assign(added, { name: 'Nouveau', lots: '5, 6' });
  added.weights['Tantièmes Généraux'] = '90';
  rows.push(added);
  const r = validateRegisterEdit(d, rows);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.register.holders.map((h) => h.id), ['h1', 'h2', 'h4']);
  assert.equal(r.register.holders[0].name, 'Dupont-Leroy');
  assert.equal(r.register.holders[0].weights['Tantièmes Généraux'], 110);
  assert.deepEqual(r.register.holders[2].lots, ['5', '6']);
  assert.deepEqual(r.removedIds, ['h3']);
  assert.equal(validateRegister(r.register).ok, true);
});

test('a fresh id does not reuse the id of a holder deleted earlier but still referenced', () => {
  const d = dossierWith();
  d.attendance = setEntry(d.attendance, 'h3', { status: 'present' });
  const rows = draftRows(d.register).slice(0, 2); // h3 removed
  rows.push({ ...emptyRow(d.register.keys), name: 'X', lots: '9' });
  const r = validateRegisterEdit(d, rows);
  assert.equal(r.ok, true);
  assert.equal(r.register.holders[2].id, 'h4');
  // an id that only survives in a stale reference is skipped too
  const d2 = dossierWith();
  d2.correspondence.treatments['h4|r1|1'] = {};
  const rows2 = [...draftRows(d2.register), { ...emptyRow(d2.register.keys), name: 'Y', lots: '9' }];
  assert.equal(validateRegisterEdit(d2, rows2).register.holders[3].id, 'h5');
});

test('validation errors are French, all reported, nothing returned', () => {
  const d = dossierWith();
  const rows = draftRows(d.register);
  rows[0].name = '   ';
  rows[1].lots = '1';            // duplicate of h1
  rows[2].weights['Tantièmes Généraux'] = '12,5';
  rows[2].weights['Tantièmes Ascenseur'] = '20000000';
  const r = validateRegisterEdit(d, rows);
  assert.equal(r.ok, false);
  assert.equal(r.register, undefined);
  const text = r.errors.join('\n');
  assert.match(text, /Ligne 1 : nom du copropriétaire manquant/);
  assert.match(text, /Ligne 2 : le lot 1 est déjà attribué à la ligne 1/);
  assert.match(text, /Ligne 3 : tantièmes « Tantièmes Généraux » invalides/);
  assert.match(text, /Ligne 3 : tantièmes « Tantièmes Ascenseur » hors limites/);
});

test('blank lots, lot repeated in one row, blank weight are refused', () => {
  const d = dossierWith();
  let rows = draftRows(d.register);
  rows[0].lots = ' , ';
  assert.match(validateRegisterEdit(d, rows).errors.join(), /numéro de lot manquant/);
  rows = draftRows(d.register); rows[0].lots = '1,1';
  assert.match(validateRegisterEdit(d, rows).errors.join(), /lot 1 est répété/);
  rows = draftRows(d.register); rows[1].weights['Tantièmes Généraux'] = '';
  assert.match(validateRegisterEdit(d, rows).errors.join(), /tantièmes « Tantièmes Généraux » invalides/);
});

test('a register without keys cannot be edited', () => {
  const d = createEmptyDossier();
  const r = validateRegisterEdit(d, []);
  assert.equal(r.ok, true);
  assert.deepEqual(r.register, d.register);
  const rows = [{ id: null, name: 'A', lots: '1', address: '', comment: '', weights: {} }];
  assert.equal(validateRegisterEdit(d, rows).ok, false);
});

test('totals per key follow the rows, ignoring unparsable weights', () => {
  const d = dossierWith();
  const rows = draftRows(d.register);
  rows[0].weights['Tantièmes Généraux'] = 'abc';
  assert.deepEqual(editTotals(d.register.keys, rows), { 'Tantièmes Généraux': 500, 'Tantièmes Ascenseur': 15 });
});

test('deleting a holder with recorded ballots is refused', () => {
  const d = dossierWith();
  d.ballots.items.push({ id: 'b1', kind: 'ballot', entries: [{ holderId: 'h3' }] });
  const r = validateRegisterEdit(d, draftRows(d.register).slice(0, 2));
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /Durand.*scrutin/);
});

function linked() {
  const d = dossierWith();
  d.council.candidates.push({ id: 'c1', name: 'Durand', holderId: 'h3' }, { id: 'c2', name: 'Autre', holderId: 'h1' });
  d.council.nextId = 3;
  d.attendance = setEntry(d.attendance, 'h3', { status: 'present' });
  d.attendance = setEntry(d.attendance, 'h1', { status: 'represented', proxy: { type: 'holder', holderId: 'h3' } });
  d.attendance = setEntry(d.attendance, 'h2', { status: 'present' });
  d.correspondence.forms.push({ id: 'f1', holderId: 'h3', receivedOn: '2026-01-01', channel: 'post', sentOn: '', presumeSendDate: false, resolutionId: 'r1', round: 1, choice: 'pour', note: '' });
  d.correspondence.nextId = 2;
  d.correspondence.treatments['h3|r1|1'] = { formId: 'f1', treatment: null, choice: null, reason: '' };
  return d;
}

test('deletionEffects lists what is cleared, in French', () => {
  const d = linked();
  const lines = deletionEffects(d, ['h3']);
  const text = lines.join('\n');
  assert.match(text, /Durand/);
  assert.match(text, /1 lien\(s\) avec un candidat/);
  assert.match(text, /1 présence/);
  assert.match(text, /1 mandat/);
  assert.match(text, /1 formulaire/);
  assert.deepEqual(deletionEffects(dossierWith(), ['h3']).length, 0);
  assert.deepEqual(deletionEffects(d, []), []);
});

test('applyRegisterEdit clears linked data of removed holders only and still validates', () => {
  const d = linked();
  const rows = draftRows(d.register).slice(0, 2);
  const r = validateRegisterEdit(d, rows);
  const next = applyRegisterEdit(d, r.register, r.removedIds);
  assert.deepEqual(next.council.candidates.map((c) => c.holderId), [null, 'h1']);
  assert.equal(next.attendance.entries.h3, undefined);
  assert.equal(next.attendance.entries.h2.status, 'present');
  assert.equal(next.attendance.entries.h1.status, 'represented');
  assert.equal(next.attendance.entries.h1.proxy, null);
  assert.equal(next.correspondence.forms.length, 0);
  assert.deepEqual(next.correspondence.treatments, {});
  assert.equal(next.register.holders.length, 2);
  assert.equal(validateDossier(JSON.parse(JSON.stringify(next))).ok, true);
  assert.equal(d.register.holders.length, 3, 'input untouched');
});

test('applyRegisterEdit without removals keeps linked data and drops a stale ballot draft only if holders changed', () => {
  const d = linked();
  d.ballotDraft = { draft: {}, linking: null };
  const same = validateRegisterEdit(d, draftRows(d.register).map((r) => ({ ...r, name: r.name + '!' })));
  const n1 = applyRegisterEdit(d, same.register, same.removedIds);
  assert.equal(n1.attendance.entries.h3.status, 'present');
  assert.notEqual(n1.ballotDraft, null);
  const added = [...draftRows(d.register), { ...emptyRow(d.register.keys), name: 'Z', lots: '9' }];
  const r2 = validateRegisterEdit(d, added);
  assert.equal(applyRegisterEdit(d, r2.register, r2.removedIds).ballotDraft, null);
});

test('99: free edit carries grammaticalForm and mailName, rejects unknown forms', () => {
  const d = dossierWith();
  const rows = draftRows(d.register);
  rows[0].grammaticalForm = 'plural';
  rows[0].mailName = '  M. et Mme Dupont ';
  const r = validateRegisterEdit(d, rows);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.register.holders[0].grammaticalForm, 'plural');
  assert.equal(r.register.holders[0].mailName, 'M. et Mme Dupont');
  assert.equal(emptyRow(d.register.keys).grammaticalForm, 'singular');
  rows[0].grammaticalForm = 'other';
  assert.equal(validateRegisterEdit(d, rows).ok, false);
});

test('113: free edit carries e-mail, channel and choice date', () => {
  const d = dossierWith();
  const rows = draftRows(d.register);
  assert.deepEqual([rows[0].email, rows[0].notificationChannel, rows[0].choiceDate], ['', 'lre', '']);
  assert.deepEqual([emptyRow(d.register.keys).notificationChannel, emptyRow(d.register.keys).email], ['lre', '']);
  rows[0].email = ' a@example.org ';
  rows[0].notificationChannel = 'lrar';
  rows[0].choiceDate = '2026-03-05';
  const r = validateRegisterEdit(d, rows);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const h = r.register.holders[0];
  assert.deepEqual([h.email, h.notificationChannel, h.choiceDate], ['a@example.org', 'lrar', '2026-03-05']);
  rows[0].notificationChannel = 'fax';
  assert.equal(validateRegisterEdit(d, rows).ok, false);
});
