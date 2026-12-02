import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startDraft, startSecondRound, setChoice, setParticipation, recordBallot, confirmCollege } from '../../src/ballots.js';
import {
  passerelleAllowedFor, passerelleStatus, skipPasserelle, selectForPasserelle,
} from '../../src/passerelle.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { applyRegister } from '../../src/register.js';

const KEYS = ['Tantièmes Généraux'];
const NOW = new Date(2026, 11, 2, 14, 35);
const res = (id, rule, extra = {}) => ({
  id, title: `Titre ${id}`, text: `Texte ${id}`, rule, keyId: null, recurrent: false, completion: 'ready',
  groupId: null, templateId: null, competitionId: null, ...extra,
});
// Holders weigh `weights`, everybody is present.
function setup(weights, resolutions) {
  const d = createEmptyDossier();
  d.register = {
    keys: KEYS,
    holders: weights.map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEYS[0]]: w } })),
  };
  d.resolutions = { nextId: resolutions.length + 1, items: resolutions };
  let a = createEmptyAttendance();
  for (let i = 1; i <= weights.length; i++) a = setEntry(a, `h${i}`, { status: 'present' });
  d.attendance = a;
  return d;
}
// Records a round (first by default) with the given choices by holder id; unlisted participants abstain.
function vote(d, resolutionId, choices, { round = 1, absent = [] } = {}) {
  const s = round === 1 ? startDraft(d, resolutionId) : startSecondRound(d, resolutionId);
  assert.equal(s.ok, true, s.error);
  let draft = s.draft;
  for (const e of draft.entries) {
    if (absent.includes(e.holderId)) { draft = setParticipation(draft, e.holderId, false); continue; }
    draft = setChoice(draft, e.holderId, choices[e.holderId] ?? 'abstention');
  }
  const r = recordBallot(d, confirmCollege(draft), { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r;
}
const state = (d, id) => passerelleStatus(d).find((s) => s.resolutionId === id);

test('passerelle availability is derived from the model and rule, and the secretary can override it', () => {
  assert.equal(passerelleAllowedFor(res('r1', 'art25')), true);
  assert.equal(passerelleAllowedFor(res('r1', 'art26')), true);
  assert.equal(passerelleAllowedFor(res('r1', 'art24')), false);
  assert.equal(passerelleAllowedFor(res('r1', 'unanimite')), false);
  assert.equal(passerelleAllowedFor(res('r1', 'art25', { templateId: 'syndic' })), true);
  assert.equal(passerelleAllowedFor(res('r1', 'art25', { templateId: 'conseil-syndical' })), true);
  assert.equal(passerelleAllowedFor(res('r1', 'art25', { templateId: 'fonds-travaux' })), true);
  assert.equal(passerelleAllowedFor(res('r1', 'art25', { templateId: 'marches' })), false);
  assert.equal(passerelleAllowedFor(res('r1', 'art25', { passerelle: false })), false);
  assert.equal(passerelleAllowedFor(res('r1', 'art25', { templateId: 'marches', passerelle: true })), true);
});

test('art 25 failing at 150/300 opens a pending passerelle; a 90/80/20 second round adopts at art 24', () => {
  let d = setup([90, 60, 80, 20, 50], [res('r1', 'art25')]);
  const first = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' });
  d = first.dossier;
  assert.equal(first.ballot.round, 1);
  assert.equal(first.ballot.adopted, false);
  assert.equal(state(d, 'r1').state, 'ready');
  // The second round needs its own votes: h2 and h5 left, h4 abstains.
  const second = vote(d, 'r1', { h1: 'pour', h3: 'contre', h4: 'abstention' }, { round: 2, absent: ['h2', 'h5'] });
  d = second.dossier;
  assert.equal(second.ballot.round, 2);
  assert.equal(second.ballot.firstRoundId, first.ballot.id);
  assert.equal(second.ballot.votingRule, 'art24');
  assert.equal(second.ballot.rule, 'art25');
  assert.equal(second.ballot.adopted, true);
  assert.equal(second.ballot.calculation.P, 90);
  assert.equal(second.ballot.calculation.C, 80);
  assert.equal(d.ballots.items.find((b) => b.id === first.ballot.id).calculation.P, 150, 'first round kept');
  assert.equal(state(d, 'r1').state, 'done');
});

test('no passerelle offered when the resolution does not allow it, or the first round was adopted or below a third', () => {
  let d = setup([100, 100, 100], [res('r1', 'art25', { passerelle: false }), res('r2', 'art25'), res('r3', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour' }).dossier; // 200/300 pour, adopted anyway
  d = vote(d, 'r2', { h1: 'pour' }).dossier;
  assert.equal(state(d, 'r1'), undefined);
  assert.equal(state(d, 'r2').state, 'ready');
  const t = setup([100, 100, 100], [res('r1', 'art25', { passerelle: false })]);
  const lost = vote(t, 'r1', { h1: 'pour' }).dossier;
  assert.equal(state(lost, 'r1'), undefined);
  assert.equal(startSecondRound(lost, 'r1').ok, false);
  const d3 = vote(setup([100, 100, 100, 100], [res('r3', 'art25')]), 'r3', { h1: 'contre' }).dossier;
  assert.equal(state(d3, 'r3'), undefined);
});

test('art 25 below one third flags a possible new assembly', () => {
  const d = vote(setup([100, 100, 100, 100], [res('r1', 'art25')]), 'r1', { h1: 'pour' }).dossier;
  const flags = passerelleStatus(d).newAssemblyFlags;
  assert.deepEqual(flags.map((f) => f.resolutionId), ['r1']);
});

test('art 26-1 second round: 151 adopts, 150 ends the process without chaining to art 24', () => {
  // N = 4, T = 300. First round: h1 + h2 = 150 pour, V = 4: 2p >= V and 3P >= T open the passerelle.
  for (const [pour, adopted] of [[['h1', 'h3'], true], [['h1', 'h2'], false]]) {
    let d = setup([75, 75, 76, 74], [res('r1', 'art26')]);
    const first = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre', h4: 'contre' });
    d = first.dossier;
    assert.equal(first.ballot.calculation.passerelle.nextRule, 'art26-1');
    assert.equal(state(d, 'r1').state, 'ready');
    const second = vote(d, 'r1', Object.fromEntries(pour.map((h) => [h, 'pour'])), { round: 2 });
    assert.equal(second.ballot.votingRule, 'art26-1');
    assert.equal(second.ballot.adopted, adopted);
    assert.equal(second.ballot.calculation.passerelle.eligible, false);
    assert.equal(state(second.dossier, 'r1').state, 'done');
    assert.equal(startSecondRound(second.dossier, 'r1').ok, false, 'no chaining');
  }
});

test('competing contracts: a first-round failure waits until every competitor has a first round', () => {
  // Grouped candidates A (r1) and B (r2), T = 300.
  let d = setup([110, 60, 60, 70], [res('r1', 'art25', { competitionId: 'devis' }), res('r2', 'art25', { competitionId: 'devis' })]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'contre', h3: 'contre', h4: 'contre' }).dossier; // A: 110
  assert.equal(state(d, 'r1').state, 'blocked');
  assert.equal(startSecondRound(d, 'r1').ok, false);
  d = vote(d, 'r2', { h1: 'pour', h4: 'pour', h2: 'contre', h3: 'contre' }).dossier; // B: 180 adopted at art 25
  const b = d.ballots.items.find((x) => x.resolutionId === 'r2');
  assert.equal(b.adopted, true);
  assert.equal(b.round, 1);
  assert.equal(state(d, 'r1').state, 'ready', 'only A is pending now, so no selection is needed');
});

test('several eligible competitors need a recorded operator selection', () => {
  let d = setup([110, 100, 90], [res('r1', 'art25', { competitionId: 'devis' }), res('r2', 'art25', { competitionId: 'devis' })]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'contre', h3: 'contre' }).dossier;
  d = vote(d, 'r2', { h2: 'pour', h1: 'contre', h3: 'contre' }).dossier;
  assert.equal(state(d, 'r1').state, 'needs-selection');
  assert.equal(state(d, 'r2').state, 'needs-selection');
  assert.equal(startSecondRound(d, 'r1').ok, false);
  const bad = selectForPasserelle(d, 'r1', '  ', { now: NOW });
  assert.equal(bad.ok, false, 'a reason is required');
  d = selectForPasserelle(d, 'r1', 'Candidat préféré de l\'assemblée', { now: NOW }).dossier;
  assert.equal(state(d, 'r1').state, 'ready');
  assert.equal(state(d, 'r2').state, 'needs-selection');
  assert.equal(startSecondRound(d, 'r1').ok, true);
});

test('skipping a passerelle requires a recorded reason', () => {
  let d = setup([90, 60, 80, 20, 50], [res('r1', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' }).dossier;
  assert.equal(skipPasserelle(d, 'r1', '   ', { now: NOW }).ok, false);
  const r = skipPasserelle(d, 'r1', 'Assemblée lassée', { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(state(r.dossier, 'r1').state, 'skipped');
  assert.equal(state(r.dossier, 'r1').skipReason, 'Assemblée lassée');
  assert.equal(startSecondRound(r.dossier, 'r1').ok, false);
  assert.equal(skipPasserelle(r.dossier, 'r2', 'x').ok, false, 'nothing pending there');
});

test('both rounds, skips and selections survive a JSON round trip and are validated on import', () => {
  let d = setup([110, 100, 90], [res('r1', 'art25', { competitionId: 'devis' }), res('r2', 'art25', { competitionId: 'devis' }), res('r3', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'contre', h3: 'contre' }).dossier;
  d = vote(d, 'r2', { h2: 'pour', h1: 'contre', h3: 'contre' }).dossier;
  d = selectForPasserelle(d, 'r1', 'Choix', { now: NOW }).dossier;
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour' }, { round: 2 }).dossier;
  d = vote(d, 'r3', { h1: 'pour' }).dossier;
  d = skipPasserelle(d, 'r3', 'Raison', { now: NOW }).dossier;
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.ok, true, back.errors?.join('\n'));
  assert.deepEqual(back.dossier.ballots, d.ballots);
  const broken = JSON.parse(JSON.stringify(d));
  broken.ballots.skips[0].reason = '';
  assert.equal(validateDossier(broken).ok, false);
  const orphan = JSON.parse(JSON.stringify(d));
  orphan.ballots.items.find((b) => b.round === 2).firstRoundId = 'b99';
  assert.equal(validateDossier(orphan).ok, false);
  const deep = JSON.parse(JSON.stringify(d));
  deep.ballots.items.find((b) => b.round === 2).round = 3;
  assert.equal(validateDossier(deep).ok, false);
});

test('a confirmed register replacement clears rounds, skips and selections', () => {
  let d = setup([90, 60, 80, 20, 50], [res('r1', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' }).dossier;
  d = skipPasserelle(d, 'r1', 'Raison', { now: NOW }).dossier;
  const next = applyRegister(d, d.register);
  assert.deepEqual(next.ballots.items, []);
  assert.deepEqual(next.ballots.skips, []);
  assert.deepEqual(next.ballots.selections, []);
});

test('each round recalculates participation: providers receive the round', () => {
  let d = setup([90, 60, 80, 20, 50], [res('r1', 'art25')]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' }).dossier;
  const seen = [];
  const spy = (dossier, resolution, ctx) => { seen.push(ctx.round); return []; };
  assert.equal(startSecondRound(d, 'r1', { providers: [spy] }).ok, true);
  assert.deepEqual(seen, [2]);
});

test('grouping is formatting only: grouped resolutions do not compete without a competition marker', () => {
  let d = setup([110, 100, 90], [res('r1', 'art25', { groupId: 'g1' }), res('r2', 'art25', { groupId: 'g1' })]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'contre', h3: 'contre' }).dossier;
  assert.equal(state(d, 'r1').state, 'ready', 'r2 has no first round yet but is not a competitor');
  d = vote(d, 'r2', { h2: 'pour', h1: 'contre', h3: 'contre' }).dossier;
  assert.equal(state(d, 'r1').state, 'ready');
  assert.equal(state(d, 'r2').state, 'ready');
});

test('only resolutions sharing a competition marker compete', () => {
  let d = setup([110, 100, 90], [res('r1', 'art25', { competitionId: 'toiture' }), res('r2', 'art25', { competitionId: 'toiture' }), res('r3', 'art25', { competitionId: 'chauffage' })]);
  d = vote(d, 'r1', { h1: 'pour', h2: 'contre', h3: 'contre' }).dossier;
  assert.equal(state(d, 'r1').state, 'blocked');
  assert.deepEqual(state(d, 'r1').waitingFor, ['r2']);
  d = vote(d, 'r3', { h1: 'pour', h2: 'contre', h3: 'contre' }).dossier;
  assert.equal(state(d, 'r3').state, 'ready', 'a different marker does not compete with r1');
});

test('the competition marker is validated, round-trips in JSON and is kept by annual reset', async () => {
  const { applyAnnualReset } = await import('../../src/annual-reset.js');
  const d = setup([100], [res('r1', 'art25', { competitionId: 'toiture', recurrent: true })]);
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.ok, true, back.errors?.join('\n'));
  assert.equal(back.dossier.resolutions.items[0].competitionId, 'toiture');
  const bad = JSON.parse(JSON.stringify(d));
  bad.resolutions.items[0].competitionId = 42;
  assert.equal(validateDossier(bad).ok, false);
  assert.equal(applyAnnualReset(d).resolutions.items[0].competitionId, 'toiture');
  const old = JSON.parse(JSON.stringify(d));
  delete old.resolutions.items[0].competitionId;
  assert.equal(validateDossier(old).dossier.resolutions.items[0].competitionId, null);
});

test('council candidates have independent passerelles, never needing a selection between them', async () => {
  const { addCandidate } = await import('../../src/council.js');
  let d = setup([110, 100, 90], [res('r1', 'art25', { templateId: 'conseil-syndical' })]);
  for (const name of ['Alice', 'Bruno']) d = { ...d, council: addCandidate(d.council, d.register, { name }).council };
  const voteFor = (dossier, candidateId, choices, round = 1) => {
    const s = round === 1 ? startDraft(dossier, 'r1', { candidateId }) : startSecondRound(dossier, 'r1', { candidateId });
    assert.equal(s.ok, true, s.error);
    let draft = s.draft;
    for (const e of draft.entries) draft = setChoice(draft, e.holderId, choices[e.holderId] ?? 'contre');
    const r = recordBallot(dossier, confirmCollege(draft), { now: NOW });
    assert.equal(r.ok, true, r.error);
    return r.dossier;
  };
  d = voteFor(d, 'c1', { h1: 'pour' });
  d = voteFor(d, 'c2', { h2: 'pour' });
  const entries = passerelleStatus(d);
  assert.deepEqual(entries.map((e) => [e.candidateId, e.state]), [['c1', 'ready'], ['c2', 'ready']]);
  d = voteFor(d, 'c1', { h1: 'pour', h3: 'pour' }, 2);
  const after = passerelleStatus(d);
  assert.equal(after.find((e) => e.candidateId === 'c1').state, 'done');
  assert.equal(after.find((e) => e.candidateId === 'c2').state, 'ready', 'c2 keeps its own first round');
  const skipped = skipPasserelle(d, 'r1', 'Pas de second vote', { now: NOW, candidateId: 'c2' });
  assert.equal(skipped.ok, true);
  assert.equal(passerelleStatus(skipped.dossier).find((e) => e.candidateId === 'c2').state, 'skipped');
  assert.equal(validateDossier(JSON.parse(JSON.stringify(skipped.dossier))).ok, true);
});

test('a forced adoption of a first round removes its passerelle; a forced rejection keeps no more than the calculation allows', async () => {
  const { overrideOutcome, clearOverride } = await import('../../src/corrections.js');
  let d = setup([90, 60, 80, 20, 50], [res('r1', 'art25')]);
  const first = vote(d, 'r1', { h1: 'pour', h2: 'pour', h3: 'contre' });
  d = first.dossier;
  assert.equal(state(d, 'r1').state, 'ready');
  const forced = overrideOutcome(d, first.ballot.id, { adopted: true, reason: 'Décision de l\'assemblée' });
  assert.equal(forced.ok, true);
  assert.equal(state(forced.dossier, 'r1'), undefined, 'no passerelle for an adopted outcome');
  assert.equal(startSecondRound(forced.dossier, 'r1').ok, false);
  assert.equal(state(clearOverride(forced.dossier, first.ballot.id).dossier, 'r1').state, 'ready');
});
