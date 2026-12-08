import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyCorrespondence, addForm, validateCorrespondence } from '../../src/correspondence.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { parseRegisterCsv } from '../../src/register.js';
import { publishAgenda } from '../../src/publications.js';
import { insertResolution } from '../../src/resolutions.js';
import { batchItems, prefillBatch, planBatch, applyBatch, holderRounds, deleteHolderRound } from '../../src/correspondence-batch.js';

function dossier() {
  const d = createEmptyDossier();
  d.meeting.date = '2026-09-08';
  d.register = parseRegisterCsv('Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nA;1;10\nB;2;20\n').register;
  for (const [title, rule] of [['Budget', undefined], ['Travaux', undefined], ['Point divers', 'information']]) {
    const ins = insertResolution(d.resolutions, d.resolutions.items.length, { title, text: 'Texte', completion: 'ready' });
    d.resolutions = ins.list;
    if (rule) d.resolutions.items.at(-1).rule = rule;
  }
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-08-01', now: '2026-08-01T10:00:00Z' }).publications;
  return d;
}
const header = { channel: 'post', receivedOn: '2026-09-04', sentOn: '', presumeSendDate: false, note: '' };
const input = (d, choices, extra = {}) => ({ holderId: 'h1', round: 1, header, choices, ...extra });
const ids = (d) => batchItems(d.publications.notified).map((i) => i.id);

test('offers the edition items except information points, in agenda order', () => {
  const d = dossier();
  const items = batchItems(d.publications.notified);
  assert.deepEqual(items.map((i) => i.title), ['Budget', 'Travaux']);
  assert.equal(d.publications.notified.items.length, 3);
});

test('creates one form per answered row with shared header, skipping unanswered rows', () => {
  const d = dossier();
  const [a, b] = ids(d);
  const r = applyBatch(createEmptyCorrespondence(), d, input(d, { [a]: 'pour', [b]: '' }));
  assert.equal(r.ok, true, r.error);
  assert.equal(r.created, 1);
  assert.equal(r.correspondence.forms.length, 1);
  // Same shape as a form added one at a time.
  const single = addForm(createEmptyCorrespondence(), d, { ...header, holderId: 'h1', resolutionId: a, round: 1, choice: 'pour' });
  assert.deepEqual(r.correspondence.forms[0], single.form);
  assert.equal(validateCorrespondence(r.correspondence, d).ok, true);
});

test('records several rows in one commit with consecutive ids and the chosen round', () => {
  const d = dossier();
  const [a, b] = ids(d);
  const r = applyBatch(createEmptyCorrespondence(), d, input(d, { [a]: 'contre', [b]: 'blank' }, { round: 2 }));
  assert.deepEqual(r.correspondence.forms.map((f) => [f.id, f.resolutionId, f.choice, f.round]), [['f1', a, 'contre', 2], ['f2', b, 'blank', 2]]);
  assert.equal(r.correspondence.nextId, 3);
});

test('refuses information points and unknown items', () => {
  const d = dossier();
  const info = d.publications.notified.items.find((i) => i.rule === 'information').id;
  assert.equal(applyBatch(createEmptyCorrespondence(), d, input(d, { [info]: 'pour' })).ok, false);
  assert.equal(applyBatch(createEmptyCorrespondence(), d, input(d, { r99: 'pour' })).ok, false);
});

test('an invalid header applies nothing, even for rows that were valid', () => {
  const d = dossier();
  const [a, b] = ids(d);
  const base = applyBatch(createEmptyCorrespondence(), d, input(d, { [a]: 'pour' })).correspondence;
  const r = applyBatch(base, d, input(d, { [a]: 'contre', [b]: 'pour' }, { header: { ...header, receivedOn: '' } }));
  assert.equal(r.ok, false);
  assert.match(r.error, /Date de réception/);
  assert.equal(r.correspondence, base);
});

test('prefill, update, add and clear in one batch; deletes are planned for confirmation', () => {
  const d = dossier();
  const [a, b] = ids(d);
  let corr = applyBatch(createEmptyCorrespondence(), d, input(d, { [a]: 'pour' })).correspondence;
  const pre = prefillBatch(corr, d.publications.notified, { holderId: 'h1', round: 1 });
  assert.deepEqual(pre.rows[a], { choice: 'pour', formId: 'f1', duplicate: false });
  assert.deepEqual(pre.rows[b], { choice: '', formId: null, duplicate: false });
  assert.equal(pre.header.receivedOn, '2026-09-04');
  assert.equal(prefillBatch(corr, d.publications.notified, { holderId: 'h1', round: 2 }).header, null);
  assert.equal(prefillBatch(corr, d.publications.notified, { holderId: 'h2', round: 1 }).rows[a].formId, null);

  const upd = applyBatch(corr, d, input(d, { [a]: 'contre', [b]: 'abstention' }));
  assert.deepEqual([upd.created, upd.updated, upd.deleted], [1, 1, 0]);
  assert.equal(upd.correspondence.forms.find((f) => f.id === 'f1').choice, 'contre');
  assert.equal(upd.correspondence.forms.find((f) => f.id === 'f2').resolutionId, b);

  const plan = planBatch(upd.correspondence, d, input(d, { [a]: '', [b]: 'abstention' }));
  assert.deepEqual(plan, { creates: [], updates: [], deletes: ['f1'], error: null });
  const del = applyBatch(upd.correspondence, d, input(d, { [a]: '', [b]: 'abstention' }));
  assert.equal(del.deleted, 1);
  assert.deepEqual(del.correspondence.forms.map((f) => f.id), ['f2']);
});

test('unchanged batch is a no-op and keeps the same object', () => {
  const d = dossier();
  const [a] = ids(d);
  const corr = applyBatch(createEmptyCorrespondence(), d, input(d, { [a]: 'pour' })).correspondence;
  const r = applyBatch(corr, d, input(d, { [a]: 'pour' }));
  assert.equal(r.correspondence, corr);
  assert.deepEqual([r.created, r.updated, r.deleted], [0, 0, 0]);
});

test('a row with duplicate forms is left alone; other holders and rounds are untouched; deleting removes treatments', () => {
  const d = dossier();
  const [a, b] = ids(d);
  const mk = (corr, hid, rid, round, choice) => addForm(corr, d, { ...header, holderId: hid, resolutionId: rid, round, choice }).correspondence;
  let corr = createEmptyCorrespondence();
  corr = mk(corr, 'h1', a, 1, 'pour'); corr = mk(corr, 'h1', a, 1, 'contre'); // duplicates
  corr = mk(corr, 'h1', b, 1, 'pour'); corr = mk(corr, 'h2', b, 1, 'pour'); corr = mk(corr, 'h1', b, 2, 'pour');
  assert.equal(prefillBatch(corr, d.publications.notified, { holderId: 'h1', round: 1 }).rows[a].duplicate, true);
  corr = { ...corr, treatments: { x: { formId: 'f3' } } };
  const r = applyBatch(corr, d, input(d, { [a]: '', [b]: '' }));
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.correspondence.forms.map((f) => f.id), ['f1', 'f2', 'f4', 'f5']);
  assert.deepEqual(r.correspondence.treatments, {});
});

test('holderRounds gives one row per holder and round with the answer count; deleteHolderRound removes only that row', () => {
  const d = dossier();
  const [a, b] = ids(d);
  let corr = applyBatch(createEmptyCorrespondence(), d, input(d, { [a]: 'pour', [b]: 'contre' })).correspondence;
  corr = applyBatch(corr, d, input(d, { [a]: 'abstention' }, { round: 2 })).correspondence;
  corr = applyBatch(corr, d, input(d, { [a]: 'pour' }, { holderId: 'h2' })).correspondence;
  const rows = holderRounds(corr);
  assert.deepEqual(rows.map((r) => [r.holderId, r.round, r.answers]), [['h1', 1, 2], ['h1', 2, 1], ['h2', 1, 1]]);
  assert.equal(rows[0].receivedOn, '2026-09-04');
  const next = deleteHolderRound(corr, { holderId: 'h1', round: 1 });
  assert.deepEqual(holderRounds(next).map((r) => [r.holderId, r.round]), [['h1', 2], ['h2', 1]]);
  assert.equal(corr.forms.length, 4, 'input untouched');
});

test('a batch needs a notified agenda', () => {
  const d = dossier();
  d.publications = { notified: null };
  const r = applyBatch(createEmptyCorrespondence(), d, input(d, {}));
  assert.equal(r.ok, false);
  assert.match(r.error, /publiez/);
});
