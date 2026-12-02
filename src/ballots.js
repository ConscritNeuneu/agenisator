// In-session ballot recording. Pure: no DOM, no storage. Maths come from voting.js.
//
// dossier.ballots = { nextId, items: [snapshot] }; ids are "b<n>" from a counter that never goes back.
// A snapshot is frozen at recording time and never rewritten from later edits:
//   ballot:      { id, kind:'ballot', resolutionId, round, title, text, rule, votingRule, ruleVersion,
//                  key:{name,general}, collegeConfirmed, entries:[{holderId,name,weight,effectiveWeight,
//                  inCollege,participating,choice,reason,overridden}], calculation, outcome, adopted,
//                  position, time:'HH:MM', recordedAt, firstRoundId, passerelleAllowed, editionId, amendments }
//     editionId is the notified agenda edition in force when the ballot was recorded (null if none was published);
//     amendments lists, per edition referenced by an applied correspondence form, the secretary's
//     amendment-or-correction decision at that time: [{ editionId, status:'correction'|'amendment'|null, note }].
//     round is 1, or 2 for a passerelle second round (firstRoundId = the round-1 snapshot id, else null).
//     rule is the resolution's rule; votingRule is the rule actually applied (art24 or art26-1 in round 2).
//   information: { id, kind:'information', resolutionId, title, text, rule, position, time, recordedAt }
// position is the sequence among recorded items; time is the displayed clock time.
import { calculateBallot } from './voting.js';
import { votingRuleOf, VOTING_RULES } from './rules.js';
import { passerelleAllowedFor, findPasserelle, firstRoundOf, secondRoundOf } from './passerelle.js';
import { hasEffectiveProxy, entriesAtResolution } from './attendance.js';
import { correspondenceProvider, amendmentKey } from './correspondence-treatment.js';
import { isObj, CHOICES, clock } from './util.js';


// ---- Vote time: "HH:MM", chosen by the secretary (votes are sometimes entered after the fact).
export const isValidTime = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const BAD_TIME = 'Heure du vote invalide : utilisez le format HH:MM.';
// -> { ok, time } with the explicit time, or the clock time of `now` when none is given.
export function resolveTime(explicit, now = new Date()) {
  if (explicit === undefined || explicit === null || explicit === '') return { ok: true, time: clock(now) };
  return isValidTime(explicit) ? { ok: true, time: explicit } : { ok: false, error: BAD_TIME };
}
// Soft, never blocking: a message when the time is outside the meeting's opening and closing times, else ''.
export function timeNudge(time, meeting = {}) {
  if (!isValidTime(time)) return '';
  if (isValidTime(meeting.openingTime) && time < meeting.openingTime) return `Cette heure est antérieure à l'ouverture de la séance (${meeting.openingTime}).`;
  if (isValidTime(meeting.closingTime) && time > meeting.closingTime) return `Cette heure est postérieure à la clôture de la séance (${meeting.closingTime}).`;
  return '';
}
export function setDraftTime(draft, time) {
  return { ...structuredClone(draft), time };
}
// Edits the displayed time of a recorded item afterwards. Counts and results are untouched;
// the change is kept in item.timeEdits [{ from, to, at }] so it stays visible.
export function editRecordedTime(dossier, itemId, time, { now = new Date() } = {}) {
  if (!isValidTime(time)) return { ok: false, error: BAD_TIME };
  const next = structuredClone(dossier);
  const item = next.ballots.items.find((b) => b.id === itemId);
  if (!item) return { ok: false, error: 'Scrutin introuvable.' };
  if (item.time === time) return { ok: true, dossier: next, ballot: item };
  item.timeEdits = [...(item.timeEdits ?? []), { from: item.time, to: time, at: now.toISOString() }];
  item.time = time;
  return { ok: true, dossier: next, ballot: item };
}

export function createEmptyBallots() {
  return { nextId: 1, items: [], skips: [], selections: [] };
}


// ---- Participation providers: (dossier, resolution) -> [{ holderId, participating, reason }]
// Providers get (dossier, resolution, { round }) and are listed by precedence: the first proposal with participating = true wins;
// otherwise the first proposal's reason is shown. Correspondence will be added to the list later.

// Attendance at a vote = opening attendance + events placed before the resolution (see entriesAtResolution).
// A second round also takes the events placed just before the next resolution (entered between the two rounds).
export function attendanceProvider(dossier, resolution, ctx = {}) {
  const entries = resolution
    ? entriesAtResolution(dossier.attendance, dossier.resolutions.items, resolution.id, { extraSlots: ctx.round === 2 ? 1 : 0 })
    : dossier.attendance.entries;
  const name = (id) => dossier.register.holders.find((h) => h.id === id)?.name ?? id;
  return dossier.register.holders.map((h) => {
    const e = entries[h.id];
    if (!e || e.status === 'absent') return { holderId: h.id, participating: false, reason: 'Absent' };
    if (e.status === 'present') return { holderId: h.id, participating: true, reason: 'Présent' };
    if (!hasEffectiveProxy(e)) return { holderId: h.id, participating: false, reason: 'Représenté, mandataire non indiqué' };
    const who = !e.proxy ? 'mandataire non indiqué' : e.proxy.type === 'holder' ? name(e.proxy.holderId) : e.proxy.name;
    return { holderId: h.id, participating: true, reason: `Représenté par ${who}` };
  });
}

// Attendance first: a present holder or effective proxy supersedes any correspondence form.
export const DEFAULT_PROVIDERS = [attendanceProvider, correspondenceProvider];

export function proposeParticipation(dossier, resolution, providers = DEFAULT_PROVIDERS, ctx = { round: 1 }) {
  const best = new Map();
  const correspondence = new Map();
  for (const provider of providers) {
    for (const p of provider(dossier, resolution, ctx)) {
      if (p.correspondence && !correspondence.has(p.holderId)) correspondence.set(p.holderId, p);
      const cur = best.get(p.holderId);
      if (!cur || (!cur.participating && p.participating)) best.set(p.holderId, p);
    }
  }
  // A holder who does not participate shows why the correspondence form was not counted, when there is one.
  for (const [holderId, c] of correspondence) {
    const cur = best.get(holderId);
    if (!cur.participating && cur !== c) best.set(holderId, { ...cur, reason: c.reason });
    if (!best.get(holderId).correspondence) best.set(holderId, { ...best.get(holderId), correspondence: c.correspondence });
  }
  return best;
}

// ---- Draft (dialog state). Every function returns a new draft; the input is never changed.

function keyFor(dossier, resolution) {
  const keys = dossier.register.keys;
  const name = resolution.keyId && keys.includes(resolution.keyId) ? resolution.keyId : keys[0];
  return { name, general: name === keys[0] };
}

export function startDraft(dossier, resolutionId, { providers = DEFAULT_PROVIDERS, round = 1, first = null, candidateId: wantedCandidate = null, revote = false } = {}) {
  let candidateId = wantedCandidate;
  const resolution = dossier.resolutions.items.find((r) => r.id === resolutionId);
  if (!resolution) return { ok: false, error: 'Résolution introuvable.' };
  if (resolution.rule === 'information') return { ok: false, error: 'Un point d\'information ne donne pas lieu à un vote.' };
  if (!votingRuleOf(resolution.rule)) return { ok: false, error: 'Règle de majorité inconnue.' };
  if (dossier.register.holders.length === 0) return { ok: false, error: 'Aucun registre de vote : importez-le d\'abord.' };
  if (round === 2 && first?.candidateId) candidateId = first.candidateId;
  let candidate = null;
  if (candidateId !== null) {
    candidate = (dossier.council?.candidates ?? []).find((c) => c.id === candidateId);
    if (!candidate) return { ok: false, error: 'Candidat introuvable.' };
    if (round === 1 && !revote && dossier.ballots.items.some((b) => b.kind === 'ballot' && b.resolutionId === resolutionId && b.candidateId === candidateId)) {
      return { ok: false, error: `Le candidat « ${candidate.name} » a déjà fait l'objet d'un scrutin.` };
    }
  }
  const key = keyFor(dossier, resolution);
  const proposals = proposeParticipation(dossier, resolution, providers, { round, candidateId });
  const firstIn = new Map((first?.entries ?? []).map((e) => [e.holderId, e.inCollege]));
  const entries = dossier.register.holders.map((h) => {
    const p = proposals.get(h.id) ?? { participating: false, reason: 'Absent' };
    return {
      holderId: h.id, name: h.name, weight: h.weights[key.name],
      inCollege: firstIn.has(h.id) ? firstIn.get(h.id) : h.weights[key.name] > 0,
      participating: p.participating, proposedParticipating: p.participating, reason: p.reason,
      overridden: false, choice: p.participating && p.correspondence?.treatment === 'counted' ? p.correspondence.choice : null,
      // Frozen on the ballot: how the holder's correspondence form (if any) was treated for this round.
      correspondence: p.correspondence ? structuredClone(p.correspondence) : null,
    };
  });
  const generalZero = dossier.register.holders.some((h) => h.weights[dossier.register.keys[0]] === 0);
  return {
    ok: true,
    draft: {
      resolutionId, rule: round === 2 ? first.calculation.passerelle.nextRule : votingRuleOf(resolution.rule), key, entries,
      round, firstRoundId: first ? first.id : null, passerelleAllowed: passerelleAllowedFor(resolution),
      ...(candidate ? { candidateId: candidate.id, candidateName: candidate.name } : {}),
      // Art. 26 weighs a double majority, so the college is worth a second look even on the general key.
      requiresCollegeConfirmation: !key.general || generalZero || resolution.rule === 'art26',
      // The college is the same in both rounds: keep the confirmation given in the first.
      collegeConfirmed: first ? first.collegeConfirmed : false,
    },
  };
}

// Starts the passerelle second round of a resolution whose first round qualified.
export function startSecondRound(dossier, resolutionId, { providers = DEFAULT_PROVIDERS, candidateId = null } = {}) {
  const entry = findPasserelle(dossier, resolutionId, candidateId);
  if (!entry) return { ok: false, error: 'Aucun second vote possible pour cette résolution.' };
  if (entry.state === 'done') return { ok: false, error: 'Le second vote a déjà été enregistré.' };
  if (entry.state === 'skipped') return { ok: false, error: 'Le second vote a été écarté.' };
  if (entry.state === 'blocked') return { ok: false, error: 'Enregistrez d\'abord le premier vote de tous les candidats concurrents.' };
  if (entry.state === 'needs-selection') return { ok: false, error: 'Plusieurs candidats peuvent passer au second vote : sélectionnez-en un.' };
  const first = dossier.ballots.items.find((b) => b.id === entry.firstBallotId);
  return startDraft(dossier, resolutionId, { providers, round: 2, first });
}

// Opens the vote picker for a revote of an earlier operative ballot: same round, same candidate, same
// first round (a round-2 revote stays under art. 24 after art. 25, or art. 26-1 after art. 26). The earlier
// choices are prefilled and can be amended; record with recordLinkedBallot (corrections.js).
export function startRevote(dossier, ballotId, { providers = DEFAULT_PROVIDERS } = {}) {
  const earlier = dossier.ballots.items.find((b) => b.id === ballotId && b.kind === 'ballot');
  if (!earlier) return { ok: false, error: 'Scrutin introuvable.' };
  if (earlier.operative === false) return { ok: false, error: 'Ce scrutin n\'est plus retenu : revotez le scrutin retenu.' };
  const round = earlier.round ?? 1;
  const candidateId = earlier.candidateId ?? null;
  let started;
  if (round === 2) {
    const first = dossier.ballots.items.find((b) => b.id === earlier.firstRoundId);
    if (!first) return { ok: false, error: 'Premier vote introuvable.' };
    started = startDraft(dossier, earlier.resolutionId, { providers, round: 2, first, revote: true });
  } else {
    if (secondRoundOf(dossier.ballots, earlier.id)) return { ok: false, error: 'Un second vote suit déjà ce scrutin : revotez le second vote, ou corrigez ce scrutin.' };
    started = startDraft(dossier, earlier.resolutionId, { providers, round: 1, candidateId, revote: true });
  }
  if (!started.ok) return started;
  const before = new Map(earlier.entries.map((e) => [e.holderId, e]));
  const draft = started.draft;
  for (const e of draft.entries) {
    const old = before.get(e.holderId);
    // Choices locked by a counted correspondence form stay as the form gives them.
    if (old?.participating && e.participating && old.choice && !(e.correspondence?.treatment === 'counted' && !e.overridden)) e.choice = old.choice;
  }
  if (typeof earlier.passerelleAllowed === 'boolean') draft.passerelleAllowed = earlier.passerelleAllowed;
  draft.linkedTo = earlier.id;
  return { ok: true, draft };
}

function mapEntry(draft, holderId, fn) {
  const next = structuredClone(draft);
  const e = next.entries.find((x) => x.holderId === holderId);
  if (e) fn(e, next);
  return next;
}

export function setChoice(draft, holderId, choice) {
  if (choice !== null && !CHOICES.includes(choice)) return draft;
  // A counted correspondence choice stays as received; change it by overriding participation or the treatment.
  return mapEntry(draft, holderId, (e) => { if (e.participating && !(e.correspondence?.treatment === 'counted' && !e.overridden)) e.choice = choice; });
}

export function setParticipation(draft, holderId, participating) {
  return mapEntry(draft, holderId, (e) => {
    e.participating = Boolean(participating);
    e.overridden = e.participating !== e.proposedParticipating;
    if (!e.participating) e.choice = null;
    else if (!e.overridden && e.correspondence?.treatment === 'counted') e.choice = e.correspondence.choice;
  });
}

export function setInCollege(draft, holderId, inCollege) {
  return mapEntry(draft, holderId, (e, d) => { e.inCollege = Boolean(inCollege); d.collegeConfirmed = false; });
}

export function confirmCollege(draft) {
  return { ...structuredClone(draft), collegeConfirmed: true };
}

// Fills "pour" only for eligible participants with no entry yet.
export function toutPour(draft) {
  const next = structuredClone(draft);
  for (const e of next.entries) if (e.participating && e.inCollege && e.choice === null) e.choice = 'pour';
  return next;
}

// Input of voting.js for a draft or a recorded ballot: both carry rule, key, entries and passerelleAllowed.
export function calculationInput({ rule, key, entries, passerelleAllowed }) {
  return {
    rule, key,
    entries: entries.map((e) => ({ holderId: e.holderId, weight: e.weight, inCollege: e.inCollege, participating: e.participating, choice: e.choice })),
    passerelleAllowed: passerelleAllowed !== false,
  };
}
const draftCalculationInput = (draft) => calculationInput(draft);

export function calculateDraft(draft) {
  return calculateBallot(draftCalculationInput(draft));
}

// ---- Recording


export function appendItem(dossier, build) {
  const next = structuredClone(dossier);
  const id = `b${next.ballots.nextId}`;
  const position = next.ballots.items.length + 1;
  next.ballots.nextId += 1;
  const item = build({ id, position });
  next.ballots.items.push(item);
  return { ok: true, dossier: next, ballot: item };
}

// A recorded result finishes the resolution, unless the secretary already put it somewhere else
// than draft or ready. Pure: returns a new dossier. Nothing moves it back.
export function completeResolution(dossier, resolutionId) {
  const r = dossier.resolutions.items.find((x) => x.id === resolutionId);
  if (!r || (r.completion !== 'draft' && r.completion !== 'ready')) return dossier;
  return { ...dossier, resolutions: { ...dossier.resolutions, items: dossier.resolutions.items.map((x) => (x.id === resolutionId ? { ...x, completion: 'done' } : x)) } };
}

// A resolution with any recorded ballot (even a non-operative one) cannot be deleted.
export const hasRecordedBallots = (dossier, resolutionId) => dossier.ballots.items.some((b) => b.resolutionId === resolutionId);

// One-click fix for older dossiers: every draft resolution that has a recorded result becomes done.
export function completeVotedDrafts(dossier) {
  const recorded = new Set(dossier.ballots.items.map((b) => b.resolutionId));
  return dossier.resolutions.items.filter((r) => r.completion === 'draft' && recorded.has(r.id))
    .reduce((d, r) => completeResolution(d, r.id), dossier);
}

// `linked` is set only by recordLinkedBallot, which checks the link to the earlier ballot itself.
// Shared by recordBallot and correctBallot: calculates, then refuses invalid or incomplete results.
// -> { ok, calc, effectiveOf(holderId) } or { ok: false, error }.
export function calculateComplete(input, incompleteMessage) {
  const calc = calculateBallot(input);
  if (!calc.valid) return { ok: false, error: `Calcul impossible (${calc.errors.map((e) => e.code).join(', ')}).` };
  if (calc.status !== 'complete') return { ok: false, error: incompleteMessage };
  const byId = new Map(calc.holders.map((h) => [h.holderId, h]));
  return { ok: true, calc, effectiveOf: (holderId) => byId.get(holderId).effectiveWeight };
}

// The frozen result fields of a snapshot, copied from a calculation.
export function frozenResult(calc) {
  return { calculation: structuredClone(calc), outcome: calc.outcome, adopted: calc.adopted, ruleVersion: structuredClone(calc.ruleVersion) };
}

export function recordBallot(dossier, draft, { now = new Date(), linked = false, time } = {}) {
  const when = resolveTime(time ?? draft.time, now);
  if (!when.ok) return when;
  const resolution = dossier.resolutions.items.find((r) => r.id === draft.resolutionId);
  if (!resolution) return { ok: false, error: 'Résolution introuvable.' };
  if (draft.requiresCollegeConfirmation && !draft.collegeConfirmed) {
    return { ok: false, error: 'Confirmez d\'abord le collège de vote (clé particulière ou collège à vérifier).' };
  }
  const round = draft.round ?? 1;
  if (round === 1 && !linked && firstRoundOf(dossier.ballots, resolution.id, draft.candidateId ?? null)) {
    return { ok: false, error: 'Un scrutin est déjà retenu pour ce tour : utilisez « Revoter » pour en enregistrer un nouveau, lié au précédent.' };
  }
  if (round === 2 && !linked) {
    const entry = findPasserelle(dossier, resolution.id, draft.candidateId ?? null);
    if (!entry || entry.state !== 'ready' || entry.firstBallotId !== draft.firstRoundId) {
      return { ok: false, error: 'Le second vote n\'est plus possible pour cette résolution.' };
    }
  }
  const done = calculateComplete(draftCalculationInput(draft), 'Des choix ne sont pas saisis : saisissez-les ou indiquez une abstention.');
  if (!done.ok) return done;
  const { calc, effectiveOf } = done;
  const editions = dossier.publications.editions;
  const editionId = editions.length ? editions[editions.length - 1].id : null;
  const formEditions = [...new Set(draft.entries.map((e) => e.correspondence?.editionId).filter(Boolean))];
  const amendments = formEditions.map((ed) => {
    const q = dossier.correspondence.amendments?.[amendmentKey(ed, resolution.id)];
    return { editionId: ed, status: q?.status ?? null, note: q?.note ?? '' };
  });
  const appended = appendItem(dossier, ({ id, position }) => ({
    id, kind: 'ballot', resolutionId: resolution.id, round, firstRoundId: round === 2 ? draft.firstRoundId : null,
    editionId, amendments,
    title: resolution.title, text: resolution.text,
    rule: resolution.rule, votingRule: calc.rule,
    // Frozen: a later correction recalculates with the permission that applied at the time.
    passerelleAllowed: draft.passerelleAllowed !== false,
    ...(draft.candidateId ? { candidateId: draft.candidateId, candidateName: draft.candidateName } : {}),
    key: { ...draft.key }, collegeConfirmed: draft.collegeConfirmed,
    entries: draft.entries.map((e) => ({
      holderId: e.holderId, name: e.name, weight: e.weight,
      effectiveWeight: effectiveOf(e.holderId),
      inCollege: e.inCollege, participating: e.participating, choice: e.choice,
      reason: e.reason, overridden: e.overridden, correspondence: e.correspondence ?? null,
    })),
    ...frozenResult(calc),
    position, time: when.time, recordedAt: now.toISOString(),
  }));
  // A linked revote or correction leaves the secretary's completion choice alone.
  return linked ? appended : { ...appended, dossier: completeResolution(appended.dossier, resolution.id) };
}

export function markDiscussed(dossier, resolutionId, { now = new Date(), time } = {}) {
  const when = resolveTime(time, now);
  if (!when.ok) return when;
  const resolution = dossier.resolutions.items.find((r) => r.id === resolutionId);
  if (!resolution) return { ok: false, error: 'Résolution introuvable.' };
  if (resolution.rule !== 'information') return { ok: false, error: 'Seul un point d\'information peut être marqué comme discuté sans vote.' };
  if (dossier.ballots.items.some((b) => b.kind === 'information' && b.resolutionId === resolutionId)) {
    return { ok: false, error: 'Ce point est déjà marqué comme discuté.' };
  }
  const appended = appendItem(dossier, ({ id, position }) => ({
    id, kind: 'information', resolutionId, title: resolution.title, text: resolution.text,
    rule: 'information', position, time: when.time, recordedAt: now.toISOString(),
  }));
  return { ...appended, dossier: completeResolution(appended.dossier, resolutionId) };
}

function validateReview(b, bad) {
  if (b.seats !== null && !(Number.isSafeInteger(b.seats) && b.seats >= 1)) bad('nombre de sièges invalide.');
  if (b.seatsExceeded !== undefined && typeof b.seatsExceeded !== 'boolean') bad('écart de sièges invalide.');
  if (typeof b.noMember !== 'boolean') bad('constat « aucun membre » invalide.');
  if (typeof b.notes !== 'string') bad('notes invalides.');
  if (!Array.isArray(b.entries)) return bad('liste des candidats invalide.');
  const seen = new Set();
  for (const e of b.entries) {
    if (!isObj(e) || typeof e.candidateId !== 'string' || typeof e.candidateName !== 'string' || seen.has(e.candidateId)) { bad('candidat invalide ou en double.'); continue; }
    seen.add(e.candidateId);
    if (typeof e.elected !== 'boolean' || typeof e.eligible !== 'boolean' || typeof e.adopted !== 'boolean' || typeof e.reason !== 'string') bad(`revue invalide pour ${e.candidateId}.`);
  }
}

// ---- Import validation. Returns { ok, errors (French), ballots (clean copy) }.

export function validateBallots(input, register) {
  if (!isObj(input) || !Array.isArray(input.items) || !Number.isInteger(input.nextId)) {
    return { ok: false, errors: ['Scrutins : structure invalide.'] };
  }
  const holderIds = new Set(register.holders.map((h) => h.id));
  const errors = [];
  const ids = new Set();
  let maxN = 0;
  input.items.forEach((b, i) => {
    const bad = (m) => errors.push(`Scrutin ${i + 1} : ${m}`);
    if (!isObj(b)) return bad('objet attendu.');
    const m = typeof b.id === 'string' ? /^b([1-9]\d*)$/.exec(b.id) : null;
    if (!m || ids.has(b.id)) return bad('identifiant invalide ou en double.');
    ids.add(b.id); maxN = Math.max(maxN, Number(m[1]));
    if (!['ballot', 'information', 'council-review', 'no-decision'].includes(b.kind)) return bad('type invalide.');
    if (typeof b.resolutionId !== 'string' || typeof b.title !== 'string' || typeof b.text !== 'string') bad('texte ou résolution invalide.');
    if (!Number.isInteger(b.position) || b.position < 1) bad('position invalide.');
    if (!isValidTime(b.time)) bad('heure invalide.');
    if (typeof b.recordedAt !== 'string' || Number.isNaN(Date.parse(b.recordedAt))) bad('horodatage invalide.');
    if (b.timeEdits !== undefined && (!Array.isArray(b.timeEdits) || b.timeEdits.some((t) => !isObj(t) || !isValidTime(t.from) || !isValidTime(t.to) || typeof t.at !== 'string'))) bad('historique des heures invalide.');
    if (b.kind === 'information') return;
    if (b.kind === 'council-review') return validateReview(b, bad);
    if (b.candidateId !== undefined && (typeof b.candidateId !== 'string' || typeof b.candidateName !== 'string') && b.kind === 'ballot') bad('candidat invalide.');
    if (b.kind === 'no-decision') {
      if (typeof b.reason !== 'string' || !b.reason.trim()) bad('motif absent.');
      if (b.firstRoundId !== null && typeof b.firstRoundId !== 'string') bad('premier tour invalide.');
      return;
    }
    if (b.round !== 1 && b.round !== 2) bad('tour invalide.');
    const firstRoundId = b.firstRoundId ?? null;
    if (b.round === 2) {
      const first = input.items.find((x) => isObj(x) && x.id === firstRoundId);
      if (!first || first.kind !== 'ballot' || first.round !== 1 || first.resolutionId !== b.resolutionId || first.position >= b.position) {
        bad('le second tour doit se rattacher à un premier tour antérieur de la même résolution.');
      }
    } else if (firstRoundId !== null) bad('un premier tour ne se rattache à aucun premier tour.');
    if (!isObj(b.key) || typeof b.key.name !== 'string' || typeof b.key.general !== 'boolean') bad('clé invalide.');
    if (!isObj(b.ruleVersion) || typeof b.ruleVersion.baseline !== 'string') bad('version de règle absente.');
    if (!isObj(b.calculation) || b.calculation.valid !== true) bad('calcul absent ou invalide.');
    if (typeof b.outcome !== 'string' || typeof b.adopted !== 'boolean') bad('résultat invalide.');
    if (!Array.isArray(b.entries)) return bad('liste des votants invalide.');
    const seen = new Set();
    for (const e of b.entries) {
      if (!isObj(e) || !holderIds.has(e.holderId) || seen.has(e.holderId)) { bad('copropriétaire inconnu ou en double.'); continue; }
      seen.add(e.holderId);
      if (e.choice !== null && !CHOICES.includes(e.choice)) bad(`choix invalide pour ${e.holderId}.`);
      if (!Number.isSafeInteger(e.weight) || e.weight < 0) bad(`poids invalide pour ${e.holderId}.`);
    }
  });
  const records = (name, label) => {
    const list = input[name] ?? [];
    if (!Array.isArray(list)) { errors.push(`Scrutins : ${label} invalides.`); return []; }
    return list.flatMap((x, i) => {
      if (!isObj(x) || typeof x.resolutionId !== 'string' || (x.candidateId !== undefined && typeof x.candidateId !== 'string') || typeof x.reason !== 'string' || !x.reason.trim()
        || typeof x.recordedAt !== 'string' || Number.isNaN(Date.parse(x.recordedAt))) {
        errors.push(`Scrutins : ${label} ${i + 1} invalide (motif obligatoire).`);
        return [];
      }
      return [{ resolutionId: x.resolutionId, ...(x.candidateId ? { candidateId: x.candidateId } : {}), reason: x.reason, recordedAt: x.recordedAt }];
    });
  };
  const skips = records('skips', 'second votes écartés');
  const selections = records('selections', 'sélections de candidats');
  // Cross-references and correction state (ticket 19).
  const kindById = new Map(input.items.filter(isObj).map((b) => [b.id, b.kind]));
  input.items.forEach((b, i) => {
    if (!isObj(b)) return;
    const bad = (m) => errors.push(`Scrutin ${i + 1} : ${m}`);
    if (b.kind === 'no-decision' && typeof b.firstRoundId === 'string' && kindById.get(b.firstRoundId) !== 'ballot') bad('premier tour introuvable.');
    if (b.kind !== 'ballot') return;
    if (b.linkedTo !== undefined && b.linkedTo !== null && kindById.get(b.linkedTo) !== 'ballot') bad('scrutin lié introuvable.');
    if (b.operative !== undefined && typeof b.operative !== 'boolean') bad('indicateur de résultat retenu invalide.');
    if (b.passerelleAllowed !== undefined && typeof b.passerelleAllowed !== 'boolean') bad('autorisation de passerelle invalide.');
    if (b.editionId !== undefined && b.editionId !== null && typeof b.editionId !== 'string') bad('édition notifiée invalide.');
    if (b.amendments !== undefined && (!Array.isArray(b.amendments) || b.amendments.some((a) => !isObj(a) || typeof a.editionId !== 'string'
      || !(a.status === null || a.status === 'correction' || a.status === 'amendment') || typeof a.note !== 'string'))) bad('contexte d\'amendement invalide.');
    const o = b.override;
    if (o !== undefined && o !== null && (!isObj(o) || typeof o.adopted !== 'boolean' || typeof o.reason !== 'string' || !o.reason.trim() || typeof o.calculatedAdopted !== 'boolean')) bad('résultat forcé invalide.');
    if (b.revisions !== undefined) {
      if (!Array.isArray(b.revisions)) bad('historique des corrections invalide.');
      else if (b.revisions.some((r) => !isObj(r) || typeof r.reason !== 'string' || !r.reason.trim() || !Array.isArray(r.entries) || !isObj(r.calculation) || typeof r.adopted !== 'boolean')) bad('révision invalide.');
    }
  });
  if (input.nextId <= maxN) errors.push('Scrutins : le compteur d\'identifiants est incohérent.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], ballots: structuredClone({ nextId: input.nextId, items: input.items, skips, selections }) };
}

// ---- In-progress ballot (the vote dialog): dossier.ballotDraft = { draft, linking: { ballotId } | null } or null.
// Stored so a reload or a crash does not lose the choices entered. Structural errors are refused;
// a draft that no longer matches the resolutions or the register is silently dropped (it is transient).
export function validateBallotDraft(input, { resolutions, register }) {
  if (input === undefined || input === null) return { ok: true, errors: [], ballotDraft: null };
  const fail = (m) => ({ ok: false, errors: [`Scrutin en cours : ${m}`], ballotDraft: null });
  if (!isObj(input) || !isObj(input.draft)) return fail('structure invalide.');
  const d = input.draft;
  const linking = input.linking ?? null;
  if (linking !== null && (!isObj(linking) || typeof linking.ballotId !== 'string')) return fail('lien invalide.');
  if (typeof d.resolutionId !== 'string' || !Object.values(VOTING_RULES).includes(d.rule)) return fail('résolution ou règle invalide.');
  if (!isObj(d.key) || typeof d.key.name !== 'string' || typeof d.key.general !== 'boolean') return fail('clé invalide.');
  if (d.round !== 1 && d.round !== 2) return fail('tour invalide.');
  if (d.firstRoundId !== null && typeof d.firstRoundId !== 'string') return fail('premier tour invalide.');
  for (const f of ['passerelleAllowed', 'requiresCollegeConfirmation', 'collegeConfirmed']) if (typeof d[f] !== 'boolean') return fail(`« ${f} » invalide.`);
  if (d.candidateId !== undefined && (typeof d.candidateId !== 'string' || typeof d.candidateName !== 'string')) return fail('candidat invalide.');
  if (d.time !== undefined && !isValidTime(d.time)) return fail('heure invalide.');
  if (d.linkedTo !== undefined && typeof d.linkedTo !== 'string') return fail('lien invalide.');
  if (!Array.isArray(d.entries)) return fail('liste des votants invalide.');
  for (const e of d.entries) {
    if (!isObj(e) || typeof e.holderId !== 'string' || typeof e.name !== 'string' || !Number.isSafeInteger(e.weight) || e.weight < 0
      || typeof e.inCollege !== 'boolean' || typeof e.participating !== 'boolean' || typeof e.proposedParticipating !== 'boolean'
      || typeof e.reason !== 'string' || typeof e.overridden !== 'boolean' || (e.choice !== null && !CHOICES.includes(e.choice))
      || !(e.correspondence === null || e.correspondence === undefined || isObj(e.correspondence))) return fail('votant invalide.');
  }
  const stale = !resolutions.items.some((r) => r.id === d.resolutionId)
    || d.entries.length !== register.holders.length || d.entries.some((e, i) => e.holderId !== register.holders[i].id);
  if (stale) return { ok: true, errors: [], ballotDraft: null };
  return { ok: true, errors: [], ballotDraft: structuredClone({ draft: d, linking }) };
}
