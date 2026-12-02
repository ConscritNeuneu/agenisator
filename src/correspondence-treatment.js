// Per-ballot treatment of received correspondence forms (art. 17-1 A, décret art. 9 bis, 14-1, 17).
// Pure: no DOM, no storage. Forms are never edited; this module reads them and proposes, per holder,
// resolution and round, whether the choice is counted, assimilated to a défaillant, set aside or not counted.
//
// Working input kept in dossier.correspondence (the secretary's decisions, not the treatment itself):
//   amendments: { 'editionId|resolutionId': { status:'correction'|'amendment', note } }
//   treatments: { 'holderId|resolutionId|round': { formId|null, treatment|null, choice|null, reason } }
// The treatment actually applied is frozen on each recorded ballot entry (entry.correspondence).
import { formsFor, formLateness } from './correspondence.js';
import { hasEffectiveProxy } from './attendance.js';

export const AMENDMENT_STATUSES = ['correction', 'amendment'];
// Treatments the secretary may impose. 'set-aside' (present holder) is automatic and not overridable.
export const OVERRIDE_TREATMENTS = ['counted', 'defaillant', 'not-counted'];
const COUNTABLE = ['pour', 'contre', 'abstention'];
const CHOICE_FR = { pour: 'pour', contre: 'contre', abstention: 'abstention', blank: 'blanc', ambiguous: 'ambigu' };

export const amendmentKey = (editionId, resolutionId) => `${editionId}|${resolutionId}`;
export const candidateKey = (holderId, resolutionId, round, candidateId) => `${holderId}|${resolutionId}|${round}|${candidateId}`;
export const treatmentKey = (holderId, resolutionId, round) => `${holderId}|${resolutionId}|${round}`;

const frDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

// Compares the notified edition item with the working resolution: 'unchanged' | 'modified' | 'unnotified'.
export function textComparison(dossier, form, resolution) {
  const edition = dossier.publications.editions.find((e) => e.id === form.editionId);
  const item = edition?.items.find((i) => i.id === resolution.id);
  if (!item) return 'unnotified';
  return item.title === resolution.title && item.text === resolution.text && item.rule === resolution.rule ? 'unchanged' : 'modified';
}

function decide(dossier, resolution, round, form, candidates, override, candidateId = null) {
  const result = decideText(dossier, resolution, round, form, candidates, override);
  if (candidateId === null || override?.treatment || result.treatment === 'not-counted' || result.treatment === 'defaillant') return result;
  // A form on a candidate ballot does not name the candidate: not counted (défaillant) unless confirmed.
  const conf = dossier.correspondence.candidateConfirmations?.[candidateKey(form.holderId, resolution.id, round, candidateId)];
  if (conf && conf.formId === form.id) return { ...result, candidateConfirmed: true, reason: `${result.reason} Désignation du candidat confirmée par le secrétaire${conf.note ? ` : ${conf.note}` : '.'}` };
  return { ...result, treatment: 'defaillant', choice: null, candidateConfirmation: true, reason: 'Assimilé à défaillant pour ce candidat : le formulaire ne désigne pas ce candidat, sauf confirmation du secrétaire.' };
}

function decideText(dossier, resolution, round, form, candidates, override) {
  const corr = dossier.correspondence;
  const base = {
    formId: form.id, formChoice: form.choice, receivedOn: form.receivedOn, channel: form.channel,
    editionId: form.editionId, flags: [], overridden: false,
  };
  const out = (treatment, reason, extra = {}) => ({ ...base, treatment, reason, choice: null, ...extra });
  const label = `formulaire reçu le ${frDate(form.receivedOn)}`;

  // Documented operator decision on this very form.
  if (override && override.treatment) {
    const choice = override.choice ?? (COUNTABLE.includes(form.choice) ? form.choice : null);
    if (override.treatment === 'counted') {
      if (!COUNTABLE.includes(choice)) return out('not-counted', `Choix à préciser pour compter le ${label}.`, { pending: true });
      return out('counted', `Compté sur décision du secrétaire : ${override.reason}`, { choice, overridden: true });
    }
    return out(override.treatment, `${override.treatment === 'defaillant' ? 'Assimilé à défaillant' : 'Non compté'} sur décision du secrétaire : ${override.reason}`, { overridden: true });
  }
  const lateness = formLateness(form, dossier.meeting.date);
  if (lateness.status === 'late') {
    return out('not-counted', `Formulaire reçu hors délai le ${frDate(lateness.effectiveReceiptDate)} (${lateness.daysFrancs} jour(s) franc(s) avant la séance).`);
  }
  if (!COUNTABLE.includes(form.choice)) {
    return out('not-counted', `Choix ${CHOICE_FR[form.choice]} sur le ${label} : décision documentée du secrétaire nécessaire pour le compter.`, { pending: true });
  }
  if (lateness.status === 'unknown') base.flags.push('lateness-unknown');
  const cmp = textComparison(dossier, form, resolution);
  if (cmp === 'unnotified') {
    return out('not-counted', 'Question absente de l\'ordre du jour notifié : aucun vote par correspondance présumé.');
  }
  if (cmp === 'unchanged') return out('counted', `Vote par correspondance (${label}).`, { choice: form.choice });
  const q = corr.amendments?.[amendmentKey(form.editionId, resolution.id)];
  if (!q) {
    return out('not-counted', 'Texte modifié depuis la notification : indiquez s\'il s\'agit d\'un amendement ou d\'une correction.', { pending: true });
  }
  if (q.status === 'correction') return out('counted', `Vote par correspondance (${label}), texte corrigé sans amendement.`, { choice: form.choice });
  if (form.choice === 'pour') {
    return out('defaillant', 'Assimilé à défaillant (art. 17-1 A) : vote favorable par correspondance sur une résolution amendée.');
  }
  base.flags.push('scope-review');
  return out('counted', `Vote par correspondance (${label}), résolution amendée : ${CHOICE_FR[form.choice]} conservé, portée à confirmer.`, { choice: form.choice });
}

// Review of every holder with at least one form for this resolution and round, or a form in the other round.
// Returns [{ holderId, candidates, correspondence: {...}|null }] (correspondence null = nothing to apply).
export function correspondenceReview(dossier, resolution, { round = 1, candidateId = null } = {}) {
  const corr = dossier.correspondence;
  const rows = [];
  for (const h of dossier.register.holders) {
    const candidates = formsFor(corr, { holderId: h.id, resolutionId: resolution.id, round });
    const att = dossier.attendance.entries[h.id];
    // A representation without a recorded proxy does not supersede the form: nobody can vote for the holder.
    const attending = Boolean(att) && (att.status === 'present' || hasEffectiveProxy(att));
    const override = corr.treatments?.[treatmentKey(h.id, resolution.id, round)] ?? null;
    if (candidates.length === 0) {
      const other = round === 2 ? formsFor(corr, { holderId: h.id, resolutionId: resolution.id, round: 1 }) : [];
      if (other.length && !attending) {
        rows.push({
          holderId: h.id, candidates,
          correspondence: {
            formId: null, formChoice: null, treatment: 'not-counted', choice: null, flags: [], overridden: false,
            reason: 'Aucune intention exprimée pour le second tour : le choix du premier tour n\'est pas reporté.',
          },
        });
      }
      continue;
    }
    let form = candidates.find((f) => f.id === override?.formId) ?? (candidates.length === 1 ? candidates[0] : null);
    if (attending) {
      rows.push({
        holderId: h.id, candidates,
        correspondence: {
          formId: form?.id ?? null, formChoice: form?.choice ?? null, receivedOn: form?.receivedOn ?? null, channel: form?.channel ?? null,
          editionId: form?.editionId ?? null, treatment: 'set-aside', choice: null, flags: [], overridden: false,
          reason: att.status === 'present' ? 'Présent au vote : le vote en séance prévaut, formulaire conservé.' : 'Représenté au vote : le vote du mandataire prévaut, formulaire conservé.',
        },
      });
      continue;
    }
    if (!form) {
      rows.push({
        holderId: h.id, candidates,
        correspondence: {
          formId: null, formChoice: null, treatment: 'not-counted', choice: null, flags: [], overridden: false, pending: true,
          reason: `${candidates.length} formulaires pour ce vote : choisissez celui qui fait foi.`,
        },
      });
      continue;
    }
    rows.push({ holderId: h.id, candidates, correspondence: decide(dossier, resolution, round, form, candidates, override, candidateId) });
  }
  return rows;
}

// Participation provider for the ballot seam: (dossier, resolution, { round }) -> proposals.
// Only a counted form makes the holder participate; attendance providers listed first still win.
export function correspondenceProvider(dossier, resolution, { round = 1, candidateId = null } = {}) {
  return correspondenceReview(dossier, resolution, { round, candidateId }).map(({ holderId, correspondence: c }) => ({
    holderId,
    participating: c.treatment === 'counted',
    choice: c.treatment === 'counted' ? c.choice : null,
    reason: c.reason,
    correspondence: c,
  }));
}

// ---- Secretary decisions (return a new correspondence; the forms are untouched).

const cleanReason = (s) => (typeof s === 'string' ? s.trim() : '');

export function setAmendmentDecision(correspondence, dossier, { editionId, resolutionId, status, note = '' }) {
  const edition = dossier.publications.editions.find((e) => e.id === editionId);
  if (!edition || !edition.items.some((i) => i.id === resolutionId)) return { ok: false, error: 'Édition ou question inconnue.', correspondence };
  if (!AMENDMENT_STATUSES.includes(status)) return { ok: false, error: 'Qualification invalide.', correspondence };
  return {
    ok: true,
    correspondence: { ...correspondence, amendments: { ...correspondence.amendments, [amendmentKey(editionId, resolutionId)]: { status, note: String(note) } } },
  };
}

export function clearAmendmentDecision(correspondence, { editionId, resolutionId }) {
  const amendments = { ...correspondence.amendments };
  delete amendments[amendmentKey(editionId, resolutionId)];
  return { ...correspondence, amendments };
}

// Picks which form applies when several exist for a holder, resolution and round.
export function chooseForm(correspondence, { holderId, resolutionId, round, formId }) {
  const form = correspondence.forms.find((f) => f.id === formId);
  if (!form || form.holderId !== holderId || form.resolutionId !== resolutionId || form.round !== round) {
    return { ok: false, error: 'Formulaire inadapté à ce copropriétaire, cette résolution et ce tour.', correspondence };
  }
  const key = treatmentKey(holderId, resolutionId, round);
  const prev = correspondence.treatments?.[key];
  return {
    ok: true,
    correspondence: { ...correspondence, treatments: { ...correspondence.treatments, [key]: { formId, treatment: prev?.formId === formId ? prev.treatment : null, choice: prev?.formId === formId ? prev.choice : null, reason: prev?.formId === formId ? prev.reason : '' } } },
  };
}

// A documented decision replacing the proposed treatment of one form. Reason required.
export function overrideTreatment(correspondence, { holderId, resolutionId, round, formId, treatment, choice = null, reason }) {
  const form = correspondence.forms.find((f) => f.id === formId);
  if (!form || form.holderId !== holderId || form.resolutionId !== resolutionId || form.round !== round) {
    return { ok: false, error: 'Formulaire inadapté à ce copropriétaire, cette résolution et ce tour.', correspondence };
  }
  if (!OVERRIDE_TREATMENTS.includes(treatment)) return { ok: false, error: 'Traitement invalide.', correspondence };
  if (!cleanReason(reason)) return { ok: false, error: 'Un motif est obligatoire.', correspondence };
  if (choice !== null && !COUNTABLE.includes(choice)) return { ok: false, error: 'Choix invalide.', correspondence };
  const key = treatmentKey(holderId, resolutionId, round);
  return {
    ok: true,
    correspondence: { ...correspondence, treatments: { ...correspondence.treatments, [key]: { formId, treatment, choice, reason: cleanReason(reason) } } },
  };
}

export function clearTreatmentOverride(correspondence, { holderId, resolutionId, round }) {
  const key = treatmentKey(holderId, resolutionId, round);
  const prev = correspondence.treatments?.[key];
  if (!prev) return correspondence;
  const treatments = { ...correspondence.treatments };
  treatments[key] = { ...prev, treatment: null, choice: null, reason: '' };
  return { ...correspondence, treatments };
}

// The secretary confirms that a form designates this candidate (counted on that candidate's ballot only).
export function confirmCandidateForm(correspondence, dossier, { holderId, resolutionId, round, candidateId, formId, note = '' }) {
  const form = correspondence.forms.find((f) => f.id === formId);
  if (!form || form.holderId !== holderId || form.resolutionId !== resolutionId || form.round !== round) {
    return { ok: false, error: 'Formulaire inadapté à ce copropriétaire, cette résolution et ce tour.', correspondence };
  }
  if (!(dossier.council?.candidates ?? []).some((c) => c.id === candidateId)) return { ok: false, error: 'Candidat inconnu.', correspondence };
  return {
    ok: true,
    correspondence: { ...correspondence, candidateConfirmations: { ...correspondence.candidateConfirmations, [candidateKey(holderId, resolutionId, round, candidateId)]: { formId, note: String(note).trim() } } },
  };
}

export function clearCandidateConfirmation(correspondence, { holderId, resolutionId, round, candidateId }) {
  const candidateConfirmations = { ...correspondence.candidateConfirmations };
  delete candidateConfirmations[candidateKey(holderId, resolutionId, round, candidateId)];
  return { ...correspondence, candidateConfirmations };
}

// ---- Import validation of the decision maps. Returns { ok, errors, amendments, treatments }.
export function validateDecisions(input, forms) {
  const errors = [];
  const amendments = {};
  const treatments = {};
  const am = input.amendments ?? {};
  const tr = input.treatments ?? {};
  if (!isObj(am) || !isObj(tr)) return { ok: false, errors: ['Correspondance : décisions invalides.'] };
  for (const [k, v] of Object.entries(am)) {
    if (!isObj(v) || !AMENDMENT_STATUSES.includes(v.status) || typeof (v.note ?? '') !== 'string' || !/^[^|]+\|[^|]+$/.test(k)) errors.push(`Correspondance : qualification ${k} invalide.`);
    else amendments[k] = { status: v.status, note: v.note ?? '' };
  }
  for (const [k, v] of Object.entries(tr)) {
    const ok = isObj(v) && /^[^|]+\|[^|]+\|[12]$/.test(k)
      && (v.formId === null || forms.some((f) => f.id === v.formId))
      && (v.treatment === null || OVERRIDE_TREATMENTS.includes(v.treatment))
      && (v.choice === null || v.choice === undefined || COUNTABLE.includes(v.choice))
      && typeof (v.reason ?? '') === 'string' && (v.treatment === null || cleanReason(v.reason) !== '');
    if (!ok) errors.push(`Correspondance : traitement ${k} invalide.`);
    else treatments[k] = { formId: v.formId, treatment: v.treatment, choice: v.choice ?? null, reason: v.reason ?? '' };
  }
  const candidateConfirmations = {};
  const cc = input.candidateConfirmations ?? {};
  if (!isObj(cc)) errors.push('Correspondance : confirmations de candidats invalides.');
  else {
    for (const [k, v] of Object.entries(cc)) {
      if (!isObj(v) || !/^[^|]+\|[^|]+\|[12]\|[^|]+$/.test(k) || !forms.some((f) => f.id === v.formId) || typeof (v.note ?? '') !== 'string') errors.push(`Correspondance : confirmation ${k} invalide.`);
      else candidateConfirmations[k] = { formId: v.formId, note: v.note ?? '' };
    }
  }
  return { ok: errors.length === 0, errors, amendments, treatments, candidateConfirmations };
}
