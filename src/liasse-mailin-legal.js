// Legal recap printed on the last page of the mail-in form (ticket 81). Data only, no DOM.
//
// Verification (done 2026-12-11), all statuses 'verified':
// - Loi n° 65-557 du 10 juillet 1965, art. 17-1 A al. 2, in force since 2020-06-01: checked word for word
//   against the Légifrance extract kept in the repository (loi_65-557_regime_copropriete.pdf, state of
//   the text on 2026-11-30, page 20).
// - Décret n° 67-223 du 17 mars 1967: quoted verbatim from the Légifrance export
//   decret_67-223_application_loi_65-557.pdf (« en vigueur au 11/12/2026 »), keeping Légifrance's spelling and
//   removing only its link-spacing artefacts and its irregular spacing after the dashes of art. 14. Version lines:
//   - art. 9 al. 2: « EN VIGUEUR DEPUIS LE 04 JUIL. 2020 - Modifié par Décret n°2020-834 du 2 juillet 2020 - art. 10 »
//   - art. 9 bis: « EN VIGUEUR DEPUIS LE 04 JUIL. 2020 - Création Décret n°2020-834 du 2 juillet 2020 - art. 11 »
//   - art. 14 al. 1-4: « EN VIGUEUR DEPUIS LE 04 JUIL. 2020 - Modifié par Décret n°2020-834 du 2 juillet 2020 - art. 15 »
//   - art. 14-1: « EN VIGUEUR DEPUIS LE 04 JUIL. 2020 - Création Décret n°2020-834 du 2 juillet 2020 - art. 16 »
//   - art. 17 al. 3: « EN VIGUEUR DEPUIS LE 04 JUIL. 2020 - Modifié par Décret n°2020-834 du 2 juillet 2020 - art. 18 »
// `text` is an array of paragraphs; a string starting with « - » is a list item.
export const LEGAL_INTRO = [
  'Il s\'agit du formulaire prévu par l\'alinéa 2 de l\'article 17-1 A de la loi n° 65-557 du 10 juillet 1965 fixant le statut de la copropriété des immeubles bâtis.',
  'Ce formulaire est régi par les articles 9, alinéa 2, 9 bis, 14, alinéas 1 à 4, 14-1 et 17, alinéa 3, du décret n° 67-223 du 17 mars 1967 pris pour l\'application de la loi n° 65-557 du 10 juillet 1965, selon lesquels :',
];

export const LEGAL_TEXTS = [
  {
    ref: 'Alinéa 2 de l\'article 17-1 A de la loi du 10 juillet 1965',
    status: 'verified',
    text: ['Les copropriétaires peuvent, par ailleurs, voter par correspondance avant la tenue de l\'assemblée générale, au moyen d\'un formulaire établi conformément à un modèle fixé par arrêté. Si la résolution objet du vote par correspondance est amendée en cours d\'assemblée générale, le votant par correspondance ayant voté favorablement est assimilé à un copropriétaire défaillant pour cette résolution.'],
  },
  {
    ref: 'Alinéa 2 de l\'article 9 du décret du 17 mars 1967',
    status: 'verified',
    text: ['Le formulaire de vote par correspondance mentionné au deuxième alinéa de l\'article 17-1 A est joint à la convocation.'],
  },
  {
    ref: 'Article 9 bis du décret du 17 mars 1967',
    status: 'verified',
    text: [
      'Pour être pris en compte lors de l\'assemblée générale, le formulaire de vote par correspondance est réceptionné par le syndic au plus tard trois jours francs avant la date de la réunion.',
      'Lorsque le formulaire de vote est transmis par courrier électronique à l\'adresse indiquée par le syndic, il est présumé réceptionné à la date de l\'envoi.',
    ],
  },
  {
    ref: 'Alinéas 1 à 4 de l\'article 14 du décret du 17 mars 1967',
    status: 'verified',
    text: [
      'Il est tenu une feuille de présence, pouvant comporter plusieurs feuillets, qui indique les nom et domicile de chaque copropriétaire ou associé :',
      '- présent physiquement ou représenté ;',
      '- participant à l\'assemblée générale par visioconférence, par audioconférence ou par un autre moyen de communication électronique ;',
      '- ayant voté par correspondance avec mention de la date de réception du formulaire par le syndic.',
    ],
  },
  {
    ref: 'Article 14-1 du décret du 17 mars 1967',
    status: 'verified',
    text: ['Au moment du vote, le formulaire de vote par correspondance n\'est pas pris en compte lorsque le copropriétaire, l\'associé ou leur mandataire est présent à l\'assemblée générale, quelle que soit la date à laquelle a été établi ou reçu le formulaire de vote par correspondance ou le mandat avec délégation de vote, y compris en cas de délégation de vote sans désignation d\'un mandataire.'],
  },
  {
    ref: 'Alinéa 3 de l\'article 17 du décret du 17 mars 1967',
    status: 'verified',
    text: ['Le procès-verbal comporte, sous l\'intitulé de chaque question inscrite à l\'ordre du jour, le résultat du vote. Il précise les noms et nombre de voix des copropriétaires ou associés qui se sont opposés à la décision, qui se sont abstenus, ou qui sont assimilés à un copropriétaire défaillant en application du deuxième alinéa de l\'article 17-1 A de la loi du 10 juillet 1965.'],
  },
];
