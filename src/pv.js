// Pure model of the printed procès-verbal. No DOM, no storage. Reads recorded snapshots only:
// edits to the working resolutions or later attendance changes never rewrite a recorded ballot.
// Deliberately carries no override data: that stays in the interface and the JSON.
import { numberResolutions, RULES } from './resolutions.js';
import { openingTotals } from './attendance.js';
import { parseText } from './richtext.js';

const lines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);

const REQUIREMENTS = {
  art24: () => 'Majorité des suffrages exprimés : voix pour supérieures aux voix contre (article 24).',
  art25: (c) => `Majorité absolue : plus de la moitié des ${c.T} tantièmes du collège (article 25).`,
  art26: (c) => `Double majorité : plus de la moitié des ${c.N} copropriétaires du collège et au moins les deux tiers des ${c.T} tantièmes (article 26).`,
  unanimite: (c) => `Unanimité des ${c.N} copropriétaires du collège.`,
};

function summarize(snapshot) {
  const c = snapshot.calculation;
  const inCollege = snapshot.entries.filter((e) => e.inCollege && e.effectiveWeight >= 0 && c.holders.find((h) => h.holderId === e.holderId)?.counted);
  const named = (choice) => inCollege.filter((e) => e.participating && e.choice === choice).map((e) => ({ name: e.name, weight: e.effectiveWeight }));
  const total = (list) => ({ count: list.length, weight: list.reduce((s, x) => s + x.weight, 0) });
  const pour = named('pour');
  const contre = named('contre');
  const abstainers = named('abstention');
  const away = inCollege.filter((e) => !e.participating).map((e) => ({ name: e.name, weight: e.effectiveWeight }));
  const adopted = snapshot.adopted;
  return {
    adopted,
    outcomeLabel: adopted ? 'Résolution adoptée' : snapshot.outcome === 'no-expressed-votes' ? 'Résolution rejetée (aucun suffrage exprimé)' : 'Résolution rejetée',
    key: snapshot.key.name,
    collegeCount: c.N,
    collegeWeight: c.T,
    pour: total(pour), contre: total(contre), abstention: total(abstainers),
    notParticipating: total(away),
    // Opponents are named: on adoption the contre voters; on rejection those who voted in favour.
    namedOpposition: adopted ? { kind: 'contre', holders: contre } : { kind: 'favorable', holders: pour },
    abstainers,
    requirement: (REQUIREMENTS[snapshot.rule] ?? (() => ''))({ T: c.T, N: c.N }),
  };
}

// Candidate results. Elected / not elected come from the confirmed review (the latest one);
// without a review each candidate shows the ballot result only ('adopted' / 'rejected').
function summarizeCouncil(ballots, review) {
  const byCandidate = new Map((review?.entries ?? []).map((e) => [e.candidateId, e]));
  const candidates = ballots.map((b) => {
    const r = byCandidate.get(b.candidateId);
    const status = r ? (r.elected ? 'elected' : 'not-elected') : (b.adopted ? 'adopted' : 'rejected');
    const ballot = summarize(b);
    ballot.outcomeLabel = b.adopted ? 'Majorité requise atteinte pour cette candidature' : 'Majorité requise non atteinte pour cette candidature';
    return { name: b.candidateName, status, reason: r ? r.reason : '', ballot };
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

export function buildMinutes(dossier) {
  const m = dossier.meeting;
  const minutes = dossier.minutes;
  const register = dossier.register;
  const generalKey = register.keys[0];
  const resolutions = dossier.resolutions.items;
  const byId = new Map(resolutions.map((r) => [r.id, r]));
  // Not printed: ballots replaced by a linked new ballot, and first rounds shown inside a no-decision entry.
  const firstRounds = new Set(dossier.ballots.items.filter((s) => s.kind === 'no-decision' && s.firstRoundId).map((s) => s.firstRoundId));
  const snapshots = [...dossier.ballots.items].filter((s) => s.operative !== false && !firstRounds.has(s.id)).sort((a, b) => a.position - b.position);
  const byBallotId = new Map(dossier.ballots.items.map((s) => [s.id, s]));
  const recorded = new Set(snapshots.map((s) => s.resolutionId));
  // A recorded item is printed unless the resolution is back to draft.
  const printed = (r) => recorded.has(r.id) && r.completion !== 'draft';
  const labels = new Map(numberResolutions(dossier.resolutions, printed).map((n) => [n.id, n.label]));

  // Candidate ballots and the council review of one resolution print as a single item.
  const items = [];
  const councilItems = new Map();
  for (const s of snapshots) {
    if (!labels.has(s.resolutionId)) continue;
    if (s.kind === 'council-review' || (s.kind === 'ballot' && s.candidateId)) {
      let item = councilItems.get(s.resolutionId);
      if (!item) {
        item = { label: labels.get(s.resolutionId), title: s.title, kind: 'council', blocks: parseText(s.text), rule: s.rule, time: s.time, ballot: null, ballots: [], review: null };
        councilItems.set(s.resolutionId, item);
        items.push(item);
      }
      if (s.kind === 'ballot') item.ballots.push(s); else item.review = s;
      continue;
    }
    items.push({
      label: labels.get(s.resolutionId), title: s.title, kind: s.kind, blocks: parseText(s.text),
      rule: s.rule, time: s.time, ballot: s.kind === 'ballot' ? summarize(s) : null,
      noDecision: s.kind === 'no-decision'
        ? { reason: s.reason, firstRound: s.firstRoundId ? summarize(byBallotId.get(s.firstRoundId)) : null }
        : null,
    });
  }
  for (const item of items) if (item.kind === 'council') {
    const { ballots, review } = item;
    delete item.ballots; delete item.review;
    item.council = summarizeCouncil(ballots, review);
  }

  const totals = openingTotals(dossier.attendance, register);
  const weight = (b) => b.weights[generalKey] ?? 0;
  const groupDefs = [['present', 'Copropriétaires présents'], ['represented', 'Copropriétaires représentés'], ['absent', 'Copropriétaires absents et non représentés']];
  const holderName = (id) => register.holders.find((h) => h.id === id)?.name ?? id;
  const groups = groupDefs.map(([kind, label]) => {
    const holders = register.holders
      .filter((h) => (dossier.attendance.entries[h.id]?.status ?? 'absent') === kind)
      .map((h) => {
        const e = dossier.attendance.entries[h.id];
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
    if (!recorded.has(r.id) && r.completion !== 'draft') {
      warnings.push(`La résolution « ${r.title} » n'a pas été mise aux voix ni marquée comme traitée : elle ne figurera pas dans le procès-verbal.`);
    } else if (recorded.has(r.id) && r.completion === 'draft') {
      warnings.push(`La résolution « ${r.title} » est un brouillon ayant un résultat enregistré : elle ne figurera pas dans le procès-verbal.`);
    }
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
  };
}
