// Pure model of the post-AG notification letters (ticket 114, spec 111). No DOM, no storage.
// notificationDocuments() is the counterpart of holderDocuments() (src/liasse.js): it returns everything
// the renderer needs for one holder. It reads frozen data only (notified agenda, recorded ballots, register,
// syndic), never the live attendance, and shares the PV's deciding-ballot selection and summarize() so the
// letter can never disagree with the PV. French wording lives in src/notification-wording.js.
import { liasseSource } from './liasse.js';
import { decidingBallots } from './deciding-ballot.js';
import { summarize, withdrawalLine } from './pv.js';
import { printLabel } from './resolutions.js';

const lines = (text) => String(text ?? '').split('\n').map((l) => l.trim()).filter((l) => l !== '');

// The holder's vote on one recorded ballot snapshot, and the status that follows (art. 42 al. 2).
//   opposant  : contre on an adopted ballot, pour on a rejected one.
//   defaillant: absent and not represented, or a correspondence « pour » not counted (art. 17-1 A).
// Abstainers and holders who were present without voting are neither.
export function holderPosition(snapshot, holderId) {
  const e = snapshot.entries.find((x) => x.holderId === holderId);
  if (!e) return { vote: 'not-registered', status: null };
  const counted = snapshot.calculation.holders.find((h) => h.holderId === holderId)?.counted;
  if (!e.inCollege || !counted) return { vote: 'not-concerned', status: null };
  if (!e.participating) {
    const c = e.correspondence;
    if (c?.treatment === 'defaillant') {
      // Amendment case: neither a manual decision nor a candidate ballot the form does not name (both frozen on the treatment).
      const amended = !c.overridden && !c.candidateConfirmation;
      return { vote: amended ? 'correspondence-defaillant' : 'correspondence-assimilated', status: 'defaillant' };
    }
    return { vote: 'absent', status: 'defaillant' };
  }
  if (e.choice === 'pour' || e.choice === 'contre' || e.choice === 'abstention') {
    const opposed = snapshot.adopted ? e.choice === 'contre' : e.choice === 'pour';
    return { vote: e.choice, status: opposed ? 'opposant' : null };
  }
  return { vote: 'not-participating', status: null };
}

// A council point is one result per candidate (last round decides; the confirmed review says elected or not).
// The holder's position on each candidate follows the candidate's ballot; the point status sums them up
// (opposant wins over defaillant).
function councilPoint(base, deciding, holderId) {
  const entries = new Map((deciding.review?.entries ?? []).map((e) => [e.candidateId, e]));
  const candidates = deciding.candidates.map((c) => {
    const review = entries.get(c.candidateId);
    const outcome = review ? (review.elected ? 'elected' : 'not-elected') : (c.snapshot.adopted ? 'adopted' : 'rejected');
    return { candidateId: c.candidateId, name: c.name, outcome, ...holderPosition(c.snapshot, holderId) };
  });
  const status = candidates.some((c) => c.status === 'opposant') ? 'opposant' : candidates.some((c) => c.status === 'defaillant') ? 'defaillant' : null;
  return { ...base, kind: 'council', candidates, status };
}

function pointOf(item, deciding, holderId) {
  const base = { id: item.id, label: item.label, printLabel: printLabel(item.label), title: item.title, kind: 'none', outcome: null, vote: null, status: null };
  if (deciding?.kind === 'dismissed') return { ...base, kind: 'dismissed', withdrawal: withdrawalLine(deciding.dismissReason) };
  if (deciding?.kind === 'information' || item.rule === 'information') return { ...base, kind: 'information' };
  if (deciding?.kind === 'ballot') {
    return { ...base, kind: 'ballot', outcome: summarize(deciding.snapshot).outcomeLabel, ...holderPosition(deciding.snapshot, holderId) };
  }
  if (deciding?.kind === 'no-decision') return { ...base, kind: 'no-decision', reason: String(deciding.snapshot.reason ?? '').trim() };
  if (deciding?.kind === 'council') return councilPoint(base, deciding, holderId);
  return base;
}

// `today` (ISO date) is the letter date; the renderer passes the printing day.
export function notificationDocuments(dossier, holderId, { today = null, source = liasseSource(dossier), deciding = decidingBallots(dossier) } = {}) {
  const holder = dossier.register.holders.find((h) => h.id === holderId);
  if (!holder) return null;
  const defaultLines = lines(dossier.building.defaultAddress);
  const own = lines(holder.address);
  const h = source.agenda.header;
  const s = dossier.syndic;
  const syndicAddress = lines(s.address);
  const suffix = s.volunteer ? 'syndic bénévole' : 'syndic';
  const points = source.agenda.items.map((item) => pointOf(item, deciding.byResolution.get(item.id), holderId));
  const concerned = points.filter((p) => p.status !== null);
  const formalRequired = concerned.length > 0;
  const formalForced = Boolean(dossier.notifications?.[holderId]?.forceFormal);
  return {
    draft: source.draft,
    holder: {
      id: holder.id, name: holder.name, formalName: holder.mailName || holder.name, grammaticalForm: holder.grammaticalForm ?? 'singular',
      email: holder.email ?? '', channel: holder.notificationChannel ?? 'lre',
    },
    recipient: [holder.mailName || holder.name, ...(own.length ? own : defaultLines)],
    building: { name: h.buildingName ?? '', address: lines(h.buildingAddress).length ? lines(h.buildingAddress) : defaultLines },
    meeting: { date: h.date, type: h.meetingType ?? 'ordinaire', accountingYear: h.accountingYear },
    letterDate: today,
    syndic: { name: s.name, email: s.email, address: syndicAddress.length ? syndicAddress : defaultLines, sentFrom: s.sentFrom, volunteer: s.volunteer },
    signature: s.name ? `${s.name}, ${suffix}` : suffix,
    sender: ['Syndicat des copropriétaires', dossier.building.name, ...defaultLines].filter((l) => l !== ''),
    points,
    concerned,
    formalRequired,
    formalForced,
    formal: formalRequired || formalForced,
  };
}

// One result per holder, in register order.
export function allNotificationDocuments(dossier, options = {}) {
  const source = options.source ?? liasseSource(dossier);
  const deciding = options.deciding ?? decidingBallots(dossier);
  return dossier.register.holders.map((h) => notificationDocuments(dossier, h.id, { ...options, source, deciding }));
}
