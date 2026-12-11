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

// Identity block shared by both documents.
export function identity(docs) {
  return {
    name: docs.holder.name,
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

// Legal note of the pouvoir.
// Source: art. 22 de la loi n° 65-557 du 10 juillet 1965 (mandat, délégations de vote), consolidated text of
// 2026-10-07 as summarised in docs/research/voting-rules.md (« Mandats et présence au vote »); Légifrance:
// https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000039313531
// NOT VERIFIED VERBATIM: Légifrance blocks automated access, so the wording below is a paraphrase of the
// summary in docs/research/voting-rules.md, not a quotation. It must be checked against the current article
// before the documents are used in earnest. The sample wrongly cites a « loi du 31 décembre 1985 ».
export const POUVOIR_LAW = {
  heading: 'Article 22 de la loi n° 65-557 du 10 juillet 1965',
  paragraphs: [
    'Tout copropriétaire peut déléguer son droit de vote à un mandataire, copropriétaire ou non. Un mandataire ne peut en principe recevoir plus de trois délégations de vote ; au-delà, le total des voix dont il dispose lui-même et de celles de ses mandants ne doit pas excéder 10 % des voix du syndicat (exception prévue par la loi pour certains mandants relevant d’un même syndicat secondaire). Le mandataire peut subdéléguer son mandat à une autre personne, sauf interdiction dans le mandat.',
  ],
  syndic: 'Le syndic, ses préposés et les proches énumérés par la loi (notamment le conjoint et le partenaire lié par un PACS) ne peuvent pas recevoir de mandat pour représenter un copropriétaire.',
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
