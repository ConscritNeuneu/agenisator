import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMinutes } from '../../src/pv.js';
import { createEmptyMinutes, validateMinutes } from '../../src/minutes.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, setChoice, toutPour, recordBallot, markDiscussed, confirmCollege } from '../../src/ballots.js';
import { groupWithNext } from '../../src/resolutions.js';

const KEYS = ['Tantièmes Généraux', 'Ascenseur'];
const res = (id, title, o = {}) => ({ id, title, text: `Texte ${title}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });
const NOW = new Date(2026, 2, 10, 19, 5);

// 4 holders (100, 200, 300, 400): h1 present, h2 represented by h1, h3 absent, h4 present.
function setup() {
  const d = createEmptyDossier();
  d.building = { name: 'Résidence Test', address: '1 rue Exemple' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'Salle commune', host: 'Mme Hôte', openingTime: '18:00', sessionOpenedAt: '18:30', closingTime: '21:00', accountingYear: 2025, budgetYear: 2026 };
  d.register = { keys: KEYS, holders: [100, 200, 300, 400].map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w, [KEYS[1]]: 0 } })) };
  d.resolutions = { nextId: 6, items: [res('r1', 'Adoptée'), res('r2', 'Rejetée'), res('r3', 'Brouillon', { completion: 'draft' }), res('r4', 'Information', { rule: 'information' }), res('r5', 'En attente')] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } });
  a = setEntry(a, 'h4', { status: 'present' });
  d.attendance = a;
  return d;
}
function vote(d, id, choices) {
  let draft = startDraft(d, id).draft;
  for (const [h, c] of Object.entries(choices)) draft = setChoice(draft, h, c);
  const r = recordBallot(d, confirmCollege(toutPour(draft)), { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}

test('adopted resolution names opponents and abstainers with effective weights', () => {
  let d = setup();
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'contre' });
  // pour = 300, contre = 400 : rejected. Use a second adopted case below.
  const m = buildMinutes(d);
  const it = m.items[0];
  assert.equal(it.ballot.adopted, false);
  assert.deepEqual(it.ballot.namedOpposition, { kind: 'favorable', holders: [{ name: 'Copro 1', weight: 100 }, { name: 'Copro 2', weight: 200 }] });
});

test('adopted: named opponents are the contre voters; abstainers named', () => {
  let d = setup();
  d.register.holders[3].weights[KEYS[0]] = 50;
  d = vote(d, 'r1', { h1: 'pour', h2: 'abstention', h4: 'contre' });
  const b = buildMinutes(d).items[0].ballot;
  assert.equal(b.adopted, true);
  assert.deepEqual(b.pour, { count: 1, weight: 100 });
  assert.deepEqual(b.contre, { count: 1, weight: 50 });
  assert.deepEqual(b.abstention, { count: 1, weight: 200 });
  assert.deepEqual(b.namedOpposition, { kind: 'contre', holders: [{ name: 'Copro 4', weight: 50 }] });
  assert.deepEqual(b.abstainers, [{ name: 'Copro 2', weight: 200 }]);
  assert.match(b.requirement, /article 24/);
});

test('drafts, pending and unrecorded items are omitted and numbering has no gaps', () => {
  let d = setup();
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'pour' });
  d = vote(d, 'r2', { h1: 'contre', h2: 'contre', h4: 'contre' });
  d = markDiscussed(d, 'r4', { now: NOW }).dossier;
  const m = buildMinutes(d);
  assert.deepEqual(m.items.map((i) => [i.label, i.title]), [['1', 'Adoptée'], ['2', 'Rejetée'], ['3', 'Information']]);
  assert.equal(m.items[2].kind, 'information');
  assert.equal(m.items[2].ballot, null);
  assert.ok(m.warnings.some((w) => /En attente/.test(w)), 'pending resolution flagged');
  assert.equal(m.warnings.some((w) => /Brouillon/.test(w)), false, 'unrecorded draft is simply omitted');
});

test('grouped numbering follows only the printed members', () => {
  let d = setup();
  d.resolutions = groupWithNext(d.resolutions, 'r1').list; // r1 + r2
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'pour' });
  let m = buildMinutes(d);
  assert.equal(m.items[0].label, '1');
  d = vote(d, 'r2', { h1: 'pour', h2: 'pour', h4: 'pour' });
  m = buildMinutes(d);
  assert.deepEqual(m.items.map((i) => i.label), ['1-A', '1-B']);
});

test('items print in agenda order (then recorded order), from the frozen snapshot text', () => {
  let d = setup();
  d = vote(d, 'r2', { h1: 'pour', h2: 'pour', h4: 'pour' });
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'pour' });
  d.resolutions.items[0].text = 'Modifié après le vote';
  const m = buildMinutes(d);
  assert.deepEqual(m.items.map((i) => i.title), ['Adoptée', 'Rejetée']);
  assert.match(JSON.stringify(m.items[0].blocks), /Texte Adoptée/);
  assert.doesNotMatch(JSON.stringify(m), /Modifié après/);
});

test('opening totals come from attendance; the override flag never appears', () => {
  let d = setup();
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'pour' });
  d.ballots.items[0].override = { forced: 'rejected', reason: 'motif interne' };
  const m = buildMinutes(d);
  const groups = Object.fromEntries(m.attendance.groups.map((g) => [g.kind, g]));
  assert.equal(groups.present.count, 2);
  assert.equal(groups.present.weight, 500);
  assert.equal(groups.represented.weight, 200);
  assert.equal(groups.absent.weight, 300);
  assert.deepEqual(m.attendance.participating, { count: 3, weight: 700 });
  assert.deepEqual(m.attendance.total, { count: 4, weight: 1000 });
  assert.doesNotMatch(JSON.stringify(m), /override|forced|motif interne/i);
});

test('warns about unresolved proceedings and missing closing time', () => {
  const d = setup();
  d.meeting.closingTime = '';
  const m = buildMinutes(d);
  assert.ok(m.warnings.some((w) => /heure de clôture/i.test(w)));
  assert.ok(m.warnings.some((w) => /En attente/.test(w)));
});

test('roles, reservations, incidents, remarks and signature blocks', () => {
  const d = setup();
  d.minutes = { ...createEmptyMinutes(), roles: { president: 'Mme P', scrutateur1: 'M. S1', scrutateur2: '', secretary: '', syndic: 'Syndic Z', syndicIsSecretary: true, additionalSyndicBlock: false },
    reservations: 'Copro 4 : réserve A\n\nCopro 1 : réserve B', incidents: 'Coupure de courant', closingRemarks: 'Remarque finale', feuilleExternal: true };
  const m = buildMinutes(d);
  assert.deepEqual(m.reservations, ['Copro 4 : réserve A', 'Copro 1 : réserve B']);
  assert.deepEqual(m.incidents, ['Coupure de courant']);
  assert.equal(m.closingRemarks, 'Remarque finale');
  assert.deepEqual(m.signatures, {
    president: { role: 'Le président', name: 'Mme P' }, scrutateurs: { role: 'Les Scrutateurs', names: ['M. S1'] },
    secretary: { role: 'Le secrétaire', name: 'Syndic Z' }, syndic: null,
  });
  assert.match(m.feuille, /séparément/);
  d.minutes.roles.syndicIsSecretary = false; d.minutes.roles.secretary = 'M. Sec'; d.minutes.roles.additionalSyndicBlock = true;
  const m2 = buildMinutes(d);
  assert.deepEqual(m2.signatures.secretary, { role: 'Le secrétaire', name: 'M. Sec' });
  assert.deepEqual(m2.signatures.syndic, { role: 'Le syndic', name: 'Syndic Z' });
});

test('minutes survive dossier validation and reject bad shapes', () => {
  const d = setup();
  d.minutes = { ...createEmptyMinutes(), incidents: 'x' };
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, v.errors?.join());
  assert.equal(v.dossier.minutes.incidents, 'x');
  const old = JSON.parse(JSON.stringify(d)); delete old.minutes;
  assert.deepEqual(validateDossier(old).dossier.minutes, createEmptyMinutes());
  assert.equal(validateMinutes({ ...createEmptyMinutes(), incidents: 5 }).ok, false);
  assert.equal(validateMinutes({ ...createEmptyMinutes(), roles: null }).ok, false);
});

test('building minutes does not change the dossier', () => {
  const d = setup();
  const before = JSON.stringify(d);
  buildMinutes(d);
  assert.equal(JSON.stringify(d), before);
});
