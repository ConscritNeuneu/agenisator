// Pure agenda model for the printed ordre du jour. No DOM, no storage, no ballot data.
// Includes every working item (drafts too); numbering comes from numberResolutions.
import { numberResolutions } from './resolutions.js';
import { parseText } from './richtext.js';
import { passerelleAllowedFor } from './passerelle.js';

const PROCEDURES = {
  unanimite: 'Vote à l\'unanimité de tous les copropriétaires.',
  information: 'Point d\'information, sans vote.',
};
const ARTICLES = { art24: '24', art25: '25', art26: '26' };
const SECOND = { art25: '25-1', art26: '26-1' };

// Procedure line printed under an agenda item, in the wording of the samples.
export function procedureFor(resolution, register) {
  if (PROCEDURES[resolution.rule]) return PROCEDURES[resolution.rule];
  const article = ARTICLES[resolution.rule];
  if (!article) return '';
  let line = `Condition de majorité de l'article ${article}`;
  if (SECOND[resolution.rule] && passerelleAllowedFor(resolution)) line += `, le cas échéant ${SECOND[resolution.rule]}`;
  const keys = register?.keys ?? [];
  if (resolution.keyId && keys.length && resolution.keyId !== keys[0] && keys.includes(resolution.keyId)) {
    line += ` - Vote aux tantièmes ${resolution.keyId}`;
  }
  return line;
}

export function buildAgenda(dossier) {
  const labels = new Map(numberResolutions(dossier.resolutions).map((n) => [n.id, n.label]));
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
      procedure: procedureFor(r, dossier.register),
    })),
  };
}

// Agenda model of a frozen edition: built only from the edition's own copies.
export function agendaFromEdition(edition) {
  return {
    edition: { number: edition.number, notifiedAt: edition.notifiedAt },
    header: { ...edition.header },
    items: edition.items.map((r) => ({
      id: r.id,
      label: r.label,
      title: r.title,
      blocks: parseText(r.text),
      rule: r.rule,
      // Frozen at publication; editions published before this field existed fall back to the rule alone.
      procedure: r.procedure ?? procedureFor(r, null),
    })),
  };
}
