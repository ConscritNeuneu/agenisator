// Pure agenda model for the printed ordre du jour. No DOM, no storage, no ballot data.
// Includes every working item (drafts too); numbering comes from numberResolutions.
import { numberResolutions, RULES } from './resolutions.js';
import { parseText } from './richtext.js';

const PROCEDURES = {
  art24: 'Vote à la majorité des voix des copropriétaires présents ou représentés (article 24).',
  art25: 'Vote à la majorité des voix de tous les copropriétaires (article 25).',
  art26: 'Vote à la majorité des copropriétaires représentant au moins les deux tiers des voix (article 26).',
  unanimite: 'Vote à l\'unanimité de tous les copropriétaires.',
  information: 'Point d\'information, sans vote.',
};

export function buildAgenda(dossier) {
  const labels = new Map(numberResolutions(dossier.resolutions).map((n) => [n.id, n.label]));
  const ruleLabel = new Map(RULES.map((r) => [r.id, r.label]));
  const m = dossier.meeting;
  return {
    header: {
      buildingName: dossier.building.name,
      buildingAddress: dossier.building.address,
      date: m.date,
      place: m.place,
      host: m.host,
      openingTime: m.openingTime,
      accountingYear: m.accountingYear,
      budgetYear: m.budgetYear,
    },
    items: dossier.resolutions.items.map((r) => ({
      id: r.id,
      label: labels.get(r.id),
      title: r.title,
      blocks: parseText(r.text),
      rule: r.rule,
      procedure: PROCEDURES[r.rule] ?? ruleLabel.get(r.rule) ?? '',
    })),
  };
}

// Agenda model of a frozen edition: built only from the edition's own copies.
export function agendaFromEdition(edition) {
  const ruleLabel = new Map(RULES.map((r) => [r.id, r.label]));
  return {
    edition: { number: edition.number, notifiedAt: edition.notifiedAt },
    header: { ...edition.header },
    items: edition.items.map((r) => ({
      id: r.id,
      label: r.label,
      title: r.title,
      blocks: parseText(r.text),
      rule: r.rule,
      procedure: PROCEDURES[r.rule] ?? ruleLabel.get(r.rule) ?? '',
    })),
  };
}
