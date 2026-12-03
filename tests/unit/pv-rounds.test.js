import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMinutes } from '../../src/pv.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, startSecondRound, setChoice, setParticipation, recordBallot, confirmCollege } from '../../src/ballots.js';
import { skipPasserelle } from '../../src/passerelle.js';

const KEYS = ['Tantièmes Généraux'];
const NOW = new Date(2026, 2, 10, 19, 5);
const res = (id, rule, o = {}) => ({ id, title: `Titre ${id}`, text: `Texte ${id}`, rule, keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });
function setup(weights, resolutions) {
  const d = createEmptyDossier();
  d.register = { keys: KEYS, holders: weights.map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [], weights: { [KEYS[0]]: w } })) };
  d.resolutions = { nextId: resolutions.length + 1, items: resolutions };
  let a = createEmptyAttendance();
  for (let i = 1; i <= weights.length; i++) a = setEntry(a, `h${i}`, { status: 'present' });
  d.attendance = a;
  return d;
}
function vote(d, id, choices, { round = 1, absent = [] } = {}) {
  let draft = (round === 1 ? startDraft(d, id) : startSecondRound(d, id)).draft;
  for (const e of draft.entries) {
    draft = absent.includes(e.holderId) ? setParticipation(draft, e.holderId, false) : setChoice(draft, e.holderId, choices[e.holderId] ?? 'abstention');
  }
  const r = recordBallot(d, confirmCollege(draft), { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}

test('the required majority line states the exact integer weight and the article', () => {
  let d = setup([90, 60, 80, 70], [res('r1', 'art24'), res('r2', 'art25'), res('r3', 'art26'), res('r4', 'unanimite')]);
  const all = { h1: 'pour', h2: 'pour', h3: 'pour', h4: 'pour' };
  for (const id of ['r1', 'r2', 'r3', 'r4']) d = vote(d, id, all);
  const req = buildMinutes(d).items.map((i) => i.ballot.requirement);
  assert.deepEqual(req, [
    'Majorité requise : 151 tantièmes (article 24)', // 300 expressed, more than half
    'Majorité requise : 151 tantièmes (article 25)',
    'Majorité requise : 200 tantièmes et plus de la moitié des 4 copropriétaires, soit au moins 3 (article 26)',
    'Majorité requise : 300 tantièmes (unanimité)',
  ]);
});

test('the PV prints both rounds with labels, the second round with its own votes', () => {
  let d = setup([90, 60, 80, 20, 50], [res('r1', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' });
  d = vote(d, 'r1', { h1: 'pour', h3: 'contre' }, { round: 2, absent: ['h2', 'h5'] });
  const items = buildMinutes(d).items;
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((i) => i.label), ['1', '1']);
  assert.deepEqual(items.map((i) => i.roundLabel), ['Premier vote (article 25)', 'Second vote immédiat (article 25-1)']);
  assert.equal(items[0].ballot.adopted, false);
  assert.equal(items[0].ballot.pour.weight, 150);
  assert.equal(items[1].ballot.adopted, true);
  assert.equal(items[1].ballot.pour.weight, 90);
  assert.equal(items[1].ballot.contre.weight, 80);
  assert.equal(items[1].ballot.requirement, 'Majorité requise : 86 tantièmes (article 24)');
  assert.deepEqual(items[1].blocks, [], 'the text is not repeated');
});

test('an art 26-1 round shows its own article; a single round has no round label', () => {
  let d = setup([75, 75, 76, 74], [res('r1', 'art26'), res('r2', 'art24')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre', h4: 'contre' });
  d = vote(d, 'r1', { h1: 'pour', h3: 'pour' }, { round: 2 });
  d = vote(d, 'r2', { h1: 'pour' });
  const items = buildMinutes(d).items;
  assert.equal(items[1].roundLabel, 'Second vote immédiat (article 26-1)');
  assert.equal(items[1].ballot.requirement, 'Majorité requise : 151 tantièmes (article 26-1)');
  assert.equal(items[2].roundLabel, null);
});

test('a skipped passerelle is stated with its reason; a pending one warns', () => {
  let d = setup([90, 60, 80, 20, 50], [res('r1', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' });
  assert.ok(buildMinutes(d).warnings.some((w) => /second vote/i.test(w)));
  d = skipPasserelle(d, 'r1', 'Assemblée lassée', { now: NOW }).dossier;
  const m = buildMinutes(d);
  assert.equal(m.items[0].passerelleNote, 'Second vote (article 25-1) non organisé : Assemblée lassée');
  assert.ok(!m.warnings.some((w) => /second vote/i.test(w)));
  assert.doesNotMatch(JSON.stringify(m), /overrid|recordedAt/i);
});

test('the required majority line reads the figures frozen in the calculation thresholds', () => {
  const d = vote(setup([90, 60, 80, 70], [res('r1', 'art24')]), 'r1', { h1: 'pour', h2: 'pour', h3: 'pour', h4: 'pour' });
  const snap = d.ballots.items[0];
  snap.calculation.thresholds.adoption.required = 9999;
  assert.match(buildMinutes(d).items[0].ballot.requirement, /9 999 tantièmes \(article 24\)/);
});

test('a snapshot recorded before thresholds carried their figures still prints the same requirement', () => {
  const d = vote(setup([90, 60, 80, 70], [res('r1', 'art26')]), 'r1', { h1: 'pour', h2: 'pour', h3: 'pour', h4: 'pour' });
  const line = buildMinutes(d).items[0].ballot.requirement;
  for (const t of Object.values(d.ballots.items[0].calculation.thresholds)) delete t.required;
  assert.equal(buildMinutes(d).items[0].ballot.requirement, line);
});
