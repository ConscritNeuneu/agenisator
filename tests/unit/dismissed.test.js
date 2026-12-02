import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMinutes } from '../../src/pv.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, setChoice, setParticipation, recordBallot, confirmCollege, toutPour, completeResolution, hasRecordedBallots } from '../../src/ballots.js';
import { passerelleStatus } from '../../src/passerelle.js';
import { updateResolution, deleteResolution, validateResolutionList } from '../../src/resolutions.js';
import { applyAnnualReset } from '../../src/annual-reset.js';
import { isOnAgenda } from '../../src/agenda.js';

const KEYS = ['Tantièmes Généraux'];
const NOW = new Date(2026, 11, 2, 14, 35);
const res = (id, rule, extra = {}) => ({
  id, title: `Titre ${id}`, text: `Texte ${id}`, rule, keyId: null, recurrent: false, completion: 'ready',
  groupId: null, templateId: null, competitionId: null, ...extra,
});
function setup(resolutions) {
  const d = createEmptyDossier();
  d.register = { keys: KEYS, holders: [100, 200, 300].map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w } })) };
  d.resolutions = { nextId: resolutions.length + 1, items: resolutions };
  let a = createEmptyAttendance();
  for (const h of ['h1', 'h2', 'h3']) a = setEntry(a, h, { status: 'present' });
  d.attendance = a;
  return d;
}
function vote(d, id, choices) {
  let draft = startDraft(d, id).draft;
  for (const e of draft.entries) draft = setChoice(draft, e.holderId, choices[e.holderId] ?? 'abstention');
  const r = recordBallot(d, confirmCollege(draft), { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}
const set = (d, id, patch) => ({ ...d, resolutions: updateResolution(d.resolutions, id, patch) });
const itemOf = (d, id) => buildMinutes(d).items.find((i) => i.label && i.title === `Titre ${id}`);

test('dismissed PV entry keeps number and title, prints the withdrawal line, no counts', () => {
  let d = setup([res('r1', 'art24'), res('r2', 'art24')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'pour' });
  d = vote(d, 'r2', { h1: 'pour' });
  d = set(d, 'r1', { completion: 'dismissed' });
  const m = buildMinutes(d);
  const it = m.items.find((i) => i.kind === 'dismissed');
  assert.equal(it.label, '1');
  assert.equal(it.title, 'Titre r1');
  assert.match(it.withdrawal, /retiré de l'ordre du jour ; il n'a pas fait l'objet d'une décision/);
  assert.equal(it.ballot, undefined);
  assert.equal(m.items.find((i) => i.title === 'Titre r2').label, '2');
  d = set(d, 'r1', { dismissReason: 'sur demande du syndic' });
  assert.match(buildMinutes(d).items.find((i) => i.kind === 'dismissed').withdrawal, /motif : sur demande du syndic/);
});

test('dismissed back to draft is omitted with a warning; back to done prints the result again', () => {
  let d = setup([res('r1', 'art24')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'pour' });
  d = set(d, 'r1', { completion: 'dismissed' });
  d = set(d, 'r1', { completion: 'draft' });
  let m = buildMinutes(d);
  assert.equal(m.items.length, 0);
  assert.equal(m.warnings.some((w) => w.includes('brouillon')), true);
  d = set(d, 'r1', { completion: 'done' });
  m = buildMinutes(d);
  assert.equal(m.items[0].ballot.adopted, true);
});

test('an unvoted dismissed resolution is printed too, without warning', () => {
  const d = set(setup([res('r1', 'art24')]), 'r1', { completion: 'dismissed' });
  const m = buildMinutes(d);
  assert.equal(m.items.filter((i) => i.kind === 'dismissed').length, 1);
  assert.equal(m.warnings.some((w) => w.includes('Titre r1')), false);
});

test('passerelle ignores a dismissed resolution, including its pending second vote and PV warning', () => {
  let d = setup([res('r1', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' }); // 300/600: art 25 fails, passerelle pending
  assert.equal(passerelleStatus(d).length, 1);
  d = set(d, 'r1', { completion: 'dismissed' });
  assert.equal(passerelleStatus(d).length, 0);
  assert.equal(buildMinutes(d).warnings.some((w) => w.includes('second vote')), false);
  d = set(d, 'r1', { completion: 'done' });
  assert.equal(passerelleStatus(d).length, 1);
});

test('competition: a dismissed competitor does not block the other', () => {
  let d = setup([res('r1', 'art25', { competitionId: 'devis' }), res('r2', 'art25', { competitionId: 'devis' })]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' });
  assert.equal(passerelleStatus(d).find((e) => e.resolutionId === 'r1').state, 'blocked');
  d = set(d, 'r2', { completion: 'dismissed' });
  assert.equal(passerelleStatus(d).find((e) => e.resolutionId === 'r1').state, 'ready');
  // The dismissed one's own ballots do not compete either.
  let e = set(setup([res('r1', 'art25', { competitionId: 'devis' }), res('r2', 'art25', { competitionId: 'devis' })]), 'r2', {});
  e = vote(e, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' });
  e = vote(e, 'r2', { h1: 'pour', h2: 'pour', h3: 'contre' });
  e = set(e, 'r2', { completion: 'dismissed' });
  assert.deepEqual(passerelleStatus(e).map((x) => [x.resolutionId, x.state]), [['r1', 'ready']]);
});

test('a recorded result never overwrites dismissed; it stays on the agenda', () => {
  let d = setup([res('r1', 'art24', { completion: 'dismissed' })]);
  d = vote(d, 'r1', { h1: 'pour' });
  assert.equal(d.resolutions.items[0].completion, 'dismissed');
  assert.equal(completeResolution(d, 'r1'), d);
  assert.equal(isOnAgenda(d.resolutions.items[0]), true);
});

test('deletion is impossible by design while ballots exist: the guard sees them in every state', () => {
  let d = setup([res('r1', 'art24')]);
  assert.equal(hasRecordedBallots(d, 'r1'), false);
  d = vote(d, 'r1', { h1: 'pour' });
  for (const completion of ['draft', 'ready', 'done', 'dismissed']) {
    assert.equal(hasRecordedBallots(set(d, 'r1', { completion }), 'r1'), true);
  }
  assert.equal(deleteResolution(setup([res('r1', 'art24')]).resolutions, 'r1').items.length, 0);
});

test('JSON round trip keeps dismissed and its reason; older JSON stays valid; bad reason refused', () => {
  let d = setup([res('r1', 'art24'), res('r2', 'art24')]);
  d = vote(d, 'r1', { h1: 'pour' });
  d = set(d, 'r1', { completion: 'dismissed', dismissReason: '  motif  ' });
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.ok, true, back.errors?.join());
  const [a, b] = back.dossier.resolutions.items;
  assert.equal(a.completion, 'dismissed');
  assert.equal(a.dismissReason, 'motif');
  assert.equal('dismissReason' in b, false);
  assert.equal(back.dossier.ballots.items.length, 1);
  assert.equal(validateResolutionList({ ...d.resolutions, items: [{ ...a, dismissReason: 5 }] }).ok, false);
});

test('annual reset drops a dismissed resolution like other non-recurrent items; a recurrent one returns as draft without reason', () => {
  let d = setup([res('r1', 'art24'), res('r2', 'art24', { recurrent: true })]);
  d = set(d, 'r1', { completion: 'dismissed', dismissReason: 'x' });
  d = set(d, 'r2', { completion: 'dismissed', dismissReason: 'y' });
  const n = applyAnnualReset(d);
  assert.deepEqual(n.resolutions.items.map((r) => r.id), ['r2']);
  assert.equal(n.resolutions.items[0].completion, 'draft');
  assert.equal('dismissReason' in n.resolutions.items[0], false);
});

test('an unvoted dismissed resolution prints at its list position with its number', () => {
  let d = setup([res('r1', 'art24'), res('r2', 'art24', { completion: 'dismissed' }), res('r3', 'art24', { completion: 'dismissed' }), res('r4', 'art24'), res('r0', 'art24', { completion: 'dismissed' })]);
  d.resolutions.items.unshift(d.resolutions.items.pop());
  d = vote(d, 'r1', { h1: 'pour' });
  d = vote(d, 'r4', { h1: 'pour' });
  const m = buildMinutes(d);
  assert.deepEqual(m.items.map((i) => [i.label, i.title, i.kind === 'dismissed']), [
    ['1', 'Titre r0', true], ['2', 'Titre r1', false], ['3', 'Titre r2', true], ['4', 'Titre r3', true], ['5', 'Titre r4', false],
  ]);
});
