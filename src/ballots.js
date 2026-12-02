// In-session ballot recording. Pure: no DOM, no storage. Maths come from voting.js.
//
// dossier.ballots = { nextId, items: [snapshot] }; ids are "b<n>" from a counter that never goes back.
// A snapshot is frozen at recording time and never rewritten from later edits:
//   ballot:      { id, kind:'ballot', resolutionId, round, title, text, rule, votingRule, ruleVersion,
//                  key:{name,general}, collegeConfirmed, entries:[{holderId,name,weight,effectiveWeight,
//                  inCollege,participating,choice,reason,overridden}], calculation, outcome, adopted,
//                  position, time:'HH:MM', recordedAt }
//   information: { id, kind:'information', resolutionId, title, text, rule, position, time, recordedAt }
// position is the sequence among recorded items; time is the displayed clock time.
import { calculateBallot, RULES as VOTING_RULES } from './voting.js';

const CHOICES = ['pour', 'contre', 'abstention'];
const RULE_MAP = {
  art24: VOTING_RULES.ART24, art25: VOTING_RULES.ART25, art26: VOTING_RULES.ART26,
  unanimite: VOTING_RULES.UNANIMITY, information: VOTING_RULES.INFORMATION,
};

export function createEmptyBallots() {
  return { nextId: 1, items: [] };
}

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

// ---- Participation providers: (dossier, resolution) -> [{ holderId, participating, reason }]
// Providers are listed by precedence: the first proposal with participating = true wins;
// otherwise the first proposal's reason is shown. Correspondence will be added to the list later.

export function attendanceProvider(dossier) {
  const entries = dossier.attendance.entries;
  const name = (id) => dossier.register.holders.find((h) => h.id === id)?.name ?? id;
  return dossier.register.holders.map((h) => {
    const e = entries[h.id];
    if (!e || e.status === 'absent') return { holderId: h.id, participating: false, reason: 'Absent' };
    if (e.status === 'present') return { holderId: h.id, participating: true, reason: 'Présent' };
    const who = !e.proxy ? 'mandataire non indiqué' : e.proxy.type === 'holder' ? name(e.proxy.holderId) : e.proxy.name;
    return { holderId: h.id, participating: true, reason: `Représenté par ${who}` };
  });
}

export const DEFAULT_PROVIDERS = [attendanceProvider];

export function proposeParticipation(dossier, resolution, providers = DEFAULT_PROVIDERS) {
  const best = new Map();
  for (const provider of providers) {
    for (const p of provider(dossier, resolution)) {
      const cur = best.get(p.holderId);
      if (!cur || (!cur.participating && p.participating)) best.set(p.holderId, p);
    }
  }
  return best;
}

// ---- Draft (dialog state). Every function returns a new draft; the input is never changed.

function keyFor(dossier, resolution) {
  const keys = dossier.register.keys;
  const name = resolution.keyId && keys.includes(resolution.keyId) ? resolution.keyId : keys[0];
  return { name, general: name === keys[0] };
}

export function startDraft(dossier, resolutionId, { providers = DEFAULT_PROVIDERS, candidateId = null } = {}) {
  const resolution = dossier.resolutions.items.find((r) => r.id === resolutionId);
  if (!resolution) return { ok: false, error: 'Résolution introuvable.' };
  if (resolution.rule === 'information') return { ok: false, error: 'Un point d\'information ne donne pas lieu à un vote.' };
  if (!RULE_MAP[resolution.rule]) return { ok: false, error: 'Règle de majorité inconnue.' };
  if (dossier.register.holders.length === 0) return { ok: false, error: 'Aucun registre de vote : importez-le d\'abord.' };
  let candidate = null;
  if (candidateId !== null) {
    candidate = (dossier.council?.candidates ?? []).find((c) => c.id === candidateId);
    if (!candidate) return { ok: false, error: 'Candidat introuvable.' };
    if (dossier.ballots.items.some((b) => b.kind === 'ballot' && b.resolutionId === resolutionId && b.candidateId === candidateId)) {
      return { ok: false, error: `Le candidat « ${candidate.name} » a déjà fait l'objet d'un scrutin.` };
    }
  }
  const key = keyFor(dossier, resolution);
  const proposals = proposeParticipation(dossier, resolution, providers);
  const entries = dossier.register.holders.map((h) => {
    const p = proposals.get(h.id) ?? { participating: false, reason: 'Absent' };
    return {
      holderId: h.id, name: h.name, weight: h.weights[key.name],
      inCollege: h.weights[key.name] > 0,
      participating: p.participating, proposedParticipating: p.participating, reason: p.reason,
      overridden: false, choice: null,
    };
  });
  const generalZero = dossier.register.holders.some((h) => h.weights[dossier.register.keys[0]] === 0);
  return {
    ok: true,
    draft: {
      resolutionId, rule: resolution.rule, key, entries,
      ...(candidate ? { candidateId: candidate.id, candidateName: candidate.name } : {}),
      requiresCollegeConfirmation: !key.general || generalZero,
      collegeConfirmed: false,
    },
  };
}

function mapEntry(draft, holderId, fn) {
  const next = structuredClone(draft);
  const e = next.entries.find((x) => x.holderId === holderId);
  if (e) fn(e, next);
  return next;
}

export function setChoice(draft, holderId, choice) {
  if (choice !== null && !CHOICES.includes(choice)) return draft;
  return mapEntry(draft, holderId, (e) => { if (e.participating) e.choice = choice; });
}

export function setParticipation(draft, holderId, participating) {
  return mapEntry(draft, holderId, (e) => {
    e.participating = Boolean(participating);
    e.overridden = e.participating !== e.proposedParticipating;
    if (!e.participating) e.choice = null;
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

export function calculateDraft(draft) {
  return calculateBallot({
    rule: RULE_MAP[draft.rule], key: draft.key,
    entries: draft.entries.map((e) => ({
      holderId: e.holderId, weight: e.weight, inCollege: e.inCollege,
      participating: e.participating, choice: e.choice,
    })),
  });
}

// ---- Recording

const pad = (n) => String(n).padStart(2, '0');
const clock = (now) => `${pad(now.getHours())}:${pad(now.getMinutes())}`;

export function appendItem(dossier, build) {
  const next = structuredClone(dossier);
  const id = `b${next.ballots.nextId}`;
  const position = next.ballots.items.length + 1;
  next.ballots.nextId += 1;
  const item = build({ id, position });
  next.ballots.items.push(item);
  return { ok: true, dossier: next, ballot: item };
}

export function recordBallot(dossier, draft, { now = new Date() } = {}) {
  const resolution = dossier.resolutions.items.find((r) => r.id === draft.resolutionId);
  if (!resolution) return { ok: false, error: 'Résolution introuvable.' };
  if (draft.requiresCollegeConfirmation && !draft.collegeConfirmed) {
    return { ok: false, error: 'Confirmez d\'abord le collège de vote (clé particulière ou collège à vérifier).' };
  }
  const calc = calculateDraft(draft);
  if (!calc.valid) return { ok: false, error: `Calcul impossible (${calc.errors.map((e) => e.code).join(', ')}).` };
  if (calc.status !== 'complete') return { ok: false, error: 'Des choix ne sont pas saisis : saisissez-les ou indiquez une abstention.' };
  const byId = new Map(calc.holders.map((h) => [h.holderId, h]));
  return appendItem(dossier, ({ id, position }) => ({
    id, kind: 'ballot', resolutionId: resolution.id, round: 1,
    title: resolution.title, text: resolution.text,
    rule: resolution.rule, votingRule: calc.rule, ruleVersion: structuredClone(calc.ruleVersion),
    ...(draft.candidateId ? { candidateId: draft.candidateId, candidateName: draft.candidateName } : {}),
    key: { ...draft.key }, collegeConfirmed: draft.collegeConfirmed,
    entries: draft.entries.map((e) => ({
      holderId: e.holderId, name: e.name, weight: e.weight,
      effectiveWeight: byId.get(e.holderId).effectiveWeight,
      inCollege: e.inCollege, participating: e.participating, choice: e.choice,
      reason: e.reason, overridden: e.overridden,
    })),
    calculation: structuredClone(calc), outcome: calc.outcome, adopted: calc.adopted,
    position, time: clock(now), recordedAt: now.toISOString(),
  }));
}

export function markDiscussed(dossier, resolutionId, { now = new Date() } = {}) {
  const resolution = dossier.resolutions.items.find((r) => r.id === resolutionId);
  if (!resolution) return { ok: false, error: 'Résolution introuvable.' };
  if (resolution.rule !== 'information') return { ok: false, error: 'Seul un point d\'information peut être marqué comme discuté sans vote.' };
  if (dossier.ballots.items.some((b) => b.kind === 'information' && b.resolutionId === resolutionId)) {
    return { ok: false, error: 'Ce point est déjà marqué comme discuté.' };
  }
  return appendItem(dossier, ({ id, position }) => ({
    id, kind: 'information', resolutionId, title: resolution.title, text: resolution.text,
    rule: 'information', position, time: clock(now), recordedAt: now.toISOString(),
  }));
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
    if (typeof b.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) bad('heure invalide.');
    if (typeof b.recordedAt !== 'string' || Number.isNaN(Date.parse(b.recordedAt))) bad('horodatage invalide.');
    if (b.kind === 'information') return;
    if (b.kind === 'council-review') return validateReview(b, bad, holderIds);
    if (b.candidateId !== undefined && (typeof b.candidateId !== 'string' || typeof b.candidateName !== 'string') && b.kind === 'ballot') bad('candidat invalide.');
    if (b.kind === 'no-decision') {
      if (typeof b.reason !== 'string' || !b.reason.trim()) bad('motif absent.');
      if (b.firstRoundId !== null && typeof b.firstRoundId !== 'string') bad('premier tour invalide.');
      return;
    }
    if (!Number.isInteger(b.round) || b.round < 1) bad('tour invalide.');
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
  // Cross-references and correction state (ticket 19).
  const kindById = new Map(input.items.filter(isObj).map((b) => [b.id, b.kind]));
  input.items.forEach((b, i) => {
    if (!isObj(b)) return;
    const bad = (m) => errors.push(`Scrutin ${i + 1} : ${m}`);
    if (b.kind === 'no-decision' && typeof b.firstRoundId === 'string' && kindById.get(b.firstRoundId) !== 'ballot') bad('premier tour introuvable.');
    if (b.kind !== 'ballot') return;
    if (b.linkedTo !== undefined && b.linkedTo !== null && kindById.get(b.linkedTo) !== 'ballot') bad('scrutin lié introuvable.');
    if (b.operative !== undefined && typeof b.operative !== 'boolean') bad('indicateur de résultat retenu invalide.');
    const o = b.override;
    if (o !== undefined && o !== null && (!isObj(o) || typeof o.adopted !== 'boolean' || typeof o.reason !== 'string' || !o.reason.trim() || typeof o.calculatedAdopted !== 'boolean')) bad('résultat forcé invalide.');
    if (b.revisions !== undefined) {
      if (!Array.isArray(b.revisions)) bad('historique des corrections invalide.');
      else if (b.revisions.some((r) => !isObj(r) || typeof r.reason !== 'string' || !r.reason.trim() || !Array.isArray(r.entries) || !isObj(r.calculation) || typeof r.adopted !== 'boolean')) bad('révision invalide.');
    }
  });
  if (input.nextId <= maxN) errors.push('Scrutins : le compteur d\'identifiants est incohérent.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], ballots: structuredClone({ nextId: input.nextId, items: input.items }) };
}
