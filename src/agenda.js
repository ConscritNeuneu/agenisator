// Pure agenda model for the printed ordre du jour. No DOM, no storage, no ballot data.
// Lists every working item except drafts (« Brouillon » = not on the agenda yet); all other
// states stay. Numbering comes from numberResolutions with the same predicate as the PV.
import { numberResolutions } from './resolutions.js';
import { parseText } from './richtext.js';
import { passerelleAllowedFor } from './passerelle.js';
import { FONDS_NUDGE, pendingFondsChoices } from './resolution-models.js';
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

// A resolution is on the agenda unless it is still a draft (a future state is included automatically).
export const isOnAgenda = (r) => r.completion !== 'draft';

// Drafts left out of the agenda, as [{ id, title }].
export const draftsOmitted = (dossier) => dossier.resolutions.items
  .filter((r) => !isOnAgenda(r)).map((r) => ({ id: r.id, title: r.title }));

// French nudge text; `where` names what the drafts are left out of.
export const draftsNote = (omitted, where = 'cet ordre du jour') => `${omitted.length} résolution(s) en brouillon ne figurent pas dans ${where} : ${omitted.map((d) => d.title || '(sans titre)').join(', ')}.`;

export function buildAgenda(dossier) {
  const labels = new Map(numberResolutions(dossier.resolutions, isOnAgenda).map((n) => [n.id, n.label]));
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
    omittedDrafts: draftsOmitted(dossier),
    warnings: pendingFondsChoices(dossier.resolutions.items.filter(isOnAgenda)).map((r) => FONDS_NUDGE),
    items: dossier.resolutions.items.filter(isOnAgenda).map((r) => ({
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
