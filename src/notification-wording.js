// Pure wording of the post-AG notification letters (ticket 114, spec 111). No DOM, no storage.
// Fixed text only: the regulation essentially freezes it, so there is no free-text paragraph.
// Holder-specific wording is keyed by the holder's grammatical form (singular or plural, like
// HOLDER_WORDING in src/liasse-proxy-text.js); an unknown form reads as singular.
//
// Legal verification (checked 2026-12-13):
//   - ART42_AL2 is the second paragraph of art. 42 of loi n° 65-557 du 10 juillet 1965, read in the repo's
//     Légifrance export loi_65-557_regime_copropriete.pdf (état du 30 novembre 2026), the same PDF as the
//     convocation (src/liasse-convocation.js). Version in force since 1er juin 2020 (ordonnance n° 2019-1101,
//     art. 37). Copied word for word; the typographic apostrophe of the export is written as « ' ».
//   - Reproducing the text, and not only citing the article number, is required by décret n° 67-223 art. 18
//     (see docs/research/notification-pv-opposants-defaillants.md, section 3).
import { CLOSING as CONVOCATION_CLOSING } from './liasse-convocation.js';
import { longDate } from './running-title.js';

export const ART42_AL2 = 'Les actions en contestation des décisions des assemblées générales doivent, à peine de déchéance, être introduites par les copropriétaires opposants ou défaillants dans un délai de deux mois à compter de la notification du procès-verbal d\'assemblée, sans ses annexes. Cette notification est réalisée par le syndic dans le délai d\'un mois à compter de la tenue de l\'assemblée générale.';

export const CLOSING = CONVOCATION_CLOSING;

export const NOT_RECORDED = 'Aucun vote enregistré';
export const INFORMATION_ONLY = 'Point d\'information, sans vote';
export const DETAIL_NOT_LISTED = 'Résultat détaillé non repris dans cette lettre.';
export const CANDIDATE_OUTCOMES = {
  elected: 'Élu(e)', 'not-elected': 'Non élu(e)',
  adopted: 'Majorité requise atteinte', rejected: 'Majorité requise non atteinte',
};
export const noDecisionLine = (reason) => (reason ? `Aucune décision (motif : ${reason}).` : 'Aucune décision.');

const FORMS = {
  singular: {
    votes: {
      pour: 'Pour', contre: 'Contre', abstention: 'Abstention',
      absent: 'Absent(e), non représenté(e)',
      'not-participating': 'N\'a pas pris part au vote',
      'correspondence-defaillant': 'Vote par correspondance non pris en compte (résolution amendée)',
      'not-concerned': 'Non concerné(e)',
      'not-registered': 'Pas encore copropriétaire lors de ce vote',
    },
    statuses: { opposant: 'Opposant(e)', defaillant: 'Défaillant(e)' },
    quality: 'd\'opposant(e) ou de défaillant(e)',
  },
  plural: {
    votes: {
      pour: 'Pour', contre: 'Contre', abstention: 'Abstention',
      absent: 'Absents, non représentés',
      'not-participating': 'N\'ont pas pris part au vote',
      'correspondence-defaillant': 'Vote par correspondance non pris en compte (résolution amendée)',
      'not-concerned': 'Non concernés',
      'not-registered': 'Pas encore copropriétaires lors de ce vote',
    },
    statuses: { opposant: 'Opposants', defaillant: 'Défaillants' },
    quality: 'd\'opposants ou de défaillants',
  },
};
const wording = (form) => FORMS[form] ?? FORMS.singular;

export const voteLabel = (vote, form) => wording(form).votes[vote] ?? '';
export const statusLabel = (status, form) => (status ? wording(form).statuses[status] ?? '' : '');

export function notificationTitle(formal, dateText) {
  return formal
    ? `Notification du procès-verbal de l'assemblée générale du ${dateText}`
    : `Résultat des votes de l'assemblée générale du ${dateText}`;
}

export function introParagraph({ kind, buildingName, address, date }) {
  const where = [buildingName ? `de l'immeuble ${buildingName}` : '', address ? `sis ${address}` : ''].filter(Boolean).join(', ');
  return `Le syndic vous informe des résultats des votes de l'assemblée générale ${kind}${where ? ` ${where}` : ''}, qui s'est tenue le ${date}. Pour chaque point de l'ordre du jour, le tableau ci-dessous indique la décision, votre vote et, le cas échéant, votre qualité d'opposant ou de défaillant.`;
}

// The formal notification block (décret 67-223 art. 18, loi art. 42 al. 2).
export function formalBlock(form) {
  return {
    heading: 'Notification du procès-verbal',
    intro: `Vous avez la qualité ${wording(form).quality} sur les décisions suivantes de l'assemblée générale :`,
    reproduction: 'Conformément à l\'article 18 du décret du 17 mars 1967, nous reproduisons ci-dessous le deuxième alinéa de l\'article 42 de la loi du 10 juillet 1965 :',
    paragraphs: [ART42_AL2],
    enclosure: 'Le procès-verbal de l\'assemblée générale, signé, sans ses annexes, est joint à la présente lettre en copie certifiée conforme, sous la responsabilité du syndic.',
  };
}

// Plain content of one letter, from the notificationDocuments() model. `null` fields are omitted by the renderer.
export function notificationContent(docs) {
  const form = docs.holder.grammaticalForm;
  const date = longDate(docs.meeting.date) || '………';
  const letter = docs.letterDate ? longDate(docs.letterDate) : '';
  const kind = docs.meeting.type === 'extraordinaire' ? 'extraordinaire' : 'ordinaire';
  const rows = docs.points.flatMap((p) => {
    if (p.kind === 'council' && p.candidates.length > 0) {
      return p.candidates.map((c) => ({
        label: p.printLabel, title: `${p.title} – ${c.name}`, result: CANDIDATE_OUTCOMES[c.outcome] ?? '',
        vote: voteLabel(c.vote, form), status: statusLabel(c.status, form), concerned: c.status !== null,
      }));
    }
    let result = '';
    if (p.kind === 'ballot') result = p.outcome;
    else if (p.kind === 'information') result = INFORMATION_ONLY;
    else if (p.kind === 'dismissed') result = p.withdrawal;
    else if (p.kind === 'no-decision') result = noDecisionLine(p.reason);
    else if (p.kind === 'none' || p.kind === 'council') result = NOT_RECORDED;
    else result = DETAIL_NOT_LISTED;
    return [{ label: p.printLabel, title: p.title, result, vote: p.vote ? voteLabel(p.vote, form) : '', status: statusLabel(p.status, form), concerned: p.status !== null }];
  });
  const block = docs.formal ? formalBlock(form) : null;
  return {
    sender: docs.sender,
    recipient: docs.recipient,
    dateLine: `${docs.syndic.sentFrom ? `${docs.syndic.sentFrom}, le` : 'Le'} ${letter || '………'}`,
    title: notificationTitle(docs.formal, date),
    intro: introParagraph({ kind, buildingName: docs.building.name, address: docs.building.address.join(' - '), date }),
    columns: ['Point', 'Décision', 'Votre vote', 'Qualité'],
    rows,
    formal: block ? { ...block, concerned: rows.filter((r) => r.concerned).map((r) => `${r.label} – ${r.title} (${r.status})`) } : null,
    closing: CLOSING,
    signature: docs.signature,
  };
}
