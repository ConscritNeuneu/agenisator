// Pure content of the convocation letter (epic #76, ticket #80). No DOM, no storage.
// convocationContent(docs) turns the holderDocuments() model (src/liasse.js) into plain strings and lists;
// src/liasse-convocation-ui.js only lays them out.
//
// Legal sources and verification (checked 2026-12-11):
//   - loi n° 65-557 du 10 juillet 1965, read in the repo's Légifrance export loi_65-557_regime_copropriete.pdf
//     (état du 30 novembre 2026): art. 22 I (in force since 1er juin 2020: delegation, three mandates, 10 % exception,
//     exclusion list), art. 24 I (in force since 18 juin 2025), art. 25-1 (since 11 avril 2024), art. 26 (since
//     21 novembre 2024) and the second art. 26-1 (since 1er juin 2020). The majority recap below is generated from
//     src/rules.js and worded from those texts.
//   - décret n° 67-223 du 17 mars 1967 art. 9 bis (in force since 4 juillet 2020): form received three clear days
//     before the meeting; the date comes from mailInDeadline().
//   - décret art. 10: quoted from the Légifrance export decret_67-223_application_loi_65-557.pdf (« en vigueur au
//     11/12/2026 »). Version line: « EN VIGUEUR DEPUIS LE 04 JUIL. 2020 - Modifié par Décret n°2020-834 du 2 juillet
//     2020 - art. 12 ». Paragraphs 1 and 3 are verbatim (Légifrance spelling kept, link-spacing artefacts removed);
//     paragraphs 2 (art. 17-1 AA requests) and 4 (calls for funds) are replaced by « [...] ».
import { RULE_TABLE, passerelleOf } from './rules.js';
import { longDate } from './running-title.js';

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// « lundi 13 avril 2026 »; '' when the date is not a real ISO date.
export function weekdayLongDate(iso) {
  const long = longDate(iso);
  if (!long) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${long}`;
}

const clock = (hhmm) => (/^\d{2}:\d{2}$/.test(hhmm ?? '') ? hhmm.replace(':', ' h ') : '');

// Décret 67-223 art. 10 as printed: one string per paragraph (see the header comment).
export const ART10_TEXT = [
  'A tout moment, un ou plusieurs copropriétaires, ou le conseil syndical, peuvent notifier au syndic la ou les questions dont ils demandent qu\'elles soient inscrites à l\'ordre du jour d\'une assemblée générale. Le syndic porte ces questions à l\'ordre du jour de la convocation de la prochaine assemblée générale. Toutefois, si la ou les questions notifiées ne peuvent être inscrites à cette assemblée compte tenu de la date de réception de la demande par le syndic, elles le sont à l\'assemblée suivante.',
  '[…]',
  'Le ou les copropriétaires ou le conseil syndical qui demandent l\'inscription d\'une question à l\'ordre du jour notifient au syndic, avec leur demande, le projet de résolution lorsque cette notification est requise en application des 7° et 8° du I de l\'article 11. Lorsque le projet de résolution porte sur l\'application du b de l\'article 25 de la loi du 10 juillet 1965, il est accompagné d\'un document précisant l\'implantation et la consistance des travaux.',
  '[…]',
];

// Majority recap, one row per voting rule of src/rules.js (information has no majority).
// Wording per rule id; the article numbers of the passerelle come from the rule table.
const RECAP_WORDING = {
  art24: () => ({
    heading: 'Majorité simple',
    paragraphs: ['Majorité des voix exprimées des copropriétaires présents, représentés ou ayant voté par correspondance. Les abstentions ne sont pas comptées.'],
  }),
  art25: (second) => ({
    heading: 'Majorité absolue',
    paragraphs: [
      'Majorité des voix de tous les copropriétaires du syndicat, quel que soit le nombre de personnes présentes, représentées ou ayant voté par correspondance.',
      `Si le projet a recueilli au moins le tiers des voix de tous les copropriétaires, un second vote est organisé immédiatement, dans la même assemblée, à la majorité simple de l'article 24 (article ${second.article}).`,
      'Pour les travaux d\'économies d\'énergie ou de réduction des émissions de gaz à effet de serre (article 25 f), si le projet a recueilli moins d\'un tiers des voix, une nouvelle assemblée convoquée dans les trois mois peut statuer à la majorité de l\'article 24.',
    ],
  }),
  art26: (second) => ({
    heading: 'Double majorité',
    paragraphs: [
      'Majorité des copropriétaires en nombre, représentant au moins les deux tiers des voix de tous les copropriétaires.',
      `Si cette majorité n'est pas atteinte, mais que le projet a recueilli l'approbation d'au moins la moitié des copropriétaires présents, représentés ou ayant voté par correspondance et au moins le tiers des voix de tous les copropriétaires, un second vote est organisé immédiatement, dans la même assemblée, à la majorité des voix de tous les copropriétaires (article ${second.article}).`,
    ],
  }),
  unanimite: () => ({
    heading: 'Unanimité',
    paragraphs: ['Accord de tous les copropriétaires du syndicat, présents ou non : un absent, un abstentionniste ou un opposant empêche l\'adoption.'],
  }),
};

export function majorityRecap() {
  return RULE_TABLE.filter((r) => RECAP_WORDING[r.id]).map((r) => {
    const { heading, paragraphs } = RECAP_WORDING[r.id](passerelleOf(r.id));
    return { id: r.id, article: r.article, heading: r.article ? `${heading} (article ${r.article} de la loi)` : heading, paragraphs };
  });
}

// Closing formula, shared with the post-AG letters (src/notification-wording.js).
export const CLOSING = 'Nous vous prions de croire, Mesdames, Messieurs, en l\'assurance de nos sentiments dévoués.';

// Plain content of the whole letter. `null` fields are omitted by the renderer.
export function convocationContent(docs) {
  const m = docs.meeting;
  const kind = m.type === 'extraordinaire' ? 'extraordinaire' : 'ordinaire';
  const when = weekdayLongDate(m.date);
  const time = clock(m.openingTime);
  const letter = docs.letterDate ? longDate(docs.letterDate) : '';
  const letterDate = letter || '………';
  const address = docs.building.address.join(' - ');
  const place = [m.place].filter(Boolean);
  return {
    sender: docs.sender,
    recipient: docs.recipient,
    dateLine: `${docs.syndic.sentFrom ? `${docs.syndic.sentFrom}, le` : 'Le'} ${letterDate}`,
    title: 'Convocation en assemblée générale',
    invitation: [
      `Mesdames et Messieurs les copropriétaires de l'immeuble${docs.building.name ? ` ${docs.building.name}` : ''}${address ? `, sis ${address}` : ''},`,
      `sont priés de bien vouloir assister à l'assemblée générale ${kind} qui se tiendra le :`,
    ],
    when: `${when || '………'} à ${time || '………'}`,
    host: m.host ? `Chez ${m.host}` : null,
    place: place[0] ?? null,
    paragraphs: [
      'Cette assemblée sera appelée à délibérer sur l\'ordre du jour ci-joint.',
      'Il est important que vous soyez présent à cette réunion. Toutefois, en cas d\'empêchement, pour atteindre la majorité nécessaire aux votes aux articles 25 et 26 de la loi du 10 juillet 1965 (voir ci-après) et donc éviter que nous soyons amenés à organiser une nouvelle assemblée, vous avez la possibilité de vous y faire représenter par un mandataire de votre choix, muni du pouvoir que nous vous joignons et sur lequel vous pouvez faire figurer vos consignes de vote, ainsi que de vous prononcer à l\'avance au moyen des intentions de vote jointes.',
      'Aux termes de l\'article 22 de la loi du 10 juillet 1965, tout copropriétaire peut déléguer son droit de vote à un mandataire, que ce dernier soit ou non membre du syndicat. Chaque mandataire ne peut, à quelque titre que ce soit, recevoir plus de trois délégations de vote. Toutefois, un mandataire peut recevoir plus de trois délégations de vote si le total des voix dont il dispose lui-même et de celles de ses mandants n\'excède pas 10 % des voix du syndicat.',
      'Le syndic, son conjoint, le partenaire lié à lui par un pacte civil de solidarité, son concubin, ses ascendants et descendants, ainsi que les préposés du syndic et leurs proches (conjoint, partenaire lié par un pacte civil de solidarité, concubin, ascendants et descendants) ne peuvent présider l\'assemblée ni recevoir mandat pour représenter un copropriétaire.',
      `Vous avez également la possibilité de voter par correspondance en remplissant le formulaire joint à la convocation. Votre vote doit alors parvenir au syndic (par courrier ou par courriel) trois jours francs avant la date de l'assemblée générale${docs.mailInDeadline ? ` (soit au plus tard le ${longDate(docs.mailInDeadline)})` : ''}.`,
      'Le syndic précise que toutes les résolutions soumises à la majorité de l\'article 24 seront valablement adoptées quel que soit le taux de participation à l\'assemblée générale.',
    ],
    annexes: docs.annexes.length ? { heading: 'Documents annexés à la présente convocation', items: docs.annexes } : null,
    consultation: docs.consultationText ? { heading: 'Vérification des documents auprès du syndic', text: docs.consultationText } : null,
    recap: {
      heading: 'Voix et majorités requises',
      intro: 'Les précisions rappelées ci-dessous sont issues de la loi du 10 juillet 1965 fixant le statut de la copropriété des immeubles bâtis et de son décret d\'application du 17 mars 1967.',
      rows: majorityRecap(),
    },
    art10: { heading: 'Rappel de l\'article 10 du décret du 17 mars 1967', paragraphs: ART10_TEXT },
    closing: CLOSING,
    signature: docs.signature,
  };
}
