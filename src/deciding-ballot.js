// Pure choice of the deciding ballot of each agenda point, from recorded snapshots only.
// Shared by the PV builder and (later) the notification letters, so both always agree.
// Not retained: ballots replaced by a linked revote (operative === false) and first rounds that a
// no-decision entry already shows.

// Operative snapshots in agenda order (a revote is recorded late but stays where its resolution sits),
// then in recorded position.
export function operativeSnapshots(dossier) {
  const resolutions = dossier.resolutions.items;
  const firstRounds = new Set(dossier.ballots.items.filter((s) => s.kind === 'no-decision' && s.firstRoundId).map((s) => s.firstRoundId));
  const agendaIndex = new Map(resolutions.map((r, i) => [r.id, i]));
  const rank = (s) => agendaIndex.get(s.resolutionId) ?? Infinity;
  return [...dossier.ballots.items].filter((s) => s.operative !== false && !firstRounds.has(s.id))
    .sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1) || a.position - b.position);
}

const isCandidateBallot = (s) => s.kind === 'ballot' && Boolean(s.candidateId);

// Returns { snapshots, byResolution } where byResolution maps each resolution id to one of:
//   { kind: 'dismissed', dismissReason }
//   { kind: 'information', snapshot }
//   { kind: 'ballot', snapshot }            the last round (a no-decision snapshot has kind 'no-decision')
//   { kind: 'no-decision', snapshot }
//   { kind: 'council', candidates: [{ candidateId, name, snapshot }], review }   last round per candidate
//   { kind: 'none' }                        nothing recorded (also drafts)
export function decidingBallots(dossier) {
  const snapshots = operativeSnapshots(dossier);
  const byResolution = new Map();
  for (const r of dossier.resolutions.items) {
    if (r.completion === 'dismissed') { byResolution.set(r.id, { kind: 'dismissed', dismissReason: r.dismissReason ?? null }); continue; }
    const own = r.completion === 'draft' ? [] : snapshots.filter((s) => s.resolutionId === r.id);
    const candidateBallots = own.filter(isCandidateBallot);
    const review = own.filter((s) => s.kind === 'council-review').pop() ?? null;
    if (candidateBallots.length > 0 || review) {
      const order = [];
      const last = new Map();
      for (const b of [...candidateBallots].sort((x, y) => (x.round ?? 1) - (y.round ?? 1) || x.position - y.position)) {
        if (!last.has(b.candidateId)) order.push(b.candidateId);
        last.set(b.candidateId, b);
      }
      byResolution.set(r.id, { kind: 'council', candidates: order.map((id) => ({ candidateId: id, name: last.get(id).candidateName, snapshot: last.get(id) })), review });
      continue;
    }
    const decisive = own.filter((s) => s.kind !== 'council-review')
      .sort((x, y) => (x.round ?? 1) - (y.round ?? 1) || x.position - y.position).pop();
    byResolution.set(r.id, decisive ? { kind: decisive.kind, snapshot: decisive } : { kind: 'none' });
  }
  return { snapshots, byResolution };
}
