import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyBallots, startDraft, setChoice, toutPour, setParticipation, setInCollege,
  confirmCollege, calculateDraft, recordBallot, markDiscussed, validateBallots, attendanceProvider,
} from '../../src/ballots.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { applyRegister, replacementEffects } from '../../src/register.js';
import { calculateBallot } from '../../src/voting.js';

const KEYS = ['Tantièmes Généraux', 'Tantièmes Ascenseur'];
function register(weights, lift = weights.map(() => 0)) {
  return {
    keys: KEYS,
    holders: weights.map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w, [KEYS[1]]: lift[i] } })),
  };
}
// 4 holders: 100, 200, 300, 400. h1 present, h2 represented by h1, h3 absent, h4 present.
function setup(rule = 'art24', keyId = null) {
  const d = createEmptyDossier();
  d.register = register([100, 200, 300, 400], [10, 0, 20, 30]);
  d.resolutions = { nextId: 2, items: [{ id: 'r1', title: 'Approuver les comptes', text: 'Texte voté', rule, keyId, recurrent: true, completion: 'ready', groupId: null, templateId: null }] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } });
  a = setEntry(a, 'h4', { status: 'present' });
  d.attendance = a;
  return d;
}
const NOW = new Date(2026, 11, 2, 14, 35);
const start = (d, id = 'r1') => { const r = startDraft(d, id); assert.equal(r.ok, true, r.error); return r.draft; };

test('draft proposes participation from attendance, with a reason, and the operator can override', () => {
  const d = setup();
  const draft = start(d);
  const byId = Object.fromEntries(draft.entries.map((e) => [e.holderId, e]));
  assert.deepEqual([byId.h1.participating, byId.h2.participating, byId.h3.participating, byId.h4.participating], [true, true, false, true]);
  assert.match(byId.h2.reason, /Représenté/);
  assert.match(byId.h3.reason, /Absent/);
  assert.ok(draft.entries.every((e) => e.choice === null));
  const over = setParticipation(draft, 'h3', true);
  assert.equal(over.entries.find((e) => e.holderId === 'h3').participating, true);
  assert.equal(over.entries.find((e) => e.holderId === 'h3').overridden, true);
  assert.equal(draft.entries.find((e) => e.holderId === 'h3').participating, false, 'input draft untouched');
});

test('participation comes through a provider list: another provider can be plugged in', () => {
  const d = setup();
  const correspondence = () => [{ holderId: 'h3', participating: true, reason: 'Formulaire reçu' }];
  const r = startDraft(d, 'r1', { providers: [attendanceProvider, correspondence] });
  const h3 = r.draft.entries.find((e) => e.holderId === 'h3');
  assert.equal(h3.participating, true);
  assert.equal(h3.reason, 'Formulaire reçu');
  const h1 = r.draft.entries.find((e) => e.holderId === 'h1');
  assert.match(h1.reason, /Présent/);
});

test('tout pour fills only eligible holders with no entry; unentered stays distinct from abstention', () => {
  const draft = start(setup());
  let x = setChoice(draft, 'h4', 'abstention');
  x = toutPour(x);
  const c = Object.fromEntries(x.entries.map((e) => [e.holderId, e.choice]));
  assert.deepEqual(c, { h1: 'pour', h2: 'pour', h3: null, h4: 'abstention' });
  const mid = calculateDraft(setChoice(draft, 'h1', 'pour'));
  assert.equal(mid.status, 'incomplete');
  assert.deepEqual(mid.unentered, ['h2', 'h4']);
  assert.equal(mid.abstentionWeight, 0);
});

test('a choice cannot be held by a non-participant; removing participation clears it', () => {
  let x = setParticipation(setChoice(start(setup()), 'h1', 'contre'), 'h1', false);
  assert.equal(x.entries[0].choice, null);
  assert.equal(setChoice(x, 'h1', 'pour').entries[0].choice, null);
});

test('live calculation equals the voting module on the same inputs', () => {
  let x = toutPour(start(setup('art25')));
  x = setChoice(x, 'h4', 'contre');
  const live = calculateDraft(x);
  const direct = calculateBallot({
    rule: 'art25', key: { name: KEYS[0], general: true },
    entries: [
      { holderId: 'h1', weight: 100, participating: true, choice: 'pour' },
      { holderId: 'h2', weight: 200, participating: true, choice: 'pour' },
      { holderId: 'h3', weight: 300, participating: false, choice: null },
      { holderId: 'h4', weight: 400, participating: true, choice: 'contre' },
    ],
  });
  assert.deepEqual(live, direct);
  assert.equal(live.P, 300);
  assert.equal(live.T, 1000);
  assert.equal(live.adopted, false);
  assert.equal(live.passerelle.eligible, false);
  assert.equal(live.newAssemblyPossible, true);
});

test('unanimity maps the resolution rule to the voting rule', () => {
  const d = setup('unanimite');
  assert.equal(calculateDraft(toutPour(start(d))).rule, 'unanimity');
});

test('recording stores a full immutable snapshot', () => {
  const d = setup();
  const x = setChoice(toutPour(start(d)), 'h4', 'contre');
  const r = recordBallot(d, x, { now: NOW });
  assert.equal(r.ok, true, r.error);
  const b = r.dossier.ballots.items[0];
  assert.equal(b.id, 'b1');
  assert.equal(b.kind, 'ballot');
  assert.equal(b.resolutionId, 'r1');
  assert.equal(b.title, 'Approuver les comptes');
  assert.equal(b.text, 'Texte voté');
  assert.equal(b.rule, 'art24');
  assert.equal(b.round, 1);
  assert.equal(b.key.name, KEYS[0]);
  assert.equal(b.position, 1);
  assert.equal(b.time, '14:35');
  assert.equal(b.ruleVersion.baseline, b.calculation.ruleVersion.baseline);
  assert.ok(b.ruleVersion.provisions.art24);
  assert.equal(b.outcome, b.calculation.outcome);
  assert.equal(b.collegeConfirmed, false);
  const e2 = b.entries.find((e) => e.holderId === 'h2');
  assert.deepEqual([e2.name, e2.weight, e2.effectiveWeight, e2.participating, e2.choice], ['Copro 2', 200, 200, true, 'pour']);
  assert.match(e2.reason, /Représenté/);
  assert.equal(b.calculation.P, 300);
  assert.equal(d.ballots.items.length, 0, 'input dossier untouched');
  assert.equal(validateDossier(JSON.parse(JSON.stringify(r.dossier))).ok, true);
});

test('record refuses unentered choices, unknown resolutions and information points', () => {
  const d = setup();
  assert.equal(recordBallot(d, setChoice(start(d), 'h1', 'pour'), { now: NOW }).ok, false);
  assert.equal(startDraft(d, 'r9').ok, false);
  const di = setup('information');
  assert.equal(startDraft(di, 'r1').ok, false);
});

test('cancel: an unrecorded draft changes nothing in the dossier', () => {
  const d = setup();
  const before = JSON.stringify(d);
  toutPour(start(d));
  assert.equal(JSON.stringify(d), before);
});

test('later edits to text or attendance do not change a recorded ballot', () => {
  const d = setup();
  const r = recordBallot(d, toutPour(start(d)), { now: NOW });
  const frozen = JSON.stringify(r.dossier.ballots);
  const edited = structuredClone(r.dossier);
  edited.resolutions.items[0].text = 'Autre texte';
  edited.resolutions.items[0].title = 'Autre';
  edited.resolutions.items[0].rule = 'art26';
  edited.attendance = setEntry(edited.attendance, 'h3', { status: 'present' });
  edited.attendance = setEntry(edited.attendance, 'h1', { status: 'absent' });
  assert.equal(JSON.stringify(edited.ballots), frozen);
  // A second, unlinked ballot for the same round is refused (see revote.test.js).
  assert.equal(recordBallot(edited, toutPour(start(edited)), { now: NOW }).ok, false);
});

test('special key needs an explicit college confirmation before recording', () => {
  const d = setup('art24', KEYS[1]);
  let x = toutPour(start(d));
  assert.equal(x.key.general, false);
  assert.equal(x.requiresCollegeConfirmation, true);
  assert.equal(recordBallot(d, x, { now: NOW }).ok, false);
  // h2 has weight 0 in the lift key and drops out of the college.
  x = confirmCollege(x);
  const r = recordBallot(d, x, { now: NOW });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.dossier.ballots.items[0].collegeConfirmed, true);
  assert.equal(r.dossier.ballots.items[0].calculation.T, 60);
  // changing the college revokes the confirmation
  const y = setInCollege(x, 'h4', false);
  assert.equal(y.collegeConfirmed, false);
  assert.equal(calculateDraft(y).T, 30);
});

test('general key without anomaly needs no confirmation; a zero general weight does', () => {
  const d = setup();
  assert.equal(start(d).requiresCollegeConfirmation, false);
  d.register.holders[2].weights[KEYS[0]] = 0;
  assert.equal(start(d).requiresCollegeConfirmation, true);
});

test('information point is marked discussed with its text, no ballot', () => {
  const d = setup('information');
  const r = markDiscussed(d, 'r1', { now: NOW });
  assert.equal(r.ok, true, r.error);
  const b = r.dossier.ballots.items[0];
  assert.deepEqual([b.kind, b.text, b.time, b.position], ['information', 'Texte voté', '14:35', 1]);
  assert.equal(b.calculation, undefined);
  assert.equal(markDiscussed(setup('art24'), 'r1', { now: NOW }).ok, false);
  assert.equal(validateDossier(JSON.parse(JSON.stringify(r.dossier))).ok, true);
});

test('JSON round trip preserves ballots; invalid ballots are rejected on import', () => {
  const d = setup();
  const rec = recordBallot(d, toutPour(start(d)), { now: NOW }).dossier;
  const back = validateDossier(JSON.parse(JSON.stringify(rec)));
  assert.equal(back.ok, true);
  assert.deepEqual(back.dossier.ballots, rec.ballots);
  const bad = JSON.parse(JSON.stringify(rec));
  bad.ballots.items[0].entries[0].holderId = 'h99';
  assert.equal(validateDossier(bad).ok, false);
  const bad2 = JSON.parse(JSON.stringify(rec));
  bad2.ballots.items[0].entries[0].choice = 'peut-être';
  assert.equal(validateDossier(bad2).ok, false);
  const bad3 = JSON.parse(JSON.stringify(rec));
  bad3.ballots.nextId = 1;
  assert.equal(validateDossier(bad3).ok, false);
  const old = JSON.parse(JSON.stringify(createEmptyDossier())); delete old.ballots;
  assert.deepEqual(validateDossier(old).dossier.ballots, createEmptyBallots());
  assert.equal(validateBallots('x', d.register).ok, false);
});

test('confirmed register replacement clears ballots and effects mention them', () => {
  const d = setup();
  const rec = recordBallot(d, toutPour(start(d)), { now: NOW }).dossier;
  assert.match(replacementEffects(rec).join(' '), /1 scrutin/);
  assert.doesNotMatch(replacementEffects(d).join(' '), /\d+ scrutin/);
  const next = applyRegister(rec, register([5, 5]));
  assert.deepEqual(next.ballots, createEmptyBallots());
  assert.equal(next.resolutions.items.length, 1);
});

test('an art. 26 ballot on the general key asks for an explicit college confirmation before recording', () => {
  const d = setup('art26');
  const draft = toutPour(start(d));
  assert.equal(draft.requiresCollegeConfirmation, true);
  const refused = recordBallot(d, draft, { now: NOW });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /collège/);
  assert.equal(recordBallot(d, confirmCollege(draft), { now: NOW }).ok, true);
  // art. 24 on the general key stays a plain ballot
  assert.equal(start(setup('art24')).requiresCollegeConfirmation, false);
});

// Ticket 30: recording a result finishes the resolution.
import { completeVotedDrafts } from '../../src/ballots.js';
import { updateResolution } from '../../src/resolutions.js';

for (const from of ['draft', 'ready']) {
  test(`recordBallot moves a ${from} resolution to done, and a manual change afterwards persists`, () => {
    const d = setup();
    d.resolutions.items[0].completion = from;
    const rec = recordBallot(d, toutPour(startDraft(d, 'r1').draft));
    assert.equal(rec.ok, true, rec.error);
    assert.equal(rec.dossier.resolutions.items[0].completion, 'done');
    assert.equal(d.resolutions.items[0].completion, from, 'input untouched');
    const manual = updateResolution(rec.dossier.resolutions, 'r1', { completion: 'ready' });
    assert.equal(manual.items[0].completion, 'ready');
  });
}

test('recordBallot leaves a failed record and a non draft/ready completion alone', () => {
  const d = setup();
  d.resolutions.items[0].completion = 'draft';
  assert.equal(recordBallot(d, startDraft(d, 'r1').draft).ok, false);
  assert.equal(d.resolutions.items[0].completion, 'draft');
});

for (const from of ['draft', 'ready']) {
  test(`markDiscussed moves a ${from} information point to done`, () => {
    const d = setup('information');
    d.resolutions.items[0].completion = from;
    const r = markDiscussed(d, 'r1');
    assert.equal(r.ok, true, r.error);
    assert.equal(r.dossier.resolutions.items[0].completion, 'done');
  });
}

test('completeVotedDrafts only finishes draft resolutions that have a recorded result', () => {
  const d = setup();
  d.resolutions.items.push({ ...d.resolutions.items[0], id: 'r2', completion: 'draft' });
  d.resolutions.items[0].completion = 'draft';
  const rec = recordBallot(d, toutPour(startDraft(d, 'r1').draft)).dossier;
  rec.resolutions.items[0].completion = 'draft';
  const fixed = completeVotedDrafts(rec);
  assert.deepEqual(fixed.resolutions.items.map((r) => r.completion), ['done', 'draft']);
});

// ---- Vote time (ticket 33)
import { resolveTime, timeNudge, setDraftTime, editRecordedTime, validateBallotDraft } from '../../src/ballots.js';

const VNOW = new Date(2026, 5, 1, 14, 5);
function drafted(d) {
  return toutPour(startDraft(d, 'r1').draft);
}

test('an explicit time is stored on the ballot; recordedAt stays the real timestamp', () => {
  const d = setup();
  const res = recordBallot(d, setDraftTime(drafted(d), '09:30'), { now: VNOW });
  assert.equal(res.ok, true);
  assert.equal(res.ballot.time, '09:30');
  assert.equal(res.ballot.recordedAt, VNOW.toISOString());
  assert.equal(recordBallot(d, drafted(d), { now: VNOW, time: '10:00' }).ballot.time, '10:00');
});

test('an invalid time is refused in French; without a time the current time is used', () => {
  const d = setup();
  for (const bad of ['25:00', '9:30', 'abc', '12:60']) {
    const res = recordBallot(d, setDraftTime(drafted(d), bad), { now: VNOW });
    assert.equal(res.ok, false);
    assert.match(res.error, /Heure du vote invalide/);
  }
  const draft = drafted(d);
  delete draft.time;
  assert.equal(recordBallot(d, draft, { now: VNOW }).ballot.time, '14:05');
  assert.equal(resolveTime(undefined, VNOW).time, '14:05');
});

test('markDiscussed accepts an explicit time, refuses an invalid one, defaults to now', () => {
  const d = createEmptyDossier();
  d.resolutions = { nextId: 2, items: [{ id: 'r1', title: 'Info', text: 'X', rule: 'information', keyId: null, recurrent: true, completion: 'ready', groupId: null, templateId: null }] };
  assert.equal(markDiscussed(d, 'r1', { now: VNOW, time: '08:15' }).ballot.time, '08:15');
  assert.equal(markDiscussed(d, 'r1', { now: VNOW, time: '8h' }).ok, false);
  assert.equal(markDiscussed(d, 'r1', { now: VNOW }).ballot.time, '14:05');
});

test('editing a recorded time keeps counts and result, records the change, refuses invalid times', () => {
  const d = setup();
  const rec = recordBallot(d, drafted(d), { now: VNOW });
  const before = rec.dossier.ballots.items[0];
  const res = editRecordedTime(rec.dossier, before.id, '11:11', { now: VNOW });
  assert.equal(res.ok, true);
  const after = res.dossier.ballots.items[0];
  assert.equal(after.time, '11:11');
  assert.deepEqual(after.calculation, before.calculation);
  assert.deepEqual(after.entries, before.entries);
  assert.equal(after.outcome, before.outcome);
  assert.deepEqual(after.timeEdits, [{ from: '14:05', to: '11:11', at: VNOW.toISOString() }]);
  assert.equal(before.time, '14:05'); // input not mutated
  assert.equal(editRecordedTime(rec.dossier, before.id, 'nope').ok, false);
  assert.equal(validateBallots(res.dossier.ballots, res.dossier.register).ok, true);
});

test('the nudge is soft: only outside opening and closing times', () => {
  const m = { sessionOpenedAt: '09:00', closingTime: '12:00' };
  assert.match(timeNudge('08:00', m), /antérieure/);
  assert.match(timeNudge('13:00', m), /postérieure/);
  assert.equal(timeNudge('10:00', m), '');
  assert.equal(timeNudge('08:00', {}), '');
});

test('the draft time survives a JSON round trip of the dossier', () => {
  const d = setup();
  d.ballotDraft = { draft: setDraftTime(drafted(d), '07:45'), linking: null };
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.ok, true);
  assert.equal(back.dossier.ballotDraft.draft.time, '07:45');
  assert.equal(validateBallotDraft({ ...d.ballotDraft, draft: { ...d.ballotDraft.draft, time: '99:99' } }, d).ok, false);
});

test('the recorded time and its edit history survive a JSON round trip', () => {
  const d = setup();
  const rec = recordBallot(d, setDraftTime(drafted(d), '09:30'), { now: VNOW });
  const edited = editRecordedTime(rec.dossier, rec.ballot.id, '09:40', { now: VNOW }).dossier;
  const back = validateDossier(JSON.parse(JSON.stringify(edited)));
  assert.equal(back.ok, true);
  assert.equal(back.dossier.ballots.items[0].time, '09:40');
  assert.equal(back.dossier.ballots.items[0].timeEdits[0].from, '09:30');
});
