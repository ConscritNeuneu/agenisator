// Pure agenda model for the printed ordre du jour. No DOM, no storage, no ballot data.
// Lists every working item except drafts (« Brouillon » = not on the agenda yet); all other
// states stay. Numbering comes from numberResolutions with the same predicate as the PV.
import { numberResolutions, groupTitleOf, displaySequence } from './resolutions.js';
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

// Section headings to print, as a Map from a printed resolution id to its heading titles.
// A heading followed only by omitted items carries over to the next printed item, unless that
// item has its own heading. A heading with no printed item after it is dropped. Blank titles are skipped.
export function printedHeadings(list, include = isOnAgenda) {
  const out = new Map();
  let own = [];
  let carried = [];
  for (const e of displaySequence(list)) {
    if (e.type === 'section') {
      if (e.section.title.trim() !== '') own.push(e.section.title);
    } else if (include(e.item)) {
      const heads = own.length ? own : carried;
      if (heads.length) out.set(e.item.id, heads);
      own = [];
      carried = [];
    } else {
      if (own.length) carried = own;
      own = [];
    }
  }
  return out;
}

export function buildAgenda(dossier) {
  const headings = printedHeadings(dossier.resolutions);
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
      preambleBlocks: parseText(r.preamble ?? ''),
      blocks: parseText(r.text),
      rule: r.rule,
      procedure: procedureFor(r, dossier.register),
      groupId: r.groupId ?? null,
      groupTitle: groupTitleOf(dossier.resolutions, r.groupId),
      ...(headings.has(r.id) ? { headings: headings.get(r.id) } : {}),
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
      preambleBlocks: parseText(r.preamble ?? ''),
      blocks: parseText(r.text),
      rule: r.rule,
      // Frozen at publication; editions published before this field existed fall back to the rule alone.
      procedure: r.procedure ?? procedureFor(r, null),
      groupId: r.groupId ?? null,
      groupTitle: r.groupTitle ?? '',
      ...(r.headings?.length ? { headings: r.headings } : {}),
    })),
  };
}

// Headings printed above an entry of agendaEntries (those of its first item).
export const entryHeadings = (entry) => (entry.kind === 'single' ? entry.item : entry.members[0]).headings ?? [];

// Printed layout of the items: a list of single items and groups.
//   { kind: 'single', item }
//   { kind: 'group', number, name, unnamed, procedure, members }
// `name` is the group name, or the first member's title when the group has none (`unnamed` is then true).
// `procedure` is the shared line when every member has the same one, otherwise '' (each member prints its own).
// A group with a single member on the agenda (the others being drafts) is a plain item.
export function agendaEntries(items) {
  const out = [];
  let i = 0;
  while (i < items.length) {
    const g = items[i].groupId;
    let end = i + 1;
    if (g) while (end < items.length && items[end].groupId === g) end++;
    const members = items.slice(i, end);
    if (members.length < 2) out.push({ kind: 'single', item: members[0] });
    else {
      const name = members[0].groupTitle || '';
      out.push({
        kind: 'group',
        number: members[0].label.split('-')[0],
        name: name || members[0].title,
        unnamed: !name,
        procedure: members.every((m) => m.procedure === members[0].procedure) ? members[0].procedure : '',
        members,
      });
    }
    i = end;
  }
  return out;
}

export const isInformation = (item) => item.rule === 'information';
