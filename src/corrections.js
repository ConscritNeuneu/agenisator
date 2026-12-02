// Corrections, manual outcome override, linked new ballots and no-decision entries.
// Pure: no DOM, no storage. All functions return { ok, dossier, ... } or { ok: false, error }
// and never change their input. They only edit snapshots in dossier.ballots.items.
//
// Snapshot fields added here (ballot kind):
//   revisions: [{ reason, correctedAt, title, text, entries, calculation, outcome, adopted, override, ruleVersion }]
//              previous states, oldest first; the snapshot itself is always the latest revision.
//   override:  null | { adopted, reason, calculatedAdopted, at }  (interface and JSON only, never printed)
//   operative: false when a linked new ballot replaced it as the outcome (missing = true)
//   linkedTo / linkReason: id of the earlier ballot a new ballot follows, and why
// A 'no-decision' snapshot: { id, kind, resolutionId, title, text, rule, reason, firstRoundId|null,
//   position, time, recordedAt }.
import { calculateBallot } from './voting.js';
import { recordBallot } from './ballots.js';
import { secondRoundOf } from './passerelle.js';

const CHOICES = ['pour', 'contre', 'abstention'];
const pad = (n) => String(n).padStart(2, '0');
const clock = (now) => `${pad(now.getHours())}:${pad(now.getMinutes())}`;
const fail = (error) => ({ ok: false, error });
const blank = (s) => typeof s !== 'string' || s.trim() === '';

function findBallot(dossier, id) {
  const b = dossier.ballots.items.find((x) => x.id === id);
  return b && b.kind === 'ballot' ? b : null;
}

export function correctBallot(dossier, ballotId, { choices = {}, title, text, reason } = {}, { now = new Date(), acknowledgeSecondRound = false } = {}) {
  if (blank(reason)) return fail('Indiquez le motif de la correction.');
  const next = structuredClone(dossier);
  const b = findBallot(next, ballotId);
  if (!b) return fail('Scrutin introuvable.');
  if ((b.round ?? 1) === 1 && !acknowledgeSecondRound && secondRoundOf(dossier.ballots, b.id)) {
    return { ok: false, needsAcknowledgement: true, error: 'Un second vote a déjà été enregistré à la suite de ce scrutin : la correction peut le rendre caduc. Confirmez pour corriger malgré tout.' };
  }
  const previous = {
    reason: reason.trim(), correctedAt: now.toISOString(),
    title: b.title, text: b.text, entries: structuredClone(b.entries), calculation: structuredClone(b.calculation),
    outcome: b.outcome, adopted: b.adopted, override: b.override ?? null, ruleVersion: structuredClone(b.ruleVersion),
  };
  let changed = false;
  for (const [holderId, choice] of Object.entries(choices)) {
    const e = b.entries.find((x) => x.holderId === holderId);
    if (!e) return fail(`Copropriétaire inconnu dans ce scrutin : ${holderId}.`);
    if (!e.participating) return fail(`${e.name} ne participait pas à ce scrutin.`);
    if (!CHOICES.includes(choice)) return fail('Choix invalide.');
    if (e.choice !== choice) { e.choice = choice; changed = true; }
  }
  if (typeof title === 'string' && title !== b.title) { b.title = title; changed = true; }
  if (typeof text === 'string' && text !== b.text) { b.text = text; changed = true; }
  if (!changed) return fail('Aucune modification à enregistrer.');
  const calc = calculateBallot({
    rule: b.votingRule, key: b.key,
    entries: b.entries.map((e) => ({ holderId: e.holderId, weight: e.weight, inCollege: e.inCollege, participating: e.participating, choice: e.choice })),
    passerelleAllowed: b.passerelleAllowed !== false,
  });
  if (!calc.valid) return fail(`Calcul impossible (${calc.errors.map((e) => e.code).join(', ')}).`);
  if (calc.status !== 'complete') return fail('Des choix ne sont pas saisis.');
  const byId = new Map(calc.holders.map((h) => [h.holderId, h]));
  for (const e of b.entries) e.effectiveWeight = byId.get(e.holderId).effectiveWeight;
  b.calculation = structuredClone(calc);
  b.outcome = calc.outcome;
  b.adopted = calc.adopted;
  b.ruleVersion = structuredClone(calc.ruleVersion);
  b.override = null;
  b.revisions = [...(b.revisions ?? []), previous];
  return { ok: true, dossier: next, ballot: b };
}

export function overrideOutcome(dossier, ballotId, { adopted, reason } = {}, { now = new Date() } = {}) {
  if (typeof adopted !== 'boolean') return fail('Indiquez le résultat retenu.');
  if (blank(reason)) return fail('Indiquez le motif du résultat forcé.');
  const next = structuredClone(dossier);
  const b = findBallot(next, ballotId);
  if (!b) return fail('Scrutin introuvable.');
  const calculated = b.calculation.adopted ?? b.calculation.outcome === 'adopted';
  if (adopted === calculated) return fail('Le résultat retenu est déjà celui du calcul.');
  b.override = { adopted, reason: reason.trim(), calculatedAdopted: calculated, at: now.toISOString() };
  b.adopted = adopted;
  return { ok: true, dossier: next, ballot: b };
}

export function clearOverride(dossier, ballotId) {
  const next = structuredClone(dossier);
  const b = findBallot(next, ballotId);
  if (!b) return fail('Scrutin introuvable.');
  if (!b.override) return fail('Ce scrutin n\'a pas de résultat forcé.');
  b.adopted = b.override.calculatedAdopted;
  b.override = null;
  return { ok: true, dossier: next, ballot: b };
}

// Records a new ballot on the same resolution as an earlier one. `operative` ('new' | 'earlier') is
// the explicit choice of which outcome stands; the other ballot is kept but marked not operative.
export function recordLinkedBallot(dossier, draft, { linkedTo, operative, reason } = {}, { now = new Date() } = {}) {
  if (operative !== 'new' && operative !== 'earlier') return fail('Choisissez le résultat retenu : le nouveau scrutin ou le précédent.');
  if (blank(reason)) return fail('Indiquez pourquoi un nouveau scrutin est organisé.');
  const earlier = findBallot(dossier, linkedTo);
  if (!earlier) return fail('Scrutin précédent introuvable.');
  if (earlier.resolutionId !== draft.resolutionId) return fail('Le scrutin précédent concerne une autre résolution.');
  if ((draft.round ?? 1) !== (earlier.round ?? 1) || (draft.candidateId ?? null) !== (earlier.candidateId ?? null)
    || (draft.round === 2 && draft.firstRoundId !== earlier.firstRoundId)) {
    return fail('Le nouveau scrutin doit porter sur le même tour et le même candidat que le précédent.');
  }
  const rec = recordBallot(dossier, draft, { now, linked: true });
  if (!rec.ok) return rec;
  const next = rec.dossier;
  const created = next.ballots.items[next.ballots.items.length - 1];
  created.linkedTo = linkedTo;
  created.linkReason = reason.trim();
  created.round = earlier.round;
  created.firstRoundId = earlier.firstRoundId ?? null; // a re-vote of a passerelle round stays attached to its first round
  created.operative = operative === 'new';
  next.ballots.items.find((x) => x.id === linkedTo).operative = operative === 'earlier';
  return { ok: true, dossier: next, ballot: created };
}

export function recordNoDecision(dossier, resolutionId, { reason, firstRoundId = null } = {}, { now = new Date() } = {}) {
  if (blank(reason)) return fail('Indiquez le motif (question retirée, reportée ou non mise aux voix).');
  const resolution = dossier.resolutions.items.find((r) => r.id === resolutionId);
  if (!resolution) return fail('Résolution introuvable.');
  if (resolution.rule === 'information') return fail('Un point d\'information ne reçoit pas d\'entrée « sans décision ».');
  const items = dossier.ballots.items;
  if (items.some((b) => b.kind === 'no-decision' && b.resolutionId === resolutionId)) return fail('Cette résolution a déjà une entrée sans décision.');
  if (firstRoundId !== null) {
    const first = findBallot(dossier, firstRoundId);
    if (!first || first.resolutionId !== resolutionId) return fail('Premier tour introuvable pour cette résolution.');
  } else if (items.some((b) => b.kind === 'ballot' && b.resolutionId === resolutionId)) {
    return fail('Un scrutin a eu lieu : désignez le tour qui a eu lieu.');
  }
  const next = structuredClone(dossier);
  const id = `b${next.ballots.nextId}`;
  next.ballots.nextId += 1;
  const item = {
    id, kind: 'no-decision', resolutionId, title: resolution.title, text: resolution.text, rule: resolution.rule,
    reason: reason.trim(), firstRoundId, position: next.ballots.items.length + 1,
    time: clock(now), recordedAt: now.toISOString(),
  };
  next.ballots.items.push(item);
  return { ok: true, dossier: next, ballot: item };
}
