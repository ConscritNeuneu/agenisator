// Pure model of the printed procès-verbal. No DOM, no storage. Reads recorded snapshots only:
// edits to the working resolutions or later attendance changes never rewrite a recorded ballot.
// Deliberately carries no override data: that stays in the interface and the JSON.
import { numberResolutions, RULES } from './resolutions.js';
import { openingTotals, openingEntries, describeEvent, eventAnchorIndex } from './attendance.js';
import { parseText } from './richtext.js';
import { passerelleStatus } from './passerelle.js';
import { withRequiredFigures } from './voting.js';
import { passerelleOf, articleOf } from './rules.js';
import { FONDS_NUDGE, pendingFondsChoices } from './resolution-models.js';

const lines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);

// "Majorité requise : N tantièmes (article X)": N is read from the frozen calculation thresholds
// (voting.js computes the smallest integer that meets each condition). The art. 26 line adds the headcount.
const requiredOf = (th) => th?.required;
const REQUIREMENTS = {
  art24: (c) => `Majorité requise : ${requiredOf(c.thresholds.adoption)} tantièmes (article 24)`,
  art25: (c) => `Majorité requise : ${requiredOf(c.thresholds.adoption)} tantièmes (article 25)`,
  art26: (c) => `Majorité requise : ${requiredOf(c.thresholds.adoptionWeight)} tantièmes et plus de la moitié des ${c.N} copropriétaires, soit au moins ${requiredOf(c.thresholds.adoptionHeadcount)} (article 26)`,
  'art26-1': (c) => `Majorité requise : ${requiredOf(c.thresholds.adoption)} tantièmes (article 26-1)`,
  unanimity: (c) => `Majorité requise : ${requiredOf(c.thresholds.adoption)} tantièmes (unanimité)`,
};
// Cosmetic sentence for bureau resolutions (kind 'bureau') (checkbox in the minutes form). Never used in any count.
const BUREAU_SENTENCE = 'Les copropriétaires ayant voté par correspondance sont réputés ne pas avoir participé au vote.';

const frDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

// Where the voted text differs from the notified edition in force, say which agenda point it replaces.
function agendaReference(dossier, snapshot) {
  const edition = dossier.publications.editions.find((e) => e.id === snapshot.editionId);
  if (!edition) return null;
  const when = `édition n° ${edition.number} de l'ordre du jour notifiée le ${frDate(edition.notifiedAt)}`;
  const item = edition.items.find((i) => i.id === snapshot.resolutionId);
  if (!item) return `Question non inscrite à l'ordre du jour notifié (${when}).`;
  if (item.title === snapshot.title && item.text === snapshot.text && item.rule === snapshot.rule) return null;
  return `Texte soumis au vote différent du texte notifié : point ${item.label} de l'ordre du jour (${when}).`;
}

export function summarize(snapshot) {
  const c = snapshot.calculation;
  const inCollege = snapshot.entries.filter((e) => e.inCollege && c.holders.find((h) => h.holderId === e.holderId)?.counted);
  const named = (choice) => inCollege.filter((e) => e.participating && e.choice === choice).map((e) => ({ name: e.name, weight: e.effectiveWeight }));
  const total = (list) => ({ count: list.length, weight: list.reduce((s, x) => s + x.weight, 0) });
  const pour = named('pour');
  const contre = named('contre');
  const abstainers = named('abstention');
  const isDefaillant = (e) => e.correspondence?.treatment === 'defaillant' && !e.participating;
  const defaillants = inCollege.filter(isDefaillant).map((e) => ({ name: e.name, weight: e.effectiveWeight }));
  const byCorrespondence = inCollege.filter((e) => e.participating && e.correspondence?.treatment === 'counted');
  // Défaillants (art. 17-1 A) are named on their own line; holders absent altogether are only counted.
  const away = inCollege.filter((e) => !e.participating && !isDefaillant(e)).map((e) => ({ name: e.name, weight: e.effectiveWeight }));
  const adopted = snapshot.adopted;
  return {
    adopted,
    outcomeLabel: adopted ? 'Résolution adoptée' : snapshot.outcome === 'no-expressed-votes' ? 'Résolution rejetée (aucun suffrage exprimé)' : 'Résolution rejetée',
    key: snapshot.key.name,
    collegeCount: c.N,
    collegeWeight: c.T,
    pour: total(pour), contre: total(contre), abstention: total(abstainers),
    notParticipating: total(away),
    defaillants,
    correspondence: { voters: total(byCorrespondence.map((e) => ({ weight: e.effectiveWeight }))) },
    // Opponents are named: on adoption the contre voters; on rejection those who voted in favour.
    namedOpposition: adopted ? { kind: 'contre', holders: contre } : { kind: 'favorable', holders: pour },
    abstainers,
    // Named lists per choice, for wording that lets the caller choose which lines carry names.
    holders: { pour, contre, abstention: abstainers },
    requirement: (REQUIREMENTS[snapshot.votingRule] ?? (() => ''))(withRequiredFigures(c)),
  };
}

// Candidate results. Elected / not elected come from the confirmed review (the latest one);
// without a review each candidate shows the ballot result only ('adopted' / 'rejected').
function summarizeCouncil(ballots, review) {
  const byCandidate = new Map((review?.entries ?? []).map((e) => [e.candidateId, e]));
  // One entry per candidate: every round is shown, the last round decides.
  const order = [];
  const rounds = new Map();
  for (const b of [...ballots].sort((x, y) => (x.round ?? 1) - (y.round ?? 1) || x.position - y.position)) {
    if (!rounds.has(b.candidateId)) { rounds.set(b.candidateId, []); order.push(b.candidateId); }
    rounds.get(b.candidateId).push(b);
  }
  const candidates = order.map((id) => {
    const list = rounds.get(id);
    const last = list[list.length - 1];
    const r = byCandidate.get(id);
    const status = r ? (r.elected ? 'elected' : 'not-elected') : (last.adopted ? 'adopted' : 'rejected');
    const summaries = list.map((b) => {
      const ballot = summarize(b);
      ballot.outcomeLabel = b.adopted ? 'Majorité requise atteinte pour cette candidature' : 'Majorité requise non atteinte pour cette candidature';
      return { round: b.round ?? 1, roundLabel: list.length > 1 ? ((b.round ?? 1) === 2 ? 'Second vote immédiat' : 'Premier vote') : null, ballot };
    });
    return { name: last.candidateName, status, reason: r ? r.reason : '', ballot: summaries[summaries.length - 1].ballot, rounds: summaries };
  });
  return {
    candidates,
    reviewed: Boolean(review),
    seats: review ? review.seats : null,
    noMember: review ? review.noMember : false,
    notes: review ? review.notes : '',
    elected: candidates.filter((c) => c.status === 'elected').map((c) => c.name),
    notElected: review ? candidates.filter((c) => c.status === 'not-elected').map((c) => c.name) : [],
  };
}

export const withdrawalLine = (reason) => (reason && reason.trim()
  ? `Ce point a été retiré de l'ordre du jour (motif : ${reason.trim()}).`
  : 'Ce point a été retiré de l\'ordre du jour ; il n\'a pas fait l\'objet d\'une décision.');

export function buildMinutes(dossier) {
  const m = dossier.meeting;
  const minutes = dossier.minutes;
  const register = dossier.register;
  const generalKey = register.keys[0];
  const resolutions = dossier.resolutions.items;
  const byId = new Map(resolutions.map((r) => [r.id, r]));
  // Not printed: ballots replaced by a linked new ballot, and first rounds shown inside a no-decision entry.
  const firstRounds = new Set(dossier.ballots.items.filter((s) => s.kind === 'no-decision' && s.firstRoundId).map((s) => s.firstRoundId));
  // Agenda order first (a revote is recorded late but stays where its resolution sits), then recorded position.
  const agendaIndex = new Map(resolutions.map((r, i) => [r.id, i]));
  const agendaRank = (s) => agendaIndex.get(s.resolutionId) ?? Infinity;
  const snapshots = [...dossier.ballots.items].filter((s) => s.operative !== false && !firstRounds.has(s.id))
    .sort((a, b) => (agendaRank(a) === agendaRank(b) ? 0 : agendaRank(a) < agendaRank(b) ? -1 : 1) || a.position - b.position);
  const byBallotId = new Map(dossier.ballots.items.map((s) => [s.id, s]));
  const recorded = new Set(snapshots.map((s) => s.resolutionId));
  // A recorded item is printed unless the resolution is back to draft.
  // A dismissed resolution keeps its number even without a ballot.
  const printed = (r) => (recorded.has(r.id) || r.completion === 'dismissed') && r.completion !== 'draft';
  const labels = new Map(numberResolutions(dossier.resolutions, printed).map((n) => [n.id, n.label]));

  // Attendance events are placed after the items are built (see below), by the resolution they are placed before.
  const eventItem = (e) => ({ kind: 'event', time: e.time, ...describeEvent(e, register) });
  const items = [];
  const councilItems = new Map();
  const skips = new Map((dossier.ballots.skips ?? []).map((k) => [k.resolutionId, k.reason]));
  const hasSecond = new Set(snapshots.filter((s) => s.round === 2).map((s) => s.firstRoundId));
  const bureauMismatches = [];
  const dismissedDone = new Set();
  const dismissedItem = (r, title, time) => ({ label: labels.get(r.id), title: title ?? r.title, resolutionId: r.id, kind: 'dismissed', blocks: [], round: 1, time, dismissReason: r.dismissReason ?? null, withdrawal: withdrawalLine(r.dismissReason) });
  for (const s of snapshots) {
    if (!labels.has(s.resolutionId)) continue;
    // Dismissed: one withdrawal entry at the slot of its first ballot; no counts, no further rounds.
    if (byId.get(s.resolutionId)?.completion === 'dismissed') {
      if (!dismissedDone.has(s.resolutionId)) { dismissedDone.add(s.resolutionId); items.push(dismissedItem(byId.get(s.resolutionId), s.title, s.time)); }
      continue;
    }
    // Candidate ballots and the council review of one resolution print as a single item.
    if (s.kind === 'council-review' || (s.kind === 'ballot' && s.candidateId)) {
      let item = councilItems.get(s.resolutionId);
      if (!item) {
        item = { resolutionId: s.resolutionId, label: labels.get(s.resolutionId), title: s.title, kind: 'council', blocks: parseText(s.text), rule: s.rule, time: s.time, round: 1, roundLabel: null, passerelleNote: null, ballot: null, noDecision: null, ballots: [], review: null };
        councilItems.set(s.resolutionId, item);
        items.push(item);
      }
      if (s.kind === 'ballot') item.ballots.push(s); else item.review = s;
      continue;
    }
    const article = passerelleOf(s.rule)?.article;
    const second = s.round === 2;
    const first = !second && s.kind === 'ballot' && hasSecond.has(s.id);
    const bureau = s.kind === 'ballot' && byId.get(s.resolutionId)?.kind === 'bureau';
    const sentence = bureau && minutes.bureauCorrespondenceSentence;
    const summary = s.kind === 'ballot' ? summarize(s) : null;
    const mismatch = Boolean(sentence && summary.correspondence.voters.count > 0);
    if (mismatch) bureauMismatches.push(s.title);
    items.push({
      resolutionId: s.resolutionId,
      bureauSentence: sentence ? BUREAU_SENTENCE : null,
      bureauMismatch: mismatch,
      label: labels.get(s.resolutionId),
      title: s.title,
      kind: s.kind,
      // The second round does not repeat the text; its label says which round and which article.
      blocks: second ? [] : parseText(s.text),
      rule: s.rule,
      time: s.time,
      round: s.round ?? 1,
      roundLabel: second ? `Second vote immédiat (article ${article})` : first ? `Premier vote (article ${articleOf(s.rule)})` : null,
      passerelleNote: !second && article && skips.has(s.resolutionId) && s.calculation?.passerelle?.eligible
        ? `Second vote (article ${article}) non organisé : ${skips.get(s.resolutionId)}` : null,
      agendaReference: s.kind === 'ballot' && !second ? agendaReference(dossier, s) : null,
      ballot: summary,
      noDecision: s.kind === 'no-decision'
        ? { reason: s.reason, firstRound: s.firstRoundId ? summarize(byBallotId.get(s.firstRoundId)) : null }
        : null,
    });
  }
  // Dismissed resolutions without any ballot go after the item of the nearest earlier printed resolution.
  resolutions.forEach((r, index) => {
    if (r.completion !== 'dismissed' || dismissedDone.has(r.id)) return;
    let at = 0;
    for (let k = index - 1; k >= 0; k--) {
      const last = items.map((it) => it.resolutionId).lastIndexOf(resolutions[k].id);
      if (last >= 0) { at = last + 1; break; }
    }
    items.splice(at, 0, dismissedItem(r, r.title, null));
  });
  // Each event is printed just before the first item of its anchor resolution; when that resolution has no
  // printed item (draft), before the first item of the next resolution that has one, else at the end.
  // Events at the same spot keep their recorded order.
  const withEvents = [];
  const eventsBefore = new Map();
  const itemResolutions = new Set(items.map((it) => it.resolutionId));
  for (const e of dossier.attendance.events) {
    let target = null;
    for (let k = eventAnchorIndex(e, resolutions); k < resolutions.length; k++) {
      if (itemResolutions.has(resolutions[k].id)) { target = resolutions[k].id; break; }
    }
    if (!eventsBefore.has(target)) eventsBefore.set(target, []);
    eventsBefore.get(target).push(e);
  }
  const placed = new Set();
  for (const item of items) {
    if (!placed.has(item.resolutionId)) {
      placed.add(item.resolutionId);
      for (const e of eventsBefore.get(item.resolutionId) ?? []) withEvents.push(eventItem(e));
    }
    withEvents.push(item);
  }
  for (const e of eventsBefore.get(null) ?? []) withEvents.push(eventItem(e));
  items.splice(0, items.length, ...withEvents);
  for (const item of items) if (item.kind === 'council') {
    const { ballots, review } = item;
    delete item.ballots; delete item.review;
    item.council = summarizeCouncil(ballots, review);
  }

  // The attendance list is the opening attendance: later events are printed in the proceedings.
  const opening = { ...dossier.attendance, entries: openingEntries(dossier.attendance) };
  const totals = openingTotals(opening, register);
  const weight = (b) => b.weights[generalKey] ?? 0;
  const groupDefs = [['present', 'Copropriétaires présents'], ['represented', 'Copropriétaires représentés'], ['absent', 'Copropriétaires absents et non représentés']];
  const holderName = (id) => register.holders.find((h) => h.id === id)?.name ?? id;
  const groups = groupDefs.map(([kind, label]) => {
    const holders = register.holders
      .filter((h) => (opening.entries[h.id]?.status ?? 'absent') === kind)
      .map((h) => {
        const e = opening.entries[h.id];
        const proxy = kind === 'represented' && e?.proxy ? (e.proxy.type === 'holder' ? holderName(e.proxy.holderId) : e.proxy.name) : null;
        return { name: h.name, weight: h.weights[generalKey] ?? 0, proxy };
      });
    return { kind, label, count: totals[kind].count, weight: weight(totals[kind]), holders };
  });

  const warnings = [];
  if (register.holders.length === 0) warnings.push('Aucun registre de vote : les présences et les totaux seront vides.');
  if (!m.closingTime) warnings.push('L\'heure de clôture n\'est pas renseignée.');
  if (!minutes.roles.president.trim()) warnings.push('Le président de séance n\'est pas indiqué.');
  for (const r of resolutions) {
    if (!recorded.has(r.id) && r.completion !== 'draft' && r.completion !== 'dismissed') {
      warnings.push(`La résolution « ${r.title} » n'a pas été mise aux voix ni marquée comme traitée : elle ne figurera pas dans le procès-verbal.`);
    } else if (recorded.has(r.id) && r.completion === 'draft') {
      warnings.push(`La résolution « ${r.title} » est un brouillon ayant un résultat enregistré : elle ne figurera pas dans le procès-verbal.`);
    }
  }

  for (const r of pendingFondsChoices(resolutions.filter((x) => x.completion !== 'draft' && x.completion !== 'dismissed'))) {
    warnings.push(`« ${r.title} » : ${FONDS_NUDGE}`);
  }
  for (const title of bureauMismatches) {
    warnings.push(`« ${title} » : la mention « réputés ne pas avoir participé » est cochée alors que des votes par correspondance sont comptés ; la mention est imprimée sans modifier le décompte.`);
  }
  for (const item of items) if (item.kind === 'council' && !item.council.reviewed) {
    warnings.push(`Désignation du conseil syndical (« ${item.title} ») : le nombre de sièges et l'éligibilité n'ont pas été confirmés ; le procès-verbal ne dit pas qui est élu.`);
  }
  for (const item of items) if (item.kind === 'council') {
    if (item.council.reviewed && item.council.seats !== null && item.council.elected.length > item.council.seats) {
      warnings.push(`Désignation du conseil syndical : ${item.council.elected.length} élus pour ${item.council.seats} siège(s) (écart pris en compte par le secrétaire).`);
    }
    const voted = new Set(item.council.candidates.map((c) => c.name));
    for (const c of dossier.council?.candidates ?? []) {
      if (!voted.has(c.name)) warnings.push(`Candidat « ${c.name} » : aucun scrutin enregistré ; il ne figurera pas dans le procès-verbal.`);
    }
  }
  for (const e of passerelleStatus(dossier)) {
    const r = byId.get(e.resolutionId);
    if (r && r.completion !== 'draft' && e.state !== 'done' && e.state !== 'skipped') {
      const who = e.candidateId ? ` (candidat « ${dossier.council?.candidates.find((c) => c.id === e.candidateId)?.name ?? e.candidateId} »)` : '';
      warnings.push(`Le second vote de « ${r.title} »${who} n'est ni enregistré ni écarté : le procès-verbal ne le mentionne pas.`);
    }
  }

  const roles = minutes.roles;
  const signatures = [{ role: 'Le président de séance', name: roles.president }];
  if (roles.syndicIsSecretary) signatures.push({ role: 'Le syndic, secrétaire de séance', name: roles.syndic });
  else signatures.push({ role: 'Le secrétaire de séance', name: roles.secretary });
  signatures.push({ role: 'Le premier scrutateur', name: roles.scrutateur1 }, { role: 'Le deuxième scrutateur', name: roles.scrutateur2 });
  if (!roles.syndicIsSecretary && roles.additionalSyndicBlock) signatures.push({ role: 'Le syndic', name: roles.syndic });

  return {
    header: {
      buildingName: dossier.building.name, buildingAddress: dossier.building.address,
      date: m.date, place: m.place, host: m.host, openingTime: m.openingTime, closingTime: m.closingTime,
      accountingYear: m.accountingYear, budgetYear: m.budgetYear,
    },
    roles: { ...roles },
    attendance: {
      key: generalKey ?? '',
      groups,
      participating: { count: totals.participating.count, weight: weight(totals.participating) },
      total: { count: totals.total.count, weight: weight(totals.total) },
      blankProxyAllocator: dossier.attendance.blankProxyAllocator ?? '',
    },
    items,
    reservations: lines(minutes.reservations),
    incidents: lines(minutes.incidents),
    closingTime: m.closingTime,
    closingText: minutes.closingText,
    legalRemarks: minutes.legalRemarks,
    closingRemarks: minutes.closingRemarks,
    feuille: minutes.feuilleExternal
      ? 'La feuille de présence, certifiée par le président de séance, est tenue séparément par le secrétaire et annexée au présent procès-verbal.'
      : 'La feuille de présence, certifiée par le président de séance, est annexée au présent procès-verbal.',
    signatures,
    warnings,
    draftVotedIds: resolutions.filter((r) => recorded.has(r.id) && r.completion === 'draft').map((r) => r.id),
  };
}
