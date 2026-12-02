// Meeting-specific minutes (PV) fields typed by the secretary. Pure: no DOM, no storage.
// Free text only: roles are names as spoken in the meeting, not links into the register.
// reservations and incidents are one entry per non-empty line.

export const DEFAULT_LEGAL_REMARKS = 'Conformément à l\'article 42 de la loi du 10 juillet 1965, les actions en contestation des décisions de l\'assemblée générale doivent, à peine de déchéance, être introduites dans un délai de deux mois à compter de la notification du procès-verbal aux copropriétaires opposants ou défaillants.';
export const DEFAULT_CLOSING_TEXT = 'L\'ordre du jour étant épuisé et personne ne demandant plus la parole, le président de séance lève la séance.';

export function createEmptyMinutes() {
  return {
    roles: { president: '', scrutateur1: '', scrutateur2: '', secretary: '', syndic: '', syndicIsSecretary: true, additionalSyndicBlock: false },
    reservations: '',
    incidents: '',
    legalRemarks: DEFAULT_LEGAL_REMARKS,
    closingText: DEFAULT_CLOSING_TEXT,
    closingRemarks: '',
    feuilleExternal: false,
    // Cosmetic: prints the "réputés ne pas avoir participé" sentence on the bureau resolutions (never changes a count).
    bureauCorrespondenceSentence: false,
  };
}

const ROLE_TEXT = ['president', 'scrutateur1', 'scrutateur2', 'secretary', 'syndic'];
const ROLE_BOOL = ['syndicIsSecretary', 'additionalSyndicBlock'];
const TEXT = ['reservations', 'incidents', 'legalRemarks', 'closingText', 'closingRemarks'];

// Returns { ok, errors (French), minutes (clean copy) }.
export function validateMinutes(input) {
  const errors = [];
  const base = createEmptyMinutes();
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, errors: ['Procès-verbal : structure invalide.'] };
  }
  const out = { roles: { ...base.roles } };
  const roles = input.roles;
  if (typeof roles !== 'object' || roles === null || Array.isArray(roles)) errors.push('Procès-verbal : rôles invalides.');
  else {
    for (const k of ROLE_TEXT) {
      if (typeof roles[k] !== 'string') errors.push(`Procès-verbal : le rôle « ${k} » doit être du texte.`); else out.roles[k] = roles[k];
    }
    for (const k of ROLE_BOOL) {
      if (typeof roles[k] !== 'boolean') errors.push(`Procès-verbal : « ${k} » doit être vrai ou faux.`); else out.roles[k] = roles[k];
    }
  }
  for (const k of TEXT) {
    if (typeof input[k] !== 'string') errors.push(`Procès-verbal : « ${k} » doit être du texte.`); else out[k] = input[k];
  }
  if (typeof input.feuilleExternal !== 'boolean') errors.push('Procès-verbal : « feuilleExternal » doit être vrai ou faux.');
  else out.feuilleExternal = input.feuilleExternal;
  // Added after the first version of the minutes: absent in older backups.
  if (input.bureauCorrespondenceSentence !== undefined && typeof input.bureauCorrespondenceSentence !== 'boolean') errors.push('Procès-verbal : « bureauCorrespondenceSentence » doit être vrai ou faux.');
  else out.bureauCorrespondenceSentence = input.bureauCorrespondenceSentence ?? false;
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], minutes: out };
}
