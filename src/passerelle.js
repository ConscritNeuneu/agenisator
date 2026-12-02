// Second ballots (passerelles of art. 25-1 and art. 26-1). Pure: no DOM, no storage.
//
// State lives in dossier.ballots next to the snapshots:
//   skips:      [{ resolutionId, reason, recordedAt }]      passerelle not organised, with a reason
//   selections: [{ resolutionId, reason, recordedAt }]      operator choice among several eligible competitors
// A round-2 snapshot (ballots.js) has round 2 and firstRoundId = the round-1 snapshot id.
//
// A first-round failure that qualifies stays "pending" until a round 2 is recorded or skipped.
// Competition: resolutions sharing the secretary's competition marker (competitionId, e.g. several quotes
// for the same works) compete. Grouping (groupId) is formatting only and never competes. No passerelle is
// offered for a competitor until each of them has a first round; if several qualify, the operator selects one.
// Council candidates are independent: every (resolution, candidate) pair has its own first and second round.
// Round 2 never chains: an art. 26-1 failure ends the process (voting.js gives no passerelle for it).

import { passerelleOf } from './rules.js';

// Standard models whose regime allows the passerelle, and the one that does not by default.
const MODEL_DEFAULTS = {
  'fonds-travaux': true, syndic: true, 'conseil-syndical': true, marches: false,
};

// resolution.passerelle: true/false is the secretary's explicit choice; null/undefined = derived.
export function passerelleAllowedFor(resolution) {
  if (typeof resolution.passerelle === 'boolean') return resolution.passerelle;
  if (resolution.templateId && resolution.templateId in MODEL_DEFAULTS) return MODEL_DEFAULTS[resolution.templateId] && passerelleOf(resolution.rule) !== null;
  return passerelleOf(resolution.rule) !== null;
}

const reasonOf = (s) => (typeof s === 'string' ? s.trim() : '');

export function firstRoundOf(ballots, resolutionId, candidateId = null) {
  // A ballot replaced by a linked new ballot (operative === false) no longer counts.
  const rounds = ballots.items.filter((b) => b.kind === 'ballot' && b.operative !== false && b.resolutionId === resolutionId
    && (b.round ?? 1) === 1 && (b.candidateId ?? null) === candidateId);
  return rounds[rounds.length - 1] ?? null;
}

export function secondRoundOf(ballots, firstId) {
  return ballots.items.find((b) => b.kind === 'ballot' && b.operative !== false && b.round === 2 && b.firstRoundId === firstId) ?? null;
}

function competitors(dossier, resolution) {
  if (!resolution.competitionId) return [];
  return dossier.resolutions.items.filter((r) => r.id !== resolution.id && r.competitionId === resolution.competitionId
    && r.rule !== 'information' && r.completion !== 'draft' && r.completion !== 'dismissed');
}

const sameTarget = (x, resolutionId, candidateId) => x.resolutionId === resolutionId && (x.candidateId ?? null) === candidateId;

// -> array of { resolutionId, candidateId|null, firstBallotId, nextRule, state, skipReason?, waitingFor?, secondBallotId? }
// with an extra property newAssemblyFlags: [{ resolutionId, ballotId }] (art. 25 below one third).
// states: done, skipped, blocked (competitors lack a first round), needs-selection, ready.
// The operative outcome decides: a first round whose outcome stands as adopted (including a forced adoption)
// has no passerelle; a forced rejection of a round the calculation made eligible keeps it.
export function passerelleStatus(dossier) {
  const ballots = dossier.ballots;
  const skips = ballots.skips ?? [];
  const selections = ballots.selections ?? [];
  const byResolution = new Map(dossier.resolutions.items.map((r) => [r.id, r]));
  const firsts = [];
  const flags = [];
  for (const r of dossier.resolutions.items) {
    // Ballots of a dismissed resolution stay in the data but take no part in second votes.
    if (r.completion === 'dismissed') continue;
    const candidateIds = new Set(ballots.items.filter((b) => b.kind === 'ballot' && b.resolutionId === r.id).map((b) => b.candidateId ?? null));
    for (const candidateId of candidateIds) {
      const b = firstRoundOf(ballots, r.id, candidateId);
      if (!b) continue;
      const c = b.calculation;
      if (c.newAssemblyPossible && !b.adopted) flags.push({ resolutionId: r.id, ballotId: b.id });
      if (!c.passerelle?.eligible || b.adopted) continue;
      firsts.push({ resolution: r, ballot: b, candidateId });
    }
  }
  const pendingIds = [];
  const entries = firsts.map(({ resolution, ballot, candidateId }) => {
    const e = { resolutionId: resolution.id, candidateId, firstBallotId: ballot.id, nextRule: ballot.calculation.passerelle.nextRule };
    const second = secondRoundOf(ballots, ballot.id);
    const skip = skips.find((s) => sameTarget(s, resolution.id, candidateId));
    if (second) return { ...e, state: 'done', secondBallotId: second.id };
    if (skip) return { ...e, state: 'skipped', skipReason: skip.reason };
    if (candidateId === null) pendingIds.push(resolution.id);
    return e;
  });
  for (const e of entries) {
    if (e.state) continue;
    if (e.candidateId !== null) { e.state = 'ready'; continue; }
    const resolution = byResolution.get(e.resolutionId);
    const waiting = competitors(dossier, resolution).filter((r) => !firstRoundOf(ballots, r.id));
    if (waiting.length) { e.state = 'blocked'; e.waitingFor = waiting.map((r) => r.id); continue; }
    const rivals = pendingIds.filter((id) => id !== e.resolutionId && competitors(dossier, resolution).some((r) => r.id === id));
    const selected = selections.some((s) => sameTarget(s, e.resolutionId, null));
    e.state = rivals.length === 0 || selected ? 'ready' : 'needs-selection';
  }
  entries.newAssemblyFlags = flags;
  return entries;
}

export function findPasserelle(dossier, resolutionId, candidateId = null) {
  return passerelleStatus(dossier).find((e) => e.resolutionId === resolutionId && e.candidateId === candidateId);
}

export function skipPasserelle(dossier, resolutionId, reason, { now = new Date(), candidateId = null } = {}) {
  const entry = findPasserelle(dossier, resolutionId, candidateId);
  if (!entry || entry.state === 'done' || entry.state === 'skipped') return { ok: false, error: 'Aucun second vote en attente pour cette résolution.' };
  if (!reasonOf(reason)) return { ok: false, error: 'Indiquez pourquoi le second vote n\'est pas organisé.' };
  const next = structuredClone(dossier);
  next.ballots.skips = [...(next.ballots.skips ?? []), { resolutionId, ...(candidateId ? { candidateId } : {}), reason: reasonOf(reason), recordedAt: now.toISOString() }];
  return { ok: true, dossier: next };
}

export function selectForPasserelle(dossier, resolutionId, reason, { now = new Date() } = {}) {
  const entry = findPasserelle(dossier, resolutionId, null);
  if (!entry || entry.state !== 'needs-selection') return { ok: false, error: 'Aucune sélection nécessaire pour cette résolution.' };
  if (!reasonOf(reason)) return { ok: false, error: 'Indiquez le motif du choix de ce candidat.' };
  const next = structuredClone(dossier);
  next.ballots.selections = [...(next.ballots.selections ?? []), { resolutionId, reason: reasonOf(reason), recordedAt: now.toISOString() }];
  return { ok: true, dossier: next };
}
