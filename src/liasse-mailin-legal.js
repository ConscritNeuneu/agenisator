// Legal recap printed on the last page of the mail-in form (ticket 81). Data only, no DOM.
//
// Verification (done 2026-12-11):
// - Loi n° 65-557 du 10 juillet 1965, art. 17-1 A al. 2, in force since 2020-06-01: checked word for word
//   against the Légifrance extract kept in the repository (loi_65-557_regime_copropriete.pdf, state of
//   the text on 2026-11-30, page 20). Status 'verified'.
// - Décret n° 67-223 du 17 mars 1967, art. 9 al. 2 and 9 bis, in force since 2020-07-04: the wording
//   agrees with the printed sample and with passages quoted by a second source (a law-firm article
//   dated 2026-08-10); Légifrance itself could not be fetched (HTTP 403 for automated clients).
//   Status 'corroborated': re-read on Légifrance before the first real mailing.
// - Décret art. 14 al. 1-4, 14-1 and 17 al. 3: NOT verified against an official text (only fragments
//   found elsewhere). Per the project rule, no wording is invented: they are placeholders (text: null)
//   that print as a visible « à compléter » notice. To fill one: paste the Légifrance wording into
//   `text` (array of paragraphs; a string starting with « - » is a list item) and set status 'verified'.
export const LEGAL_INTRO = [
  'Il s\'agit du formulaire prévu par l\'alinéa 2 de l\'article 17-1 A de la loi n° 65-557 du 10 juillet 1965 fixant le statut de la copropriété des immeubles bâtis.',
  'Ce formulaire est régi par les articles 9, alinéa 2, 9 bis, 14, alinéas 1 à 4, 14-1 et 17, alinéa 3, du décret n° 67-223 du 17 mars 1967 pris pour l\'application de la loi n° 65-557 du 10 juillet 1965, selon lesquels :',
];

export const PLACEHOLDER = 'Texte à vérifier sur Légifrance et à compléter avant impression.';

export const LEGAL_TEXTS = [
  {
    ref: 'Alinéa 2 de l\'article 17-1 A de la loi du 10 juillet 1965',
    status: 'verified',
    text: ['Les copropriétaires peuvent, par ailleurs, voter par correspondance avant la tenue de l\'assemblée générale, au moyen d\'un formulaire établi conformément à un modèle fixé par arrêté. Si la résolution objet du vote par correspondance est amendée en cours d\'assemblée générale, le votant par correspondance ayant voté favorablement est assimilé à un copropriétaire défaillant pour cette résolution.'],
  },
  {
    ref: 'Alinéa 2 de l\'article 9 du décret du 17 mars 1967',
    status: 'corroborated',
    text: ['Le formulaire de vote par correspondance mentionné au deuxième alinéa de l\'article 17-1 A est joint à la convocation.'],
  },
  {
    ref: 'Article 9 bis du décret du 17 mars 1967',
    status: 'corroborated',
    text: [
      'Pour être pris en compte lors de l\'assemblée générale, le formulaire de vote par correspondance est réceptionné par le syndic au plus tard trois jours francs avant la date de la réunion.',
      'Lorsque le formulaire de vote est transmis par courrier électronique à l\'adresse indiquée par le syndic, il est présumé réceptionné à la date de l\'envoi.',
    ],
  },
  { ref: 'Alinéas 1 à 4 de l\'article 14 du décret du 17 mars 1967', status: 'placeholder', text: null },
  { ref: 'Article 14-1 du décret du 17 mars 1967', status: 'placeholder', text: null },
  { ref: 'Alinéa 3 de l\'article 17 du décret du 17 mars 1967', status: 'placeholder', text: null },
];
