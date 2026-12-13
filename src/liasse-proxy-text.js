// Pure wording for the pouvoir and the intentions de vote of the liasse (ticket 82). No DOM.
// Input: the object returned by holderDocuments() (src/liasse.js).
import { longDate } from './running-title.js';
import { printLabel } from './resolutions.js';
import { nf } from './vote-wording.js';

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// « lundi 13 avril 2026 »; '' when the date is not valid.
export function longDateWithDay(iso) {
  const long = longDate(iso);
  if (!long) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  return day.getUTCMonth() === m - 1 ? `${DAYS[day.getUTCDay()]} ${long}` : '';
}

// '18:45' -> '18 h 45' (no-break spaces, so the time never splits across lines); '' when empty.
export function frTime(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  return m ? `${Number(m[1])}\u00a0h\u00a0${m[2]}` : '';
}

export const oneLine = (lines) => (lines ?? []).join(', ');

// « 100 tantièmes sur 300 (Généraux) »
export function shareLines(shares) {
  return shares.map((s) => `${nf(s.weight)} tantième${s.weight > 1 ? 's' : ''} sur ${nf(s.total)} (${s.key})`);
}

export function meetingKind(docs) {
  return docs.meeting.type === 'extraordinaire' ? 'extraordinaire' : 'ordinaire';
}

// Holder-specific wording of the liasse forms, keyed by grammatical form (GRAMMATICAL_FORMS in src/register.js).
// A new form (legal entity) is one more entry here; the layouts never branch on the form.
export const HOLDER_WORDING = {
  singular: {
    soussigne: 'Je soussigné(e)',
    soussigneColon: 'Je soussigné(e) :',
    lotsLabel: 'Copropriétaire des lots',
    mandataire: 'Constitue pour mandataire :',
    giveIntro: 'À qui je donne tous pouvoirs pour me représenter',
    wishes: 'souhaite émettre',
    nameLabel: 'Nom du copropriétaire',
  },
  plural: {
    soussigne: 'Nous soussignés',
    soussigneColon: 'Nous soussignés :',
    lotsLabel: 'Copropriétaires des lots',
    mandataire: 'Constituons pour mandataire :',
    giveIntro: 'À qui nous donnons tous pouvoirs pour nous représenter',
    wishes: 'souhaitent émettre',
    nameLabel: 'Nom des copropriétaires',
  },
};

// Wording for a holder's grammatical form; an unknown form reads as singular.
export function holderWording(form) {
  return HOLDER_WORDING[form] ?? HOLDER_WORDING.singular;
}

// Identity block shared by both documents.
export function identity(docs) {
  return {
    name: docs.holder.formalName ?? docs.holder.name,
    wording: holderWording(docs.holder.grammaticalForm),
    address: oneLine(docs.recipient.slice(1)),
    lots: docs.lots.join(', '),
    shares: shareLines(docs.shares),
    building: oneLine(docs.building.address),
  };
}

// « lundi 13 avril 2026 à 18 h 45 »; missing parts are left out.
export function whenText(docs) {
  const d = longDateWithDay(docs.meeting.date);
  const t = frTime(docs.meeting.openingTime);
  return [d, t && `à ${t}`].filter(Boolean).join(' ');
}

export function hostText(docs) {
  return [docs.meeting.host, docs.meeting.place].filter((x) => x).join(', ');
}

// Legal note of the pouvoir: verbatim extract of art. 22 I, loi n° 65-557 du 10 juillet 1965.
// Source: the Légifrance export « loi_65-557_regime_copropriete.pdf » (repo root, printed 30/11/2026, pages 35-36),
// version in force since 01/06/2020, modified by ordonnance n° 2019-1101 du 30 octobre 2019, art. 6.
// Omitted on purpose (marked « [...] »): the sentence on the syndicat principal / secondaire. The old sample wrongly
// cites a « loi du 31 décembre 1985 ».
export const POUVOIR_LAW = {
  heading: 'Article 22 de la loi n° 65-557 du 10 juillet 1965 (I, extraits)',
  paragraphs: [
    "Tout copropriétaire peut déléguer son droit de vote à un mandataire, que ce dernier soit ou non membre du syndicat. Chaque mandataire ne peut, à quelque titre que ce soit, recevoir plus de trois délégations de vote. Toutefois, un mandataire peut recevoir plus de trois délégations de vote si le total des voix dont il dispose lui-même et de celles de ses mandants n'excède pas 10 % des voix du syndicat. Chacun des époux copropriétaires communs ou indivis d'un lot peut recevoir personnellement des délégations de vote, dans les conditions prévues au présent article. Tout mandataire désigné peut subdéléguer son mandat à une autre personne, à condition que cela ne soit pas interdit par le mandat. [...] Lorsque le syndic a reçu des mandats sans indication de mandataire, il ne peut ni les conserver pour voter en son nom, ni les distribuer lui-même aux mandataires qu'il choisit.",
  ],
  syndicIntro: "Ne peuvent ni recevoir de mandat pour représenter un copropriétaire, ni présider l'assemblée générale :",
  syndicList: [
    "1° Le syndic, son conjoint, le partenaire lié à lui par un pacte civil de solidarité, son concubin ;",
    "2° Les ascendants et descendants du syndic ainsi que ceux de son conjoint ou du partenaire lié à lui par un pacte civil de solidarité ou de son concubin ;",
    "3° Les préposés du syndic, leur conjoint, le partenaire lié à eux par un pacte civil de solidarité, leur concubin ;",
    "4° Les ascendants et descendants des préposés du syndic ainsi que ceux de leur conjoint ou du partenaire lié à eux par un pacte civil de solidarité ou de leur concubin.",
  ],
};

export const POUVOIR_FOOTNOTES = [
  'Faire précéder la signature de la mention manuscrite « Bon pour acceptation du pouvoir ci-dessus ».',
  'Faire précéder la signature de la mention manuscrite « Lu et approuvé » et « Bon pour pouvoir ».',
];

// Rows of the intentions de vote: exactly the rows that are not struck, council candidates one each.
export function intentionRows(docs) {
  return docs.voteRows.filter((r) => !r.struck).map((r) => ({ label: printLabel(r.label), title: r.title }));
}

export const INTENTIONS_CLOSING = 'Il est précisé que les consignes données ci-dessus sont indicatives et que le mandataire reste le seul décisionnaire des choix de vote qu’il effectue pour le compte du mandant. Cette feuille ne sera pas opposable à l’issue de l’assemblée générale.';
