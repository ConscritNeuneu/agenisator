// In-session ballot recording. Pure: no DOM, no storage. Maths come from voting.js.
//
// dossier.ballots = { nextId, items: [snapshot] }; ids are "b<n>" from a counter that never goes back.
// A snapshot is frozen at recording time and never rewritten from later edits:
//   ballot:      { id, kind:'ballot', resolutionId, round, title, text, rule, votingRule, ruleVersion,
//                  key:{name,general}, collegeConfirmed, entries:[{holderId,name,weight,effectiveWeight,
//                  inCollege,participating,choice,reason,overridden}], calculation, outcome, adopted,
//                  position, time:'HH:MM', recordedAt, linkedTo }
//     round is 1, or 2 for a passerelle second round (linkedTo = the round-1 snapshot id, else null).
//     rule is the resolution's rule; votingRule is the rule actually applied (art24 or art26-1 in round 2).
//   information: { id, kind:'information', resolutionId, title, text, rule, position, time, recordedAt }
// position is the sequence among recorded items; time is the displayed clock time.
import { calculateBallot, RULES as VOTING_RULES } from './voting.js';
import { passerelleAllowedFor, passerelleStatus } from './passerelle.js';

const CHOICES = ['pour', 'contre', 'abstention'];
const RULE_MAP = {
  art24: VOTING_RULES.ART24, art25: VOTING_RULES.ART25, art26: VOTING_RULES.ART26,
  unanimite: VOTING_RULES.UNANIMITY, information: VOTING_RULES.INFORMATION,
  'art26-1': VOTING_RULES.ART26_1,
};

export function createEmptyBallots() {
  return { nextId: 1, items: [], skips: [], selections: [] };
}

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

// ---- Participation providers: (dossier, resolution) -> [{ holderId, participating, reason }]
// Providers get (dossier, resolution, { round }) and are listed by precedence: the first proposal with participating = true wins;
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

export function proposeParticipation(dossier, resolution, providers = DEFAULT_PROVIDERS, ctx = { round: 1 }) {
  const best = new Map();
  for (const provider of providers) {
    for (const p of provider(dossier, resolution, ctx)) {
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

export function startDraft(dossier, resolutionId, { providers = DEFAULT_PROVIDERS, round = 1, first = null } = {}) {
  const resolution = dossier.resolutions.items.find((r) => r.id === resolutionId);
  if (!resolution) return { ok: false, error: 'Résolution introuvable.' };
  if (resolution.rule === 'information') return { ok: false, error: 'Un point d\'information ne donne pas lieu à un vote.' };
  if (!RULE_MAP[resolution.rule]) return { ok: false, error: 'Règle de majorité inconnue.' };
  if (dossier.register.holders.length === 0) return { ok: false, error: 'Aucun registre de vote : importez-le d\'abord.' };
  const key = keyFor(dossier, resolution);
  const proposals = proposeParticipation(dossier, resolution, providers, { round });
  const firstIn = new Map((first?.entries ?? []).map((e) => [e.holderId, e.inCollege]));
  const entries = dossier.register.holders.map((h) => {
    const p = proposals.get(h.id) ?? { participating: false, reason: 'Absent' };
    return {
      holderId: h.id, name: h.name, weight: h.weights[key.name],
      inCollege: firstIn.has(h.id) ? firstIn.get(h.id) : h.weights[key.name] > 0,
      participating: p.participating, proposedParticipating: p.participating, reason: p.reason,
      overridden: false, choice: null,
    };
  });
  const generalZero = dossier.register.holders.some((h) => h.weights[dossier.register.keys[0]] === 0);
  return {
    ok: true,
    draft: {
      resolutionId, rule: round === 2 ? first.calculation.passerelle.nextRule : resolution.rule, key, entries,
      round, linkedTo: first ? first.id : null, passerelleAllowed: passerelleAllowedFor(resolution),
      requiresCollegeConfirmation: !key.general || generalZero,
      // The college is the same in both rounds: keep the confirmation given in the first.
      collegeConfirmed: first ? first.collegeConfirmed : false,
    },
  };
}

// Starts the passerelle second round of a resolution whose first round qualified.
export function startSecondRound(dossier, resolutionId, { providers = DEFAULT_PROVIDERS } = {}) {
  const entry = passerelleStatus(dossier).find((e) => e.resolutionId === resolutionId);
  if (!entry) return { ok: false, error: 'Aucun second vote possible pour cette résolution.' };
  if (entry.state === 'done') return { ok: false, error: 'Le second vote a déjà été enregistré.' };
  if (entry.state === 'skipped') return { ok: false, error: 'Le second vote a été écarté.' };
  if (entry.state === 'blocked') return { ok: false, error: 'Enregistrez d\'abord le premier vote de tous les candidats concurrents.' };
  if (entry.state === 'needs-selection') return { ok: false, error: 'Plusieurs candidats peuvent passer au second vote : sélectionnez-en un.' };
  const first = dossier.ballots.items.find((b) => b.id === entry.firstBallotId);
  return startDraft(dossier, resolutionId, { providers, round: 2, first });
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
    passerelleAllowed: draft.passerelleAllowed !== false,
  });
}

// ---- Recording

const pad = (n) => String(n).padStart(2, '0');
const clock = (now) => `${pad(now.getHours())}:${pad(now.getMinutes())}`;

function appendItem(dossier, build) {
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
  const round = draft.round ?? 1;
  if (round === 2) {
    const entry = passerelleStatus(dossier).find((e) => e.resolutionId === resolution.id);
    if (!entry || entry.state !== 'ready' || entry.firstBallotId !== draft.linkedTo) {
      return { ok: false, error: 'Le second vote n\'est plus possible pour cette résolution.' };
    }
  }
  const calc = calculateDraft(draft);
  if (!calc.valid) return { ok: false, error: `Calcul impossible (${calc.errors.map((e) => e.code).join(', ')}).` };
  if (calc.status !== 'complete') return { ok: false, error: 'Des choix ne sont pas saisis : saisissez-les ou indiquez une abstention.' };
  const byId = new Map(calc.holders.map((h) => [h.holderId, h]));
  return appendItem(dossier, ({ id, position }) => ({
    id, kind: 'ballot', resolutionId: resolution.id, round, linkedTo: round === 2 ? draft.linkedTo : null,
    title: resolution.title, text: resolution.text,
    rule: resolution.rule, votingRule: calc.rule, ruleVersion: structuredClone(calc.ruleVersion),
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

// ---- Import validation. Returns { ok, errors (French), ballots (clean copy) }.

export function validateBallots(input, register) {
  if (!isObj(input) || !Array.isArray(input.items) || !Number.isInteger(input.nextId)) {
    return { ok: false, errors: ['Scrutins : structure invalide.'] };
  }
  const holderIds = new Set(register.holders.map((h) => h.id));
  const errors = [];
  const ids = new Set();
  const second = new Set();
  let maxN = 0;
  input.items.forEach((b, i) => {
    const bad = (m) => errors.push(`Scrutin ${i + 1} : ${m}`);
    if (!isObj(b)) return bad('objet attendu.');
    const m = typeof b.id === 'string' ? /^b([1-9]\d*)$/.exec(b.id) : null;
    if (!m || ids.has(b.id)) return bad('identifiant invalide ou en double.');
    ids.add(b.id); maxN = Math.max(maxN, Number(m[1]));
    if (b.kind !== 'ballot' && b.kind !== 'information') return bad('type invalide.');
    if (typeof b.resolutionId !== 'string' || typeof b.title !== 'string' || typeof b.text !== 'string') bad('texte ou résolution invalide.');
    if (!Number.isInteger(b.position) || b.position < 1) bad('position invalide.');
    if (typeof b.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) bad('heure invalide.');
    if (typeof b.recordedAt !== 'string' || Number.isNaN(Date.parse(b.recordedAt))) bad('horodatage invalide.');
    if (b.kind === 'information') return;
    if (b.round !== 1 && b.round !== 2) bad('tour invalide.');
    const linkedTo = b.linkedTo ?? null;
    if (b.round === 2) {
      const first = input.items.find((x) => x.id === linkedTo);
      if (!first || first.kind !== 'ballot' || first.round !== 1 || first.resolutionId !== b.resolutionId || first.position >= b.position) {
        bad('le second tour doit se rattacher à un premier tour antérieur de la même résolution.');
      }
      if (second.has(linkedTo)) bad('un premier tour ne peut avoir qu\'un second tour.');
      second.add(linkedTo);
    } else if (linkedTo !== null) bad('un premier tour ne se rattache à aucun autre.');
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
      if (!isObj(x) || typeof x.resolutionId !== 'string' || typeof x.reason !== 'string' || !x.reason.trim()
        || typeof x.recordedAt !== 'string' || Number.isNaN(Date.parse(x.recordedAt))) {
        errors.push(`Scrutins : ${label} ${i + 1} invalide (motif obligatoire).`);
        return [];
      }
      return [{ resolutionId: x.resolutionId, reason: x.reason, recordedAt: x.recordedAt }];
    });
  };
  const skips = records('skips', 'second votes écartés');
  const selections = records('selections', 'sélections de candidats');
  if (input.nextId <= maxN) errors.push('Scrutins : le compteur d\'identifiants est incohérent.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], ballots: structuredClone({ nextId: input.nextId, items: input.items, skips, selections }) };
}
