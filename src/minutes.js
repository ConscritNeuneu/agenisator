// Meeting-specific minutes (PV) fields typed by the secretary. Pure: no DOM, no storage.
// Free text only: roles are names as spoken in the meeting, not links into the register.
// reservations and incidents are one entry per non-empty line.

// Article 42 alinéa 2 of the loi du 10 juillet 1965, version en vigueur depuis le 1er juin 2020
// (modifiée par l'ordonnance n° 2019-1101 du 30 octobre 2019, art. 37), checked against the Légifrance copy
// "En vigueur au 30/11/2026" kept in loi_65-557_regime_copropriete.pdf.
export const DEFAULT_LEGAL_REMARKS = 'Les actions en contestation des décisions des assemblées générales doivent, à peine de déchéance, être introduites par les copropriétaires opposants ou défaillants dans un délai de deux mois à compter de la notification du procès-verbal d\'assemblée, sans ses annexes. Cette notification est réalisée par le syndic dans le délai d\'un mois à compter de la tenue de l\'assemblée générale.';
export const OLD_DEFAULT_LEGAL_REMARKS = 'Conformément à l\'article 42 de la loi du 10 juillet 1965, les actions en contestation des décisions de l\'assemblée générale doivent, à peine de déchéance, être introduites dans un délai de deux mois à compter de la notification du procès-verbal aux copropriétaires opposants ou défaillants.';
// {heure} is the closing time ("21 h 15"). A text without it is followed by "La séance est levée à …".
export const DEFAULT_CLOSING_TEXT = 'Sur interpellation du Président, personne ne demandant la parole, la séance est levée à {heure}.';
export const OLD_DEFAULT_CLOSING_TEXT = 'L\'ordre du jour étant épuisé et personne ne demandant plus la parole, le président de séance lève la séance.';
// Placeholders: {date} {heure} {hôte} {lieu} {adresse} {type} (ordinaire | extraordinaire). Unknown placeholders print as typed.
export const DEFAULT_OPENING_TEXT = 'Le {date} à {heure}, sur convocation adressée individuellement à chaque copropriétaire, s\'est déroulée, chez {hôte} – {lieu}, l\'assemblée générale {type} des copropriétaires du {adresse}, afin de délibérer sur l\'ordre du jour joint à la convocation.';

// "21:15" -> "21 h 15"; anything else is returned as typed.
export const frClock = (hhmm) => (/^\d{2}:\d{2}$/.test(hhmm ?? '') ? hhmm.replace(':', ' h ') : (hhmm ?? ''));

// Replaces known {placeholders}; an unknown one stays as typed.
export function fillTemplate(template, values) {
  return template.replace(/\{([^{}]+)\}/g, (all, name) => (Object.hasOwn(values, name) ? values[name] : all));
}

export function createEmptyMinutes() {
  return {
    roles: { president: '', scrutateur1: '', scrutateur2: '', secretary: '', syndic: '', syndicIsSecretary: true, additionalSyndicBlock: false },
    reservations: '',
    incidents: '',
    legalRemarks: DEFAULT_LEGAL_REMARKS,
    openingText: DEFAULT_OPENING_TEXT,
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
  // Older backups hold the former default wordings: they move to the new defaults; customised text is kept.
  if (out.legalRemarks === OLD_DEFAULT_LEGAL_REMARKS) out.legalRemarks = DEFAULT_LEGAL_REMARKS;
  if (out.closingText === OLD_DEFAULT_CLOSING_TEXT) out.closingText = DEFAULT_CLOSING_TEXT;
  // Added later: absent in older backups.
  if (input.openingText !== undefined && typeof input.openingText !== 'string') errors.push('Procès-verbal : « openingText » doit être du texte.');
  else out.openingText = input.openingText ?? DEFAULT_OPENING_TEXT;
  if (typeof input.feuilleExternal !== 'boolean') errors.push('Procès-verbal : « feuilleExternal » doit être vrai ou faux.');
  else out.feuilleExternal = input.feuilleExternal;
  // Added after the first version of the minutes: absent in older backups.
  if (input.bureauCorrespondenceSentence !== undefined && typeof input.bureauCorrespondenceSentence !== 'boolean') errors.push('Procès-verbal : « bureauCorrespondenceSentence » doit être vrai ou faux.');
  else out.bureauCorrespondenceSentence = input.bureauCorrespondenceSentence ?? false;
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], minutes: out };
}
