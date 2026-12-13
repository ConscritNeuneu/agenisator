// Status badges of a resolution card (ticket 95). Pure: no DOM, no storage. Display only: nothing here
// changes a ballot, an outcome or stored data.
// resolutionBadges(resolution, ballots, { preparing }) returns [{ id, label, tone }]; the first one is the
// main badge, the others (forced, corrected) qualify it. Tones: neutral | info | success | danger | warning.
import { COMPLETIONS } from './resolutions.js';

const completionLabel = (id) => COMPLETIONS.find((c) => c.id === id)?.label ?? id;
const COMPLETION_TONES = { draft: 'neutral', ready: 'info', done: 'neutral', dismissed: 'neutral' };
const completionBadge = (r) => ({ id: r.completion, label: completionLabel(r.completion), tone: COMPLETION_TONES[r.completion] ?? 'neutral' });
const INFORMATION = { id: 'information', label: 'Information (sans vote)', tone: 'info' };

// The ballot or « sans décision » entry that decides the resolution, chosen as in the minutes (pv.js):
// not replaced by a linked ballot, and not a first round shown inside a « sans décision » entry; the
// latest one wins (a second vote follows the first).
export function decidingEntry(resolutionId, ballots) {
  const own = ballots.filter((b) => b.resolutionId === resolutionId && (b.kind === 'ballot' || b.kind === 'no-decision'));
  const inNoDecision = new Set(own.filter((b) => b.kind === 'no-decision' && b.firstRoundId).map((b) => b.firstRoundId));
  const live = own.filter((b) => b.operative !== false && !inNoDecision.has(b.id));
  return live.sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).at(-1) ?? null;
}

// Outcome of one recorded ballot: Adoptée / Rejetée, then « Forcée » (manual override) and « Corrigée »
// (corrected after recording) when they apply.
export function ballotBadges(b) {
  const badges = [b.adopted ? { id: 'adopted', label: 'Adoptée', tone: 'success' } : { id: 'rejected', label: 'Rejetée', tone: 'danger' }];
  if (b.override) badges.push({ id: 'forced', label: 'Forcée', tone: 'warning' });
  if (b.revisions?.length) badges.push({ id: 'corrected', label: 'Corrigée', tone: 'warning' });
  return badges;
}

export function resolutionBadges(r, ballots, { preparing = false } = {}) {
  if (preparing) return r.rule === 'information' ? [completionBadge(r), INFORMATION] : [completionBadge(r)];
  if (r.completion === 'dismissed') return [completionBadge(r)];
  if (r.rule === 'information') return [INFORMATION];
  // Council elections are decided per candidate and by the council review, not by one ballot: the card
  // keeps its progress badge.
  if (r.kind === 'council') return [completionBadge(r)];
  const entry = decidingEntry(r.id, ballots);
  if (!entry) return [completionBadge(r)];
  if (entry.kind === 'no-decision') return [{ id: 'no-decision', label: 'Sans décision', tone: 'warning' }];
  return ballotBadges(entry);
}
