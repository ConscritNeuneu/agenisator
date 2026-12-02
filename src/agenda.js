// Pure agenda model for the printed ordre du jour. No DOM, no storage, no ballot data.
// Includes every working item (drafts too); numbering comes from numberResolutions.
import { numberResolutions } from './resolutions.js';
import { parseText } from './richtext.js';
import { passerelleAllowedFor } from './passerelle.js';
import { articleOf, passerelleOf, proceduresOf } from './rules.js';


// Procedure line printed under an agenda item, in the wording of the samples.
export function procedureFor(resolution, register) {
  if (proceduresOf(resolution.rule)) return proceduresOf(resolution.rule);
  const article = articleOf(resolution.rule);
  if (!article) return '';
  let line = `Condition de majorité de l'article ${article}`;
  const second = passerelleOf(resolution.rule);
  if (second && passerelleAllowedFor(resolution)) line += `, le cas échéant ${second.article}`;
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
