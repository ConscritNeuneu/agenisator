import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyCorrespondence, addForm, updateForm, deleteForm, formLateness, formsFor,
  validateCorrespondence, CHOICES,
} from '../../src/correspondence.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { parseRegisterCsv, applyRegister, replacementEffects } from '../../src/register.js';
import { publishAgenda } from '../../src/publications.js';
import { textComparison } from '../../src/correspondence-treatment.js';
import { insertResolution, updateResolution } from '../../src/resolutions.js';

function dossierWithEdition() {
  let d = createEmptyDossier();
  d.meeting.date = '2026-09-08'; // a Tuesday
  d.register = parseRegisterCsv('Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nA;1;10\nB;2;20\n').register;
  const ins = insertResolution(d.resolutions, 0, { title: 'Budget', text: 'Texte', completion: 'ready' });
  d.resolutions = ins.list;
  const pub = publishAgenda(d.publications, d, { notifiedAt: '2026-08-01', now: '2026-08-01T10:00:00Z' });
  d.publications = pub.publications;
  return d;
}
const base = (d) => ({
  holderId: 'h1', receivedOn: '2026-09-04', channel: 'post',
  resolutionId: d.resolutions.items[0].id, round: 1, choice: 'pour',
});
const add = (d, fields) => addForm(d.correspondence ?? createEmptyCorrespondence(), d, fields);

test('records a form per holder, edition, resolution and round, keeping the original choice', () => {
  const d = dossierWithEdition();
  const r = add(d, { ...base(d), choice: 'ambiguous', note: 'deux cases cochées' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.form.id, 'f1');
  assert.equal(r.form.choice, 'ambiguous');
  assert.equal(r.correspondence.forms.length, 1);
  assert.deepEqual(CHOICES, ['pour', 'contre', 'abstention', 'blank', 'ambiguous']);
  const r2 = addForm(r.correspondence, d, { ...base(d), round: 2, choice: 'contre' });
  assert.equal(r2.form.id, 'f2');
  assert.equal(formsFor(r2.correspondence, { holderId: 'h1', resolutionId: base(d).resolutionId, round: 2 }).length, 1);
  assert.equal(formsFor(r2.correspondence, { holderId: 'h1' }).length, 2);
});

test('refuses unknown holder, resolution, choice, channel, round and dates', () => {
  const d = dossierWithEdition();
  for (const bad of [
    { holderId: 'h9' }, { resolutionId: 'r99' }, { choice: 'oui' },
    { channel: 'pigeon' }, { round: 3 }, { receivedOn: '2026-02-30' }, { receivedOn: '' },
  ]) {
    const r = add(d, { ...base(d), ...bad });
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.ok(r.error);
  }
});

test('lateness: Tuesday 8 meeting accepts Friday 4 (three jours francs) and refuses Saturday 5', () => {
  const ok = formLateness({ channel: 'post', receivedOn: '2026-09-04' }, '2026-09-08');
  assert.equal(ok.status, 'on-time');
  assert.equal(ok.daysFrancs, 3);
  const late = formLateness({ channel: 'post', receivedOn: '2026-09-05' }, '2026-09-08');
  assert.equal(late.status, 'late');
  assert.equal(late.daysFrancs, 2);
  assert.equal(formLateness({ channel: 'post', receivedOn: '2026-09-08' }, '2026-09-08').status, 'late');
  assert.equal(formLateness({ channel: 'post', receivedOn: '2026-09-09' }, '2026-09-08').status, 'late');
  assert.equal(formLateness({ channel: 'post', receivedOn: '2026-09-04' }, '').status, 'unknown');
  assert.equal(late.deadline, '2026-09-04');
});

test('lateness handles month and year boundaries', () => {
  assert.equal(formLateness({ channel: 'post', receivedOn: '2026-12-28' }, '2027-01-01').status, 'on-time');
  assert.equal(formLateness({ channel: 'post', receivedOn: '2026-12-29' }, '2027-01-01').status, 'late');
});

test('email presumption: sent Friday, read on Sunday, presumed received on the sending day', () => {
  const f = { channel: 'email', receivedOn: '2026-09-06', sentOn: '2026-09-04', presumeSendDate: true };
  const l = formLateness(f, '2026-09-08');
  assert.equal(l.status, 'on-time');
  assert.equal(l.effectiveReceiptDate, '2026-09-04');
  const off = formLateness({ ...f, presumeSendDate: false }, '2026-09-08');
  assert.equal(off.status, 'late');
  assert.equal(off.effectiveReceiptDate, '2026-09-06');
  // The presumption never applies to post.
  assert.equal(formLateness({ channel: 'post', receivedOn: '2026-09-06', sentOn: '2026-09-04', presumeSendDate: true }, '2026-09-08').status, 'late');
});

test('a late form is still recorded and listed, not refused', () => {
  const d = dossierWithEdition();
  const r = add(d, { ...base(d), receivedOn: '2026-09-07' });
  assert.equal(r.ok, true);
});

test('update corrects a form; delete removes it', () => {
  const d = dossierWithEdition();
  const c = add(d, base(d)).correspondence;
  const u = updateForm(c, d, 'f1', { receivedOn: '2026-09-03' });
  assert.equal(u.ok, true);
  assert.equal(u.correspondence.forms[0].receivedOn, '2026-09-03');
  assert.equal(updateForm(c, d, 'f9', {}).ok, false);
  assert.equal(updateForm(c, d, 'f1', { choice: 'x' }).ok, false);
  assert.equal(deleteForm(c, 'f1').forms.length, 0);
});

test('republishing replaces the snapshot and keeps the forms, now read against the new text', () => {
  let d = dossierWithEdition();
  d.correspondence = add(d, base(d)).correspondence;
  d.resolutions = updateResolution(d.resolutions, d.resolutions.items[0].id, { text: 'Texte amendé' });
  const pub = publishAgenda(d.publications, d, { notifiedAt: '2026-08-20', now: '2026-08-20T10:00:00Z', confirmReplace: true });
  assert.equal(pub.status, 'replaced');
  d.publications = pub.publications;
  assert.equal(d.correspondence.forms.length, 1);
  assert.equal('editionId' in d.correspondence.forms[0], false);
  assert.equal(textComparison(d, d.resolutions.items[0]), 'unchanged');
  assert.equal(validateDossier(d).ok, true);
});

test('a form stays valid when its working resolution is deleted afterwards', () => {
  const d = dossierWithEdition();
  d.correspondence = add(d, base(d)).correspondence;
  d.resolutions = { ...d.resolutions, items: [] };
  assert.equal(validateDossier(d).ok, true);
});

test('JSON round trip preserves forms; imports with bad references are rejected', () => {
  const d = dossierWithEdition();
  d.correspondence = add(d, { ...base(d), note: 'n', channel: 'email', sentOn: '2026-09-03', presumeSendDate: true }).correspondence;
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.ok, true, back.errors?.join());
  assert.deepEqual(back.dossier.correspondence, d.correspondence);
  for (const mutate of [
    (x) => { x.correspondence.forms[0].holderId = 'h9'; },
    (x) => { x.publications.notified = null; },
    (x) => { x.correspondence.forms[0].resolutionId = 'zz'; },
    (x) => { x.correspondence.forms[0].choice = 'maybe'; },
    (x) => { x.correspondence.forms.push({ ...x.correspondence.forms[0] }); },
    (x) => { x.correspondence.nextId = 1; },
    (x) => { x.correspondence = 'junk'; },
  ]) {
    const bad = JSON.parse(JSON.stringify(d));
    mutate(bad);
    assert.equal(validateDossier(bad).ok, false);
  }
  // Older backups without the field load as empty.
  const old = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete old.correspondence;
  assert.deepEqual(validateDossier(old).dossier.correspondence, createEmptyCorrespondence());
  assert.equal(validateCorrespondence(createEmptyCorrespondence(), { register: d.register, publications: d.publications }).ok, true);
});

test('register replacement clears correspondence and the notified agenda, and says so', () => {
  const d = dossierWithEdition();
  d.correspondence = add(d, base(d)).correspondence;
  const next = applyRegister(d, parseRegisterCsv('Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nZ;1;5\n').register);
  assert.deepEqual(next.correspondence, createEmptyCorrespondence());
  assert.equal(next.publications.notified, null); // ticket 71
  assert.ok(replacementEffects(d).some((l) => /1 formulaire/.test(l)));
  assert.ok(!replacementEffects(createEmptyDossier()).some((l) => /formulaire\(s\) de correspondance/.test(l)));
});
