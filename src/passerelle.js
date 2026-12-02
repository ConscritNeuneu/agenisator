// Second ballots (passerelles of art. 25-1 and art. 26-1). Pure: no DOM, no storage.
//
// State lives in dossier.ballots next to the snapshots:
//   skips:      [{ resolutionId, reason, recordedAt }]      passerelle not organised, with a reason
//   selections: [{ resolutionId, reason, recordedAt }]      operator choice among several eligible competitors
// A round-2 snapshot (ballots.js) has round 2 and firstRoundId = the round-1 snapshot id.
//
// A first-round failure that qualifies stays "pending" until a round 2 is recorded or skipped.
// Competition: resolutions sharing a resolution group (groupId) compete. No passerelle is offered
// for any of them until each competitor has a first round; if several qualify, the operator selects one.
// Round 2 never chains: an art. 26-1 failure ends the process (voting.js gives no passerelle for it).

// Standard models whose regime allows the passerelle, and the one that does not by default.
const MODEL_DEFAULTS = {
  'fonds-travaux': true, syndic: true, 'conseil-syndical': true, marches: false,
};

// resolution.passerelle: true/false is the secretary's explicit choice; null/undefined = derived.
export function passerelleAllowedFor(resolution) {
  if (typeof resolution.passerelle === 'boolean') return resolution.passerelle;
  if (resolution.templateId && resolution.templateId in MODEL_DEFAULTS) return MODEL_DEFAULTS[resolution.templateId] && ['art25', 'art26'].includes(resolution.rule);
  return resolution.rule === 'art25' || resolution.rule === 'art26';
}

const reasonOf = (s) => (typeof s === 'string' ? s.trim() : '');

export function firstRoundOf(ballots, resolutionId) {
  // A ballot replaced by a linked new ballot (operative === false) no longer counts.
  const rounds = ballots.items.filter((b) => b.kind === 'ballot' && b.operative !== false && b.resolutionId === resolutionId && (b.round ?? 1) === 1);
  return rounds[rounds.length - 1] ?? null;
}

export function secondRoundOf(ballots, firstId) {
  return ballots.items.find((b) => b.kind === 'ballot' && b.operative !== false && b.round === 2 && b.firstRoundId === firstId) ?? null;
}

function competitors(dossier, resolution) {
  if (!resolution.groupId) return [];
  return dossier.resolutions.items.filter((r) => r.id !== resolution.id && r.groupId === resolution.groupId
    && r.rule !== 'information' && r.completion !== 'draft');
}

// -> array of { resolutionId, firstBallotId, nextRule, state, skipReason?, waitingFor?, secondBallotId? }
// with an extra property newAssemblyFlags: [{ resolutionId, ballotId }] (art. 25 below one third).
// states: done, skipped, blocked (competitors lack a first round), needs-selection, ready.
export function passerelleStatus(dossier) {
  const ballots = dossier.ballots;
  const skips = ballots.skips ?? [];
  const selections = ballots.selections ?? [];
  const byResolution = new Map(dossier.resolutions.items.map((r) => [r.id, r]));
  const firsts = [];
  const flags = [];
  for (const r of dossier.resolutions.items) {
    const b = firstRoundOf(ballots, r.id);
    if (!b) continue;
    const c = b.calculation;
    if (c.newAssemblyPossible && !b.adopted) flags.push({ resolutionId: r.id, ballotId: b.id });
    if (!c.passerelle?.eligible) continue;
    firsts.push({ resolution: r, ballot: b });
  }
  const pendingIds = [];
  const entries = firsts.map(({ resolution, ballot }) => {
    const e = { resolutionId: resolution.id, firstBallotId: ballot.id, nextRule: ballot.calculation.passerelle.nextRule };
    const second = secondRoundOf(ballots, ballot.id);
    const skip = skips.find((s) => s.resolutionId === resolution.id);
    if (second) return { ...e, state: 'done', secondBallotId: second.id };
    if (skip) return { ...e, state: 'skipped', skipReason: skip.reason };
    pendingIds.push(resolution.id);
    return e;
  });
  for (const e of entries) {
    if (e.state) continue;
    const resolution = byResolution.get(e.resolutionId);
    const waiting = competitors(dossier, resolution).filter((r) => !firstRoundOf(ballots, r.id));
    if (waiting.length) { e.state = 'blocked'; e.waitingFor = waiting.map((r) => r.id); continue; }
    const rivals = pendingIds.filter((id) => id !== e.resolutionId && competitors(dossier, resolution).some((r) => r.id === id));
    const selected = selections.some((s) => s.resolutionId === e.resolutionId);
    e.state = rivals.length === 0 || selected ? 'ready' : 'needs-selection';
  }
  entries.newAssemblyFlags = flags;
  return entries;
}

export function skipPasserelle(dossier, resolutionId, reason, { now = new Date() } = {}) {
  const entry = passerelleStatus(dossier).find((e) => e.resolutionId === resolutionId);
  if (!entry || entry.state === 'done' || entry.state === 'skipped') return { ok: false, error: 'Aucun second vote en attente pour cette résolution.' };
  if (!reasonOf(reason)) return { ok: false, error: 'Indiquez pourquoi le second vote n\'est pas organisé.' };
  const next = structuredClone(dossier);
  next.ballots.skips = [...(next.ballots.skips ?? []), { resolutionId, reason: reasonOf(reason), recordedAt: now.toISOString() }];
  return { ok: true, dossier: next };
}

export function selectForPasserelle(dossier, resolutionId, reason, { now = new Date() } = {}) {
  const entry = passerelleStatus(dossier).find((e) => e.resolutionId === resolutionId);
  if (!entry || entry.state !== 'needs-selection') return { ok: false, error: 'Aucune sélection nécessaire pour cette résolution.' };
  if (!reasonOf(reason)) return { ok: false, error: 'Indiquez le motif du choix de ce candidat.' };
  const next = structuredClone(dossier);
  next.ballots.selections = [...(next.ballots.selections ?? []), { resolutionId, reason: reasonOf(reason), recordedAt: now.toISOString() }];
  return { ok: true, dossier: next };
}
