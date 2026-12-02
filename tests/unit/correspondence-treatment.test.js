import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { publishAgenda } from '../../src/publications.js';
import { addForm, deleteForm } from '../../src/correspondence.js';
import {
  setAmendmentDecision, confirmCandidateForm, clearCandidateConfirmation, chooseForm, overrideTreatment, clearTreatmentOverride, correspondenceReview,
} from '../../src/correspondence-treatment.js';
import { startDraft, startSecondRound, setChoice, setParticipation, setInCollege, recordBallot, calculateDraft, confirmCollege } from '../../src/ballots.js';
import { buildMinutes } from '../../src/pv.js';
import { createEmptyMinutes } from '../../src/minutes.js';

const KEYS = ['Tantièmes Généraux'];
const NOW = new Date(2026, 11, 2, 14, 35);
const res = (id, rule, extra = {}) => ({
  id, title: `Titre ${id}`, text: `Texte ${id}`, rule, keyId: null, recurrent: false, completion: 'ready',
  groupId: null, templateId: null, ...extra,
});

// Six holders, T = 300. h1..h4 present; h5 and h6 absent. Agenda published; meeting on Tuesday 2026-09-08.
function setup(rule = 'art26', status = {}) {
  const d = createEmptyDossier();
  d.meeting.date = '2026-09-08';
  const weights = [50, 50, 40, 40, 60, 60];
  d.register = { keys: KEYS, holders: weights.map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w } })) };
  d.resolutions = { nextId: 2, items: [res('r1', rule)] };
  let a = createEmptyAttendance();
  for (let i = 1; i <= 4; i++) a = setEntry(a, `h${i}`, { status: 'present' });
  for (const [id, s] of Object.entries(status)) a = setEntry(a, id, s);
  d.attendance = a;
  d.publications = publishAgenda(d.publications, d, { notifiedAt: '2026-08-01', now: '2026-08-01T10:00:00Z' }).publications;
  return d;
}
function form(d, over = {}) {
  const r = addForm(d.correspondence, d, {
    holderId: 'h5', receivedOn: '2026-09-01', channel: 'post', editionId: 'e1', resolutionId: 'r1', round: 1, choice: 'abstention', ...over,
  });
  assert.equal(r.ok, true, r.error);
  return { ...d, correspondence: r.correspondence };
}
const amend = (d, status) => {
  const r = setAmendmentDecision(d.correspondence, d, { editionId: 'e1', resolutionId: 'r1', status, note: '' });
  assert.equal(r.ok, true);
  return { ...d, correspondence: r.correspondence };
};
const edit = (d) => ({ ...d, resolutions: { ...d.resolutions, items: [{ ...d.resolutions.items[0], text: 'Texte modifié en séance' }] } });
const entry = (draft, id) => draft.entries.find((e) => e.holderId === id);
// h1, h2 pour; h3, h4 contre; whoever else participates abstains.
function fill(draft, pour = ['h1', 'h2'], contre = ['h3', 'h4']) {
  let x = draft;
  for (const e of x.entries) if (e.participating && e.correspondence?.treatment !== 'counted') x = setChoice(x, e.holderId, pour.includes(e.holderId) ? 'pour' : contre.includes(e.holderId) ? 'contre' : 'abstention');
  return x;
}

test('spec case: a counted correspondence abstention raises V to 5 and blocks 26-1; a défaillant keeps V at 4', () => {
  const counted = form(setup());
  const a = fill(startDraft(counted, 'r1').draft);
  assert.equal(entry(a, 'h5').participating, true);
  assert.equal(entry(a, 'h5').choice, 'abstention');
  const ca = calculateDraft(a);
  assert.equal(ca.V, 5);
  assert.equal(ca.passerelle.eligible, false);

  // Amended text and a favourable form: assimilé à défaillant.
  const amended = amend(edit(form(setup(), { choice: 'pour' })), 'amendment');
  const b = fill(startDraft(amended, 'r1').draft);
  assert.equal(entry(b, 'h5').participating, false);
  assert.equal(entry(b, 'h5').correspondence.treatment, 'defaillant');
  const cb = calculateDraft(b);
  assert.equal(cb.V, 4);
  assert.equal(cb.N, 6);
  assert.equal(cb.T, 300);
  assert.equal(cb.passerelle.eligible, true);
});

test('unchanged text counts pour, contre and abstention as received', () => {
  for (const choice of ['pour', 'contre', 'abstention']) {
    const d = form(setup(), { choice });
    const e = entry(startDraft(d, 'r1').draft, 'h5');
    assert.equal(e.participating, true);
    assert.equal(e.choice, choice);
    assert.equal(e.correspondence.treatment, 'counted');
  }
});

test('a counted correspondence choice cannot be edited in the dialog but participation can be set aside', () => {
  const d = form(setup(), { choice: 'contre' });
  let draft = startDraft(d, 'r1').draft;
  draft = setChoice(draft, 'h5', 'pour');
  assert.equal(entry(draft, 'h5').choice, 'contre');
  draft = setParticipation(draft, 'h5', false);
  assert.equal(entry(draft, 'h5').participating, false);
  draft = setParticipation(draft, 'h5', true);
  assert.equal(entry(draft, 'h5').choice, 'contre', 'restored when back to the proposal');
});

test('changed text asks for a qualification before counting; a correction keeps the choice, an amendment keeps contre and abstention with a flag', () => {
  const changed = edit(form(setup(), { choice: 'contre' }));
  let e = entry(startDraft(changed, 'r1').draft, 'h5');
  assert.equal(e.participating, false);
  assert.equal(e.correspondence.pending, true);
  assert.match(e.reason, /amendement ou .* correction/);

  e = entry(startDraft(amend(changed, 'correction'), 'r1').draft, 'h5');
  assert.equal(e.correspondence.treatment, 'counted');
  assert.equal(e.choice, 'contre');

  e = entry(startDraft(amend(changed, 'amendment'), 'r1').draft, 'h5');
  assert.equal(e.correspondence.treatment, 'counted');
  assert.deepEqual(e.correspondence.flags, ['scope-review']);
  assert.equal(e.choice, 'contre');
});

test('a present holder or an effective proxy supersedes the form, which is retained with the reason', () => {
  for (const status of [{ status: 'present' }, { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } }]) {
    const d = form(setup('art26', { h5: status }), { choice: 'pour' });
    const e = entry(startDraft(d, 'r1').draft, 'h5');
    assert.equal(e.participating, true);
    assert.equal(e.choice, null, 'the in-session choice is still to enter');
    assert.equal(e.correspondence.treatment, 'set-aside');
    assert.equal(e.correspondence.formId, 'f1');
    assert.equal(e.correspondence.formChoice, 'pour');
    assert.match(e.correspondence.reason, /prévaut/);
    const d2 = fill(startDraft(d, 'r1').draft);
    const rec = recordBallot(d, confirmCollege(d2), { now: NOW });
    assert.equal(rec.ok, true, rec.error);
    assert.equal(rec.ballot.entries.find((x) => x.holderId === 'h5').correspondence.treatment, 'set-aside');
    assert.equal(d.correspondence.forms.length, 1, 'the form is kept');
  }
});

test('late, blank and ambiguous forms default to non-participation with a reason', () => {
  const late = form(setup(), { receivedOn: '2026-09-05' });
  let e = entry(startDraft(late, 'r1').draft, 'h5');
  assert.equal(e.participating, false);
  assert.match(e.reason, /hors délai/);
  for (const choice of ['blank', 'ambiguous']) {
    e = entry(startDraft(form(setup(), { choice }), 'r1').draft, 'h5');
    assert.equal(e.participating, false);
    assert.equal(e.correspondence.pending, true);
  }
  // Friday 4 is on time under the ordinary rule.
  e = entry(startDraft(form(setup(), { receivedOn: '2026-09-04' }), 'r1').draft, 'h5');
  assert.equal(e.participating, true);
});

test('the secretary can count a late or ambiguous form with a documented reason, never without one', () => {
  const d = form(setup(), { choice: 'ambiguous' });
  const args = { holderId: 'h5', resolutionId: 'r1', round: 1, formId: 'f1', treatment: 'counted', choice: 'contre' };
  assert.equal(overrideTreatment(d.correspondence, { ...args, reason: '  ' }).ok, false);
  const r = overrideTreatment(d.correspondence, { ...args, reason: 'Intention claire après appel téléphonique' });
  assert.equal(r.ok, true);
  const e = entry(startDraft({ ...d, correspondence: r.correspondence }, 'r1').draft, 'h5');
  assert.equal(e.participating, true);
  assert.equal(e.choice, 'contre');
  assert.equal(e.correspondence.formChoice, 'ambiguous', 'the original input stays');
  assert.equal(e.correspondence.overridden, true);
  const back = clearTreatmentOverride(r.correspondence, { holderId: 'h5', resolutionId: 'r1', round: 1 });
  assert.equal(entry(startDraft({ ...d, correspondence: back }, 'r1').draft, 'h5').participating, false);
});

test('several forms for one holder need the secretary to choose which one applies', () => {
  let d = form(setup(), { choice: 'pour' });
  d = form(d, { choice: 'contre', receivedOn: '2026-09-02' });
  let e = entry(startDraft(d, 'r1').draft, 'h5');
  assert.equal(e.participating, false);
  assert.match(e.reason, /2 formulaires/);
  const c = chooseForm(d.correspondence, { holderId: 'h5', resolutionId: 'r1', round: 1, formId: 'f2' });
  e = entry(startDraft({ ...d, correspondence: c.correspondence }, 'r1').draft, 'h5');
  assert.equal(e.choice, 'contre');
  assert.equal(e.correspondence.formId, 'f2');
  assert.equal(chooseForm(d.correspondence, { holderId: 'h4', resolutionId: 'r1', round: 1, formId: 'f2' }).ok, false);
  assert.equal(correspondenceReview(d, d.resolutions.items[0], { round: 1 })[0].candidates.length, 2);
});

test('a form on a question missing from the notified edition gives no presumed vote', () => {
  let d = setup();
  d = form(d);
  // Working resolution replaced by one the edition never contained, reusing the id.
  const pub = structuredClone(d.publications);
  pub.editions[0].items = [{ ...pub.editions[0].items[0], id: 'other' }, { ...pub.editions[0].items[0], id: 'r1' }];
  const e = entry(startDraft({ ...d, publications: pub }, 'r1').draft, 'h5');
  assert.equal(e.participating, true, 'sanity: still notified');
  pub.editions[0].items = [{ ...pub.editions[0].items[0], id: 'other' }];
  const bad = { ...d, publications: pub };
  const e2 = entry(startDraft(bad, 'r1').draft, 'h5');
  assert.equal(e2.participating, false);
  assert.match(e2.reason, /absente de l'ordre du jour notifié/);
});

test('second rounds never inherit first-round correspondence; round 2 uses its own form', () => {
  let d = form(setup('art26'), { choice: 'pour' });
  // Round 1: h5 counted pour, h6 absent.
  let draft = fill(startDraft(d, 'r1').draft, ['h1', 'h2', 'h5'], ['h3', 'h4']);
  const first = recordBallot(d, confirmCollege(draft), { now: NOW });
  assert.equal(first.ok, true, first.error);
  assert.equal(first.ballot.calculation.passerelle.eligible, true, 'p=3 of 5 participants, P = 160/300');
  d = first.dossier;
  const s2 = startSecondRound(d, 'r1');
  assert.equal(s2.ok, true, s2.error);
  const e = entry(s2.draft, 'h5');
  assert.equal(e.participating, false);
  assert.equal(e.choice, null);
  assert.match(e.reason, /second tour/);
  assert.equal(e.correspondence.treatment, 'not-counted');
  // A round-2 form is counted on its own.
  d = form(d, { round: 2, choice: 'contre', receivedOn: '2026-09-02' });
  const e2 = entry(startSecondRound(d, 'r1').draft, 'h5');
  assert.equal(e2.participating, true);
  assert.equal(e2.choice, 'contre');
  assert.equal(e2.correspondence.formId, 'f2');
});

test('the dossier keeps decisions through validation and a deleted form drops its decision', () => {
  let d = form(setup(), { choice: 'ambiguous' });
  d = amend(d, 'amendment');
  const r = overrideTreatment(d.correspondence, { holderId: 'h5', resolutionId: 'r1', round: 1, formId: 'f1', treatment: 'defaillant', reason: 'Décision prise en séance' });
  d = { ...d, correspondence: r.correspondence };
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, v.errors?.join('\n'));
  assert.deepEqual(v.dossier.correspondence.amendments, d.correspondence.amendments);
  assert.deepEqual(v.dossier.correspondence.treatments, d.correspondence.treatments);
  const broken = JSON.parse(JSON.stringify(d));
  broken.correspondence.treatments['h5|r1|1'].formId = 'f9';
  assert.equal(validateDossier(broken).ok, false);
  assert.deepEqual(deleteForm(d.correspondence, 'f1').treatments, {});
});

test('recorded ballots freeze the treatment, and later form edits or deletion do not change it', () => {
  let d = form(setup(), { choice: 'contre' });
  const rec = recordBallot(d, confirmCollege(fill(startDraft(d, 'r1').draft)), { now: NOW });
  assert.equal(rec.ok, true, rec.error);
  const snap = rec.ballot.entries.find((e) => e.holderId === 'h5');
  assert.equal(snap.correspondence.treatment, 'counted');
  assert.equal(snap.choice, 'contre');
  const after = { ...rec.dossier, correspondence: deleteForm(rec.dossier.correspondence, 'f1') };
  assert.equal(after.ballots.items[0].entries.find((e) => e.holderId === 'h5').correspondence.formId, 'f1');
});

test('the PV names défaillants and counts correspondence voters; absent holders are not named', () => {
  const d = amend(edit(form(setup(), { choice: 'pour' })), 'amendment');
  let d2 = form(d, { holderId: 'h6', choice: 'abstention' });
  d2 = amend(d2, 'amendment');
  const rec = recordBallot(d2, confirmCollege(fill(startDraft(d2, 'r1').draft)), { now: NOW });
  assert.equal(rec.ok, true, rec.error);
  const pv = buildMinutes({ ...rec.dossier, minutes: createEmptyMinutes() });
  const b = pv.items[0].ballot;
  assert.deepEqual(b.defaillants, [{ name: 'Copro 5', weight: 60 }]);
  assert.deepEqual(b.correspondence.voters, { count: 1, weight: 60 });
  assert.equal(b.abstention.count, 1, 'the correspondence abstention is an abstention');
  assert.equal(b.notParticipating.count, 0, 'the défaillant has its own line');
  assert.equal(JSON.stringify(b).includes('Copro 6'), true, 'abstaining correspondence voter is named in abstainers');
});

test('the bureau checkbox only changes presentation and flags a mismatch with counted correspondence', () => {
  const base = form(setup('art24'), { choice: 'pour' });
  const d = { ...base, resolutions: { ...base.resolutions, items: [{ ...base.resolutions.items[0], kind: 'bureau' }] } };
  const rec = recordBallot(d, confirmCollege(fill(startDraft(d, 'r1').draft)), { now: NOW });
  assert.equal(rec.ok, true, rec.error);
  const off = buildMinutes({ ...rec.dossier, minutes: createEmptyMinutes() });
  const on = buildMinutes({ ...rec.dossier, minutes: { ...createEmptyMinutes(), bureauCorrespondenceSentence: true } });
  assert.deepEqual(on.items[0].ballot, off.items[0].ballot, 'votes and denominators identical');
  assert.deepEqual(on.attendance, off.attendance);
  assert.equal(off.items[0].bureauSentence, null);
  assert.match(on.items[0].bureauSentence, /réputés ne pas avoir participé/);
  assert.equal(on.items[0].bureauMismatch, true);
  assert.equal(off.items[0].bureauMismatch, false);
  assert.ok(on.warnings.some((w) => /par correspondance/.test(w)));
  assert.equal(off.warnings.some((w) => /réputés/.test(w)), false);
  // Bureau model set back to ordinary (templateId kept): no sentence.
  const other = { ...rec.dossier, resolutions: { ...rec.dossier.resolutions, items: [{ ...rec.dossier.resolutions.items[0], templateId: 'president', kind: 'ordinary' }] } };
  assert.equal(buildMinutes({ ...other, minutes: { ...createEmptyMinutes(), bureauCorrespondenceSentence: true } }).items[0].bureauSentence, null);
});

test('candidate ballots go through the same provider; défaillants appear in the council candidate summary', () => {
  const base = amend(edit(form(setup('art25'), { choice: 'pour' })), 'amendment');
  const d = { ...base, council: { nextId: 2, seats: 1, candidates: [{ id: 'c1', name: 'Candidat A', holderId: null }] } };
  const s = startDraft(d, 'r1', { candidateId: 'c1' });
  assert.equal(s.ok, true, s.error);
  assert.equal(entry(s.draft, 'h5').correspondence.treatment, 'defaillant');
  const rec = recordBallot(d, confirmCollege(fill(s.draft)), { now: NOW });
  assert.equal(rec.ok, true, rec.error);
  const item = buildMinutes({ ...rec.dossier, minutes: createEmptyMinutes() }).items[0];
  assert.deepEqual(item.council.candidates[0].ballot.defaillants, [{ name: 'Copro 5', weight: 60 }]);
});

test('on candidate ballots a form is défaillant by default; a per-candidate confirmation counts it for that candidate only', () => {
  const base = form(setup('art25'), { choice: 'pour' });
  const d = { ...base, council: { nextId: 3, seats: 2, candidates: [{ id: 'c1', name: 'Candidat A', holderId: null }, { id: 'c2', name: 'Candidat B', holderId: null }] } };
  const e = (dossier, cid) => entry(startDraft(dossier, 'r1', { candidateId: cid }).draft, 'h5');
  assert.equal(e(d, 'c1').correspondence.treatment, 'defaillant');
  assert.equal(e(d, 'c1').participating, false);
  assert.match(e(d, 'c1').reason, /ne désigne pas ce candidat/);
  assert.equal(entry(startDraft(d, 'r1').draft, 'h5').correspondence.treatment, 'counted', 'ordinary ballots are unaffected');

  const args = { holderId: 'h5', resolutionId: 'r1', round: 1, candidateId: 'c1', formId: 'f1', note: 'Nom écrit sur le formulaire' };
  assert.equal(confirmCandidateForm(d.correspondence, d, { ...args, candidateId: 'c9' }).ok, false);
  const c = confirmCandidateForm(d.correspondence, d, args);
  assert.equal(c.ok, true);
  const confirmed = { ...d, correspondence: c.correspondence };
  assert.equal(e(confirmed, 'c1').correspondence.treatment, 'counted');
  assert.equal(e(confirmed, 'c1').choice, 'pour');
  assert.match(e(confirmed, 'c1').reason, /Nom écrit sur le formulaire/);
  assert.equal(e(confirmed, 'c2').correspondence.treatment, 'defaillant', 'another candidate stays défaillant');
  assert.equal(d.correspondence.forms[0].choice, 'pour', 'the form is untouched');
  assert.equal(validateDossier(JSON.parse(JSON.stringify(confirmed))).ok, true);
  const cleared = clearCandidateConfirmation(c.correspondence, args);
  assert.equal(e({ ...d, correspondence: cleared }, 'c1').correspondence.treatment, 'defaillant');
  assert.deepEqual(deleteForm(c.correspondence, 'f1').candidateConfirmations, {});
});

test('a represented holder with no proxy recorded does not supersede the correspondence form', () => {
  const noProxy = form(setup('art26', { h5: { status: 'represented', proxy: null } }));
  const review = correspondenceReview(noProxy, noProxy.resolutions.items[0]).find((r) => r.holderId === 'h5');
  assert.equal(review.correspondence.treatment, 'counted');
  const draft = startDraft(noProxy, 'r1').draft;
  assert.equal(entry(draft, 'h5').participating, true);
  assert.equal(entry(draft, 'h5').correspondence.treatment, 'counted');
  // With a proxy named, the representation prevails and the form is set aside.
  const withProxy = form(setup('art26', { h5: { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } } }));
  assert.equal(correspondenceReview(withProxy, withProxy.resolutions.items[0]).find((r) => r.holderId === 'h5').correspondence.treatment, 'set-aside');
  // A blank external proxy name is not an effective proxy either.
  const blank = form(setup('art26', { h5: { status: 'represented', proxy: { type: 'external', name: '' } } }));
  assert.equal(correspondenceReview(blank, blank.resolutions.items[0]).find((r) => r.holderId === 'h5').correspondence.treatment, 'counted');
});
