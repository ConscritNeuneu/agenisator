import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correctBallot, overrideOutcome, clearOverride, recordNoDecision, recordLinkedBallot } from '../../src/corrections.js';
import { startDraft, setChoice, toutPour, recordBallot, validateBallots, createEmptyBallots } from '../../src/ballots.js';
import { buildMinutes } from '../../src/pv.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { applyRegister } from '../../src/register.js';

const KEYS = ['Tantièmes Généraux', 'Ascenseur'];
const res = (id, title, o = {}) => ({ id, title, text: `Texte ${title}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });
const NOW = new Date(2026, 2, 10, 19, 5);
const LATER = new Date(2026, 2, 10, 19, 20);

// Holders 100, 200, 300, 400 ; h1, h4 present, h2 represented by h1.
function setup() {
  const d = createEmptyDossier();
  d.meeting = { ...d.meeting, date: '2026-03-10', closingTime: '21:00' };
  d.register = { keys: KEYS, holders: [100, 200, 300, 400].map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w, [KEYS[1]]: 0 } })) };
  d.resolutions = { nextId: 4, items: [res('r1', 'Comptes'), res('r2', 'Travaux'), res('r3', 'Brouillon', { completion: 'draft' })] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } });
  a = setEntry(a, 'h4', { status: 'present' });
  d.attendance = a;
  return d;
}
function vote(d, id, choices, now = NOW) {
  let draft = startDraft(d, id).draft;
  for (const [h, c] of Object.entries(choices)) draft = setChoice(draft, h, c);
  const r = recordBallot(d, toutPour(draft), { now });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}
// pour 300 (h1+h2), contre 400 (h4): rejected.
const rejected = () => vote(setup(), 'r1', { h1: 'pour', h2: 'pour', h4: 'contre' });

test('a correction needs a reason and keeps the previous revision', () => {
  const d = rejected();
  assert.equal(correctBallot(d, 'b1', { choices: { h4: 'pour' }, reason: '  ' }).ok, false);
  const r = correctBallot(d, 'b1', { choices: { h4: 'pour' }, reason: 'Erreur de saisie du scrutateur' }, { now: LATER });
  assert.equal(r.ok, true, r.error);
  const b = r.dossier.ballots.items[0];
  assert.equal(b.adopted, true);
  assert.equal(b.calculation.P, 700);
  assert.equal(b.entries.find((e) => e.holderId === 'h4').choice, 'pour');
  assert.equal(b.revisions.length, 1);
  const rev = b.revisions[0];
  assert.equal(rev.reason, 'Erreur de saisie du scrutateur');
  assert.equal(rev.adopted, false);
  assert.equal(rev.calculation.C, 400);
  assert.equal(rev.entries.find((e) => e.holderId === 'h4').choice, 'contre');
  assert.equal(b.position, 1);
  assert.equal(d.ballots.items[0].revisions === undefined || d.ballots.items[0].revisions.length === 0, true, 'input untouched');
});

test('a correction may fix the recorded text; a second correction stacks', () => {
  let r = correctBallot(rejected(), 'b1', { text: 'Texte corrigé', reason: 'Faute de frappe' });
  assert.equal(r.ok, true);
  assert.equal(r.dossier.ballots.items[0].text, 'Texte corrigé');
  assert.equal(r.dossier.ballots.items[0].revisions[0].text, 'Texte Comptes');
  r = correctBallot(r.dossier, 'b1', { choices: { h4: 'abstention' }, reason: 'Encore' });
  assert.equal(r.dossier.ballots.items[0].revisions.length, 2);
});

test('a correction refuses unknown ballot, unknown or non participating holder, bad choice, or no change', () => {
  const d = rejected();
  assert.equal(correctBallot(d, 'b9', { choices: { h4: 'pour' }, reason: 'x' }).ok, false);
  assert.equal(correctBallot(d, 'b1', { choices: { h3: 'pour' }, reason: 'x' }).ok, false);
  assert.equal(correctBallot(d, 'b1', { choices: { h4: 'peut-être' }, reason: 'x' }).ok, false);
  assert.equal(correctBallot(d, 'b1', { choices: { h4: 'contre' }, reason: 'x' }).ok, false);
  assert.equal(correctBallot(d, 'b1', { reason: 'x' }).ok, false);
});

test('later attendance or rule changes never recalculate a recorded ballot', () => {
  const d = rejected();
  const before = structuredClone(d.ballots);
  d.attendance = setEntry(d.attendance, 'h3', { status: 'present' });
  d.resolutions.items[0].rule = 'art26';
  d.resolutions.items[0].text = 'Autre texte';
  const printed = buildMinutes(d).items[0];
  assert.deepEqual(d.ballots, before);
  assert.equal(printed.ballot.adopted, false);
  assert.equal(printed.title, 'Comptes');
});

test('override keeps the calculation, stores a reason and the flag; PV prints the recorded outcome with the real tally', () => {
  const d = rejected();
  assert.equal(overrideOutcome(d, 'b1', { adopted: true, reason: '' }).ok, false);
  assert.equal(overrideOutcome(d, 'b1', { adopted: false, reason: 'x' }).ok, false, 'same as calculated');
  const r = overrideOutcome(d, 'b1', { adopted: true, reason: 'Décision du président' }, { now: LATER });
  assert.equal(r.ok, true, r.error);
  const b = r.dossier.ballots.items[0];
  assert.equal(b.adopted, true);
  assert.equal(b.override.adopted, true);
  assert.equal(b.override.reason, 'Décision du président');
  assert.equal(b.override.calculatedAdopted, false);
  assert.equal(b.calculation.C, 400);
  assert.equal(b.calculation.P, 300);
  const pv = buildMinutes(r.dossier);
  assert.equal(pv.items[0].ballot.adopted, true);
  assert.equal(pv.items[0].ballot.outcomeLabel, 'Résolution adoptée');
  assert.equal(pv.items[0].ballot.pour.weight, 300);
  assert.equal(pv.items[0].ballot.contre.weight, 400);
  assert.doesNotMatch(JSON.stringify(pv), /override|Décision du président|forc/i);
  const back = clearOverride(r.dossier, 'b1');
  assert.equal(back.dossier.ballots.items[0].adopted, false);
  assert.equal(back.dossier.ballots.items[0].override, null);
});

test('a correction after an override drops the override but keeps it in the revision', () => {
  const o = overrideOutcome(rejected(), 'b1', { adopted: true, reason: 'Motif' }).dossier;
  const r = correctBallot(o, 'b1', { choices: { h4: 'abstention' }, reason: 'Saisie' });
  const b = r.dossier.ballots.items[0];
  assert.equal(b.override, null);
  assert.equal(b.revisions[0].override.reason, 'Motif');
});

test('a linked new ballot requires an explicit operative choice, and only one stays operative', () => {
  let d = rejected();
  let draft = startDraft(d, 'r1').draft;
  draft = setChoice(draft, 'h1', 'pour'); draft = setChoice(draft, 'h2', 'pour'); draft = setChoice(draft, 'h4', 'pour');
  assert.equal(recordLinkedBallot(d, draft, { linkedTo: 'b1', operative: 'maybe', reason: 'Nouveau vote' }).ok, false);
  assert.equal(recordLinkedBallot(d, draft, { linkedTo: 'b1', operative: 'new', reason: '' }).ok, false);
  assert.equal(recordLinkedBallot(d, draft, { linkedTo: 'b7', operative: 'new', reason: 'x' }).ok, false);
  const r = recordLinkedBallot(d, draft, { linkedTo: 'b1', operative: 'new', reason: 'Vote renouvelé à la demande de l\'assemblée' }, { now: LATER });
  assert.equal(r.ok, true, r.error);
  const [a, b] = r.dossier.ballots.items;
  assert.equal(b.linkedTo, 'b1');
  assert.equal(b.linkReason, 'Vote renouvelé à la demande de l\'assemblée');
  assert.equal(b.operative, true);
  assert.equal(a.operative, false);
  assert.equal(a.calculation.C, 400, 'earlier deliberation preserved');
  const pv = buildMinutes(r.dossier);
  assert.equal(pv.items.length, 1);
  assert.equal(pv.items[0].ballot.adopted, true);
  const keep = recordLinkedBallot(d, draft, { linkedTo: 'b1', operative: 'earlier', reason: 'Essai' });
  assert.equal(keep.dossier.ballots.items[0].operative, true);
  assert.equal(keep.dossier.ballots.items[1].operative, false);
  assert.equal(buildMinutes(keep.dossier).items[0].ballot.adopted, false);
});

test('no-decision entry needs a reason, is distinct, prints with its reason and optional first round; drafts stay omitted', () => {
  const d = setup();
  assert.equal(recordNoDecision(d, 'r2', { reason: ' ' }).ok, false);
  assert.equal(recordNoDecision(d, 'r9', { reason: 'x' }).ok, false);
  const r = recordNoDecision(d, 'r2', { reason: 'Reporté à une prochaine assemblée, devis manquants' }, { now: LATER });
  assert.equal(r.ok, true, r.error);
  const n = r.dossier.ballots.items[0];
  assert.equal(n.kind, 'no-decision');
  assert.equal(n.firstRoundId, null);
  assert.equal(recordNoDecision(r.dossier, 'r2', { reason: 'bis' }).ok, false, 'one per resolution');
  const pv = buildMinutes(r.dossier);
  assert.equal(pv.items.length, 1);
  assert.equal(pv.items[0].kind, 'no-decision');
  assert.equal(pv.items[0].ballot, null);
  assert.equal(pv.items[0].noDecision.reason, 'Reporté à une prochaine assemblée, devis manquants');
  assert.equal(pv.items[0].noDecision.firstRound, null);
  const dr = recordNoDecision(setup(), 'r3', { reason: 'Brouillon retiré' });
  assert.equal(buildMinutes(dr.dossier).items.length, 0, 'draft remains omitted');
});

test('no-decision keeps a first round that occurred and prints it once', () => {
  let d = rejected();
  assert.equal(recordNoDecision(d, 'r1', { reason: 'Retiré après le vote' }).ok, false, 'must name the first round');
  assert.equal(recordNoDecision(d, 'r1', { reason: 'x', firstRoundId: 'b9' }).ok, false);
  const r = recordNoDecision(d, 'r1', { reason: 'Retiré après le vote', firstRoundId: 'b1' });
  assert.equal(r.ok, true, r.error);
  const pv = buildMinutes(r.dossier);
  assert.equal(pv.items.length, 1);
  assert.equal(pv.items[0].kind, 'no-decision');
  assert.equal(pv.items[0].noDecision.firstRound.contre.weight, 400);
});

test('new state survives dossier validation and JSON round trip; bad shapes are rejected', () => {
  let d = rejected();
  d = correctBallot(d, 'b1', { choices: { h4: 'abstention' }, reason: 'Saisie' }).dossier;
  d = overrideOutcome(d, 'b1', { adopted: false, reason: 'Pas besoin' }).ok ? d : d;
  d = recordNoDecision(d, 'r2', { reason: 'Reporté' }).dossier;
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true, v.errors?.join('; '));
  assert.deepEqual(v.dossier.ballots, d.ballots);
  const bad = (mut) => { const x = structuredClone(d.ballots); mut(x); return validateBallots(x, d.register).ok; };
  assert.equal(bad((x) => { x.items[1].reason = ''; }), false);
  assert.equal(bad((x) => { x.items[0].revisions = 'non'; }), false);
  assert.equal(bad((x) => { x.items[0].revisions[0].reason = ''; }), false);
  assert.equal(bad((x) => { x.items[0].linkedTo = 'b42'; }), false);
  assert.equal(bad((x) => { x.items[0].override = { adopted: true, reason: '' }; }), false);
  assert.equal(bad((x) => { x.items[0].operative = 'oui'; }), false);
  assert.equal(bad((x) => { x.items[1].firstRoundId = 'b42'; }), false);
});

test('register replacement clears corrections, overrides and no-decision entries', () => {
  let d = overrideOutcome(rejected(), 'b1', { adopted: true, reason: 'Motif' }).dossier;
  d = recordNoDecision(d, 'r2', { reason: 'Reporté' }).dossier;
  const next = applyRegister(d, d.register);
  assert.deepEqual(next.ballots, createEmptyBallots());
});
