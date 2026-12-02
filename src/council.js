// Council (conseil syndical) candidates. Pure: no DOM, no storage.
//
// dossier.council = { nextId, seats: int|null, candidates: [{ id:'c<n>', name, holderId: 'hN'|null }] }
// The roster is meeting data (annual reset: createEmptyCouncil()). Register replacement keeps the names
// and clears the holder links (clearHolderLinks).
// Each candidate gets an ordinary ballot snapshot (see ballots.js) carrying candidateId/candidateName.
// The explicit seat and eligibility review is a ballots.items snapshot of kind 'council-review':
//   { id, kind:'council-review', resolutionId, title, text, rule, seats, noMember, notes,
//     entries:[{candidateId, candidateName, adopted, eligible, elected, reason}], position, time, recordedAt }
// The latest review of a resolution is the one that counts; earlier ones stay as history.
import { appendItem } from './ballots.js';

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const norm = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const pad = (n) => String(n).padStart(2, '0');

export function createEmptyCouncil() {
  return { nextId: 1, seats: null, candidates: [] };
}

export function clearHolderLinks(council) {
  const next = structuredClone(council);
  for (const c of next.candidates) c.holderId = null;
  return next;
}

function checkFields(council, register, fields, exceptId) {
  const name = typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
  if (!name) return { error: 'Indiquez le nom du candidat.' };
  if (council.candidates.some((c) => c.id !== exceptId && norm(c.name) === norm(name))) return { error: `Le candidat « ${name} » est déjà dans la liste.` };
  const holderId = fields.holderId ?? null;
  if (holderId !== null && !register.holders.some((h) => h.id === holderId)) return { error: 'Copropriétaire inconnu dans le registre.' };
  return { name, holderId };
}

export function addCandidate(council, register, fields) {
  const f = checkFields(council, register, fields, null);
  if (f.error) return { ok: false, error: f.error };
  const candidate = { id: `c${council.nextId}`, name: f.name, holderId: f.holderId };
  return { ok: true, candidate, council: { ...structuredClone(council), nextId: council.nextId + 1, candidates: [...structuredClone(council.candidates), candidate] } };
}

export function updateCandidate(council, register, id, fields) {
  const cur = council.candidates.find((c) => c.id === id);
  if (!cur) return { ok: false, error: 'Candidat introuvable.' };
  const f = checkFields(council, register, { name: cur.name, holderId: cur.holderId, ...fields }, id);
  if (f.error) return { ok: false, error: f.error };
  const next = structuredClone(council);
  Object.assign(next.candidates.find((c) => c.id === id), { name: f.name, holderId: f.holderId });
  return { ok: true, council: next };
}

export function deleteCandidate(council, ballots, id) {
  if (ballots.items.some((b) => b.candidateId === id)) return { ok: false, error: 'Ce candidat a déjà fait l\'objet d\'un scrutin : il ne peut plus être supprimé.' };
  return { ok: true, council: { ...structuredClone(council), candidates: council.candidates.filter((c) => c.id !== id) } };
}

export function setSeats(council, seats) {
  if (seats !== null && !(Number.isSafeInteger(seats) && seats >= 1)) return { ok: false, error: 'Le nombre de sièges doit être un entier positif.' };
  return { ok: true, council: { ...structuredClone(council), seats } };
}

export function validateCouncil(input, register) {
  if (!isObj(input) || !Array.isArray(input.candidates) || !Number.isInteger(input.nextId)) return { ok: false, errors: ['Conseil syndical : structure invalide.'] };
  const errors = [];
  if (input.seats !== null && !(Number.isSafeInteger(input.seats) && input.seats >= 1)) errors.push('Conseil syndical : nombre de sièges invalide.');
  const holderIds = new Set(register.holders.map((h) => h.id));
  const ids = new Set();
  let maxN = 0;
  input.candidates.forEach((c, i) => {
    const bad = (m) => errors.push(`Candidat ${i + 1} : ${m}`);
    if (!isObj(c)) return bad('objet attendu.');
    const m = typeof c.id === 'string' ? /^c([1-9]\d*)$/.exec(c.id) : null;
    if (!m || ids.has(c.id)) return bad('identifiant invalide ou en double.');
    ids.add(c.id); maxN = Math.max(maxN, Number(m[1]));
    if (typeof c.name !== 'string' || !c.name.trim()) bad('nom invalide.');
    if (c.holderId !== null && !holderIds.has(c.holderId)) bad('copropriétaire inconnu.');
  });
  if (input.nextId <= maxN) errors.push('Conseil syndical : le compteur d\'identifiants est incohérent.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], council: structuredClone({ nextId: input.nextId, seats: input.seats, candidates: input.candidates.map((c) => ({ id: c.id, name: c.name.trim(), holderId: c.holderId })) }) };
}

// Roster rows with the recorded ballot status: 'pending' (no ballot), 'adopted' or 'rejected'.
export function candidateRows(dossier, resolutionId) {
  return dossier.council.candidates.map((c) => {
    // The last operative round of the candidate decides (a passerelle second round replaces the first result).
    const ballot = dossier.ballots.items.filter((b) => b.kind === 'ballot' && b.operative !== false && b.resolutionId === resolutionId && b.candidateId === c.id)
      .sort((a, b) => (b.round ?? 1) - (a.round ?? 1) || b.position - a.position)[0] ?? null;
    return { ...c, ballotId: ballot ? ballot.id : null, status: !ballot ? 'pending' : ballot.adopted ? 'adopted' : 'rejected' };
  });
}

export function latestReview(ballots, resolutionId) {
  return [...ballots.items].filter((b) => b.kind === 'council-review' && b.resolutionId === resolutionId).sort((a, b) => b.position - a.position)[0] ?? null;
}

// Explicit operator confirmation of seats and eligibility, then who is elected.
// input: { seats, electedIds, ineligibleIds, confirmed, noMember?, notes?, acknowledgeSeats? }
export function recordCouncilReview(dossier, resolutionId, input, { now = new Date() } = {}) {
  const resolution = dossier.resolutions.items.find((r) => r.id === resolutionId);
  if (!resolution) return { ok: false, error: 'Résolution introuvable.' };
  if (!input.confirmed) return { ok: false, error: 'Confirmez explicitement la vérification des sièges et de l\'éligibilité.' };
  if (!(Number.isSafeInteger(input.seats) && input.seats >= 1)) return { ok: false, error: 'Indiquez le nombre de sièges (entier positif).' };
  const rows = candidateRows(dossier, resolutionId).filter((r) => r.status !== 'pending');
  if (rows.length === 0) return { ok: false, error: 'Aucun candidat n\'a fait l\'objet d\'un scrutin.' };
  const elected = new Set(input.electedIds ?? []);
  const ineligible = new Set(input.ineligibleIds ?? []);
  const known = new Set(rows.map((r) => r.id));
  if ([...elected, ...ineligible].some((id) => !known.has(id))) return { ok: false, error: 'Candidat inconnu ou sans scrutin.' };
  for (const r of rows) {
    if (elected.has(r.id) && r.status !== 'adopted') return { ok: false, error: `« ${r.name} » n'a pas obtenu la majorité : il ne peut pas être déclaré élu.` };
    if (elected.has(r.id) && ineligible.has(r.id)) return { ok: false, error: `« ${r.name} » est indiqué non éligible : il ne peut pas être déclaré élu.` };
  }
  // More elected than seats is a warning the secretary acknowledges, not a block.
  const overSeats = elected.size > input.seats;
  if (overSeats && !input.acknowledgeSeats) {
    return { ok: false, needsAcknowledgment: true, error: `Attention : ${elected.size} candidats élus pour ${input.seats} siège(s). Corrigez le choix ou le nombre de sièges, ou cochez la prise en compte de cet écart.` };
  }
  const noMember = Boolean(input.noMember);
  if (elected.size === 0 && !noMember) return { ok: false, error: 'Aucun candidat n\'est élu : constatez explicitement qu\'aucun membre du conseil syndical n\'a pu être désigné.' };
  if (elected.size > 0 && noMember) return { ok: false, error: 'Des candidats sont élus : le constat « aucun membre désigné » est contradictoire.' };
  const reasonFor = (r) => {
    if (elected.has(r.id)) return '';
    if (r.status === 'rejected') return 'Majorité non atteinte';
    if (ineligible.has(r.id)) return 'Non éligible';
    return 'Majorité atteinte, mais sièges déjà pourvus ou candidat non retenu (sièges)';
  };
  return appendItem(dossier, ({ id, position }) => ({
    id, kind: 'council-review', resolutionId, title: resolution.title, text: resolution.text, rule: resolution.rule,
    seats: input.seats, seatsExceeded: overSeats, noMember, notes: String(input.notes ?? ''),
    entries: rows.map((r) => ({
      candidateId: r.id, candidateName: dossier.ballots.items.find((b) => b.id === r.ballotId).candidateName,
      adopted: r.status === 'adopted', eligible: !ineligible.has(r.id), elected: elected.has(r.id), reason: reasonFor(r),
    })),
    position, time: `${pad(now.getHours())}:${pad(now.getMinutes())}`, recordedAt: now.toISOString(),
  }));
}
