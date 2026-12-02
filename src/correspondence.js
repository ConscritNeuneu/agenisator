// Received correspondence forms, recorded as input only. Pure: no DOM, no storage.
// dossier.correspondence = { nextId, forms: [{ id:'f<n>', holderId, receivedOn, channel,
//   sentOn, presumeSendDate, editionId, resolutionId, round, choice, note }] }
// A form is bound to the notified edition it answers (publications.editions[].id) and to
// that edition's item id (= the working resolution id at publication time). It never
// follows later republication, and it does not depend on the working resolution still
// existing. The original choice is kept as entered; how a form is counted per ballot
// (applicable, assimilé à défaillant, set aside...) is a separate treatment (ticket 17).
import { validateDecisions } from './correspondence-treatment.js';
export const CHOICES = ['pour', 'contre', 'abstention', 'blank', 'ambiguous'];
export const CHANNELS = ['email', 'post', 'hand', 'other'];
export const ROUNDS = [1, 2];
// Décret art. 9 bis: the syndic must receive the form three jours francs before the meeting.
export const JOURS_FRANCS_REQUIRED = 3;

export function createEmptyCorrespondence() {
  return { nextId: 1, forms: [], amendments: {}, treatments: {}, candidateConfirmations: {} };
}

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

function dayNumber(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return Math.round(dt.getTime() / 86400000);
}

function dayString(n) {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}

// The date counted as receipt: an email is presumed received on the day it was sent
// (when the secretary keeps that presumption); otherwise the recorded receipt date.
export function effectiveReceiptDate(form) {
  if (form.channel === 'email' && form.presumeSendDate && form.sentOn) return form.sentOn;
  return form.receivedOn;
}

// Returns { status:'on-time'|'late'|'unknown', effectiveReceiptDate, deadline, daysFrancs }.
// daysFrancs = full days strictly between receipt day and meeting day (neither counted).
export function formLateness(form, meetingDate) {
  const receipt = effectiveReceiptDate(form);
  const r = dayNumber(receipt);
  const m = dayNumber(meetingDate);
  if (r === null || m === null) return { status: 'unknown', effectiveReceiptDate: receipt, deadline: null, daysFrancs: null };
  const daysFrancs = Math.max(m - r - 1, 0);
  return {
    status: daysFrancs >= JOURS_FRANCS_REQUIRED ? 'on-time' : 'late',
    effectiveReceiptDate: receipt,
    deadline: dayString(m - JOURS_FRANCS_REQUIRED - 1),
    daysFrancs,
  };
}

// Filter by any of holderId, editionId, resolutionId, round.
export function formsFor(correspondence, query) {
  return correspondence.forms.filter((f) => Object.entries(query).every(([k, v]) => v === undefined || f[k] === v));
}

// Returns an error string or a clean form (without id).
function cleanForm(fields, { register, publications }) {
  if (!isObj(fields)) return 'Formulaire invalide.';
  if (!register.holders.some((h) => h.id === fields.holderId)) return 'Copropriétaire inconnu.';
  const edition = publications.editions.find((e) => e.id === fields.editionId);
  if (!edition) return "Édition de l'ordre du jour inconnue : publiez d'abord l'ordre du jour.";
  if (!edition.items.some((i) => i.id === fields.resolutionId)) return "Cette résolution ne figure pas dans l'édition choisie.";
  if (!ROUNDS.includes(fields.round)) return 'Tour de vote invalide.';
  if (!CHOICES.includes(fields.choice)) return 'Choix invalide.';
  if (!CHANNELS.includes(fields.channel)) return 'Canal de réception invalide.';
  if (dayNumber(fields.receivedOn) === null) return 'Date de réception invalide.';
  const sentOn = fields.sentOn ?? '';
  if (sentOn !== '' && dayNumber(sentOn) === null) return "Date d'envoi invalide.";
  const note = fields.note ?? '';
  if (typeof note !== 'string') return 'Note invalide.';
  const email = fields.channel === 'email';
  return {
    holderId: fields.holderId, receivedOn: fields.receivedOn, channel: fields.channel,
    sentOn: email ? sentOn : '', presumeSendDate: email && sentOn !== '' ? Boolean(fields.presumeSendDate) : false,
    editionId: fields.editionId, resolutionId: fields.resolutionId, round: fields.round,
    choice: fields.choice, note,
  };
}

// ctx: { register, publications } (a dossier works). All operations return a new
// correspondence and never touch their input.
export function addForm(correspondence, ctx, fields) {
  const form = cleanForm(fields, ctx);
  if (typeof form === 'string') return { ok: false, error: form, correspondence };
  const withId = { id: `f${correspondence.nextId}`, ...form };
  return {
    ok: true, form: withId,
    correspondence: { ...correspondence, nextId: correspondence.nextId + 1, forms: [...correspondence.forms, withId] },
  };
}

export function updateForm(correspondence, ctx, id, patch) {
  const old = correspondence.forms.find((f) => f.id === id);
  if (!old) return { ok: false, error: 'Formulaire introuvable.', correspondence };
  const form = cleanForm({ ...old, ...patch }, ctx);
  if (typeof form === 'string') return { ok: false, error: form, correspondence };
  const withId = { id, ...form };
  return {
    ok: true, form: withId,
    correspondence: { ...correspondence, forms: correspondence.forms.map((f) => (f.id === id ? withId : f)) },
  };
}

export function deleteForm(correspondence, id) {
  // Decisions that pointed at the deleted form go with it.
  const treatments = Object.fromEntries(Object.entries(correspondence.treatments ?? {}).filter(([, t]) => t.formId !== id));
  const candidateConfirmations = Object.fromEntries(Object.entries(correspondence.candidateConfirmations ?? {}).filter(([, t]) => t.formId !== id));
  return { ...correspondence, forms: correspondence.forms.filter((f) => f.id !== id), treatments, candidateConfirmations };
}

// Returns { ok, errors (French), correspondence }.
export function validateCorrespondence(input, ctx) {
  const bad = (msg) => ({ ok: false, errors: [`Correspondance : ${msg}`] });
  if (!isObj(input) || !Array.isArray(input.forms) || !Number.isInteger(input.nextId) || input.nextId < 1) {
    return bad('structure invalide.');
  }
  const forms = [];
  const ids = new Set();
  let maxId = 0;
  for (const f of input.forms) {
    const m = isObj(f) && typeof f.id === 'string' ? /^f([1-9]\d*)$/.exec(f.id) : null;
    if (!m || ids.has(f.id)) return bad('formulaire invalide ou en double.');
    ids.add(f.id);
    maxId = Math.max(maxId, Number(m[1]));
    const clean = cleanForm(f, ctx);
    if (typeof clean === 'string') return bad(`formulaire ${f.id} : ${clean}`);
    forms.push({ id: f.id, ...clean });
  }
  if (input.nextId <= maxId) return bad('compteur de formulaires incohérent.');
  const dec = validateDecisions(input, forms);
  if (!dec.ok) return { ok: false, errors: dec.errors };
  return { ok: true, errors: [], correspondence: { nextId: input.nextId, forms, amendments: dec.amendments, treatments: dec.treatments, candidateConfirmations: dec.candidateConfirmations } };
}
