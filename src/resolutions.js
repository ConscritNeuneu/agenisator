// Pure resolution working list. No DOM, no storage, no voting maths.
// List shape: { nextId, items: [{ id, title, text, rule, keyId, recurrent, completion, groupId, templateId, passerelle, competitionId, kind? }] }
// IDs are "r<number>" from a counter that never goes back, so they stay stable.
// Grouping: items sharing the same non-null groupId ("g<number>") form one group.
// Group names: list.groupTitles = { [groupId]: string }, optional (absent when no group has a name).
// A group is always a run of consecutive items of 2 to 26 members. Grouping affects
// printed labels only, never votes.

import { RULE_TABLE, RULE_IDS } from './rules.js';
import { isObj } from './util.js';

export const RULES = RULE_TABLE.map(({ id, label }) => ({ id, label }));

// Completion is the secretary's own progress marker, independent of publication.
export const COMPLETIONS = [
  { id: 'draft', label: 'Brouillon' },
  { id: 'ready', label: 'Prête' },
  { id: 'done', label: 'Terminée' },
  // Withdrawn from the agenda after discussion or a vote: ballots stay recorded but are not operative.
  { id: 'dismissed', label: 'Écartée' },
];

const COMPLETION_IDS = COMPLETIONS.map((c) => c.id);

export function emptyResolutionList() {
  return { nextId: 1, items: [] };
}

// Explicit resolution type. RULE: any behaviour tied to a kind of resolution must go through `kind`,
// never through `templateId` (which is only a hidden marker of the generated model).
// The card carries a badge for each non-ordinary kind; 'council' also carries the council candidates UI,
// 'bureau' enables the PV bureau sentence, 'fonds-travaux' the fonds choice menu and nudge.
// 'ordinary' is stored when the secretary explicitly chooses « ordinaire », so that the load-time migration
// from templateId does not mark the resolution again.
export const ORDINARY_KIND = 'ordinary';
export const FONDS_KIND = 'fonds-travaux';
export const KINDS = [
  { id: 'bureau', label: 'Élection du bureau (président, scrutateur, secrétaire)' },
  { id: 'council', label: 'Désignation du conseil syndical' },
  { id: FONDS_KIND, label: 'Cotisation au fonds de travaux' },
];
const KIND_IDS = [...KINDS.map((k) => k.id), ORDINARY_KIND];

export const MAX_COMPETITION_LENGTH = 40;
// A competition marker is a short label chosen by the secretary; blank means none.
export function normalizeCompetition(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().replace(/\s+/g, ' ');
  return v === '' ? null : v;
}

// Optional reason shown in the minutes for a dismissed resolution; blank means none.
export function normalizeReason(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function make(id, fields, defaultKeyId) {
  return {
    id,
    title: fields.title ?? '',
    text: fields.text ?? '',
    // Optional context printed in the agenda before the draft resolution; absent when empty.
    ...(typeof fields.preamble === 'string' && fields.preamble.trim() !== '' ? { preamble: fields.preamble } : {}),
    rule: fields.rule ?? 'art24',
    // null means "the register's first key", resolved when the register is known.
    keyId: fields.keyId ?? defaultKeyId ?? null,
    recurrent: fields.recurrent ?? false,
    completion: fields.completion ?? 'draft',
    groupId: null,
    // Stable identity of a standard model (resolution-models.js); null for custom items.
    templateId: fields.templateId ?? null,
    // Secretary's explicit passerelle choice (art. 25-1 / 26-1): true, false, or null = derived (passerelle.js).
    passerelle: typeof fields.passerelle === 'boolean' ? fields.passerelle : null,
    // Secretary's competition marker: resolutions sharing it compete for the passerelle (passerelle.js).
    competitionId: normalizeCompetition(fields.competitionId),
    // « Cotisation au fonds de travaux » only: 'information', 'increase' or absent (= à choisir).
    ...(typeof fields.fondsChoice === 'string' ? { fondsChoice: fields.fondsChoice } : {}),
    ...(KIND_IDS.includes(fields.kind) ? { kind: fields.kind } : {}),
    ...(normalizeReason(fields.dismissReason) ? { dismissReason: normalizeReason(fields.dismissReason) } : {}),
  };
}

export const MAX_GROUP_SIZE = 26;
const GROUP_ID = /^g([1-9]\d*)$/;

function newGroupId(items) {
  let max = 0;
  for (const r of items) {
    const m = r.groupId ? GROUP_ID.exec(r.groupId) : null;
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `g${max + 1}`;
}

// Same list with the given group names; the field is absent when no group has a (non-blank) name.
function withGroupTitles(list, titles) {
  const { groupTitles: _old, ...rest } = list;
  const kept = Object.fromEntries(Object.entries(titles).filter(([, t]) => typeof t === 'string' && t.trim() !== ''));
  return Object.keys(kept).length ? { ...rest, groupTitles: kept } : rest;
}

export const groupTitleOf = (list, groupId) => (groupId ? list.groupTitles?.[groupId] ?? '' : '');

// Set (or clear, with a blank value) the name of a group.
export function setGroupTitle(list, groupId, title) {
  if (!list.items.some((r) => r.groupId === groupId)) return list;
  return withGroupTitles(list, { ...list.groupTitles, [groupId]: title });
}

// Dissolve groups that have fewer than two members left, and drop the names of groups that no longer exist.
export function normalizeGroups(list) {
  const count = new Map();
  for (const r of list.items) if (r.groupId) count.set(r.groupId, (count.get(r.groupId) ?? 0) + 1);
  let out = list;
  if ([...count.values()].some((n) => n < 2)) {
    out = { ...list, items: list.items.map((r) => (r.groupId && count.get(r.groupId) < 2 ? { ...r, groupId: null } : r)) };
  }
  const titles = list.groupTitles ?? {};
  if (Object.keys(titles).some((g) => (count.get(g) ?? 0) < 2)) {
    out = withGroupTitles(out, Object.fromEntries(Object.entries(titles).filter(([g]) => (count.get(g) ?? 0) >= 2)));
  }
  return out;
}

// Index range [start, end) of the group run containing index i, or null.
function runAt(items, i) {
  const g = items[i]?.groupId;
  if (!g) return null;
  let start = i;
  let end = i + 1;
  while (start > 0 && items[start - 1].groupId === g) start--;
  while (end < items.length && items[end].groupId === g) end++;
  return [start, end];
}

// Group an item with the one after it (joining or merging existing groups).
export function groupWithNext(list, id) {
  const i = list.items.findIndex((r) => r.id === id);
  if (i < 0) return { ok: false, error: 'Résolution introuvable.', list };
  if (i === list.items.length - 1) return { ok: false, error: 'Il n\'y a pas de résolution suivante à regrouper.', list };
  const a = list.items[i];
  const b = list.items[i + 1];
  if (a.groupId && a.groupId === b.groupId) return { ok: false, error: 'Ces résolutions sont déjà dans le même groupe.', list };
  const [s1] = runAt(list.items, i) ?? [i];
  const [, e2] = runAt(list.items, i + 1) ?? [0, i + 2];
  const size = e2 - s1;
  if (size > MAX_GROUP_SIZE) {
    return { ok: false, error: `Un groupe contient au plus ${MAX_GROUP_SIZE} résolutions (lettres A à Z) ; ce regroupement en aurait ${size}.`, list };
  }
  const gid = a.groupId ?? b.groupId ?? newGroupId(list.items);
  const items = list.items.map((r, k) => (k >= s1 && k < e2 ? { ...r, groupId: gid } : r));
  // The first group's name wins; the second's fills an empty one.
  const name = groupTitleOf(list, a.groupId) || groupTitleOf(list, b.groupId);
  const { [b.groupId]: _gone, ...others } = list.groupTitles ?? {};
  const merged = withGroupTitles({ ...list, items }, { ...others, ...(name ? { [gid]: name } : {}) });
  return { ok: true, list: merged };
}

// Dissolve the whole group that contains the given item.
export function ungroup(list, id) {
  const r = list.items.find((x) => x.id === id);
  if (!r || !r.groupId) return list;
  return normalizeGroups({ ...list, items: list.items.map((x) => (x.groupId === r.groupId ? { ...x, groupId: null } : x)) });
}

// Move that never silently changes group membership: leaving a group's run or
// splitting it is refused with an explanation (ungroup first).
export function tryMoveResolution(list, id, newIndex) {
  const from = list.items.findIndex((r) => r.id === id);
  if (from < 0) return { ok: false, error: 'Résolution introuvable.', list };
  const moved = moveResolution(list, id, newIndex);
  const item = list.items[from];
  const to = moved.items.findIndex((r) => r.id === id);
  const bad = (m) => ({ ok: false, error: m, list });
  if (item.groupId) {
    const prev = moved.items[to - 1];
    const next = moved.items[to + 1];
    if (prev?.groupId !== item.groupId && next?.groupId !== item.groupId) {
      return bad('Cette résolution ferait sortir du groupe : dégroupez d\'abord le groupe, ou déplacez-la à l\'intérieur.');
    }
  }
  // No group may be split by the move.
  const seen = new Set();
  let last = null;
  for (const r of moved.items) {
    if (r.groupId !== last && r.groupId) {
      if (seen.has(r.groupId)) return bad('Ce déplacement couperait un groupe en deux : dégroupez d\'abord le groupe.');
      seen.add(r.groupId);
    }
    last = r.groupId;
  }
  return { ok: true, list: moved };
}

// Labels for the items accepted by `include`, numbered from 1 in list order.
// A group with several included members becomes N-A, N-B... without gaps; a single
// included member gets a plain number. Returns [{ id, number, letter|null, label }].
export function numberResolutions(list, include = () => true) {
  const out = [];
  let number = 0;
  let i = 0;
  const items = list.items;
  while (i < items.length) {
    const g = items[i].groupId;
    let end = i + 1;
    if (g) while (end < items.length && items[end].groupId === g) end++;
    const members = items.slice(i, end).filter((r) => include(r));
    if (members.length) {
      number++;
      if (members.length === 1) out.push({ id: members[0].id, number, letter: null, label: String(number) });
      else {
        members.forEach((r, k) => {
          const letter = String.fromCharCode(65 + k);
          out.push({ id: r.id, number, letter, label: `${number}-${letter}` });
        });
      }
    }
    i = end;
  }
  return out;
}

// Printed form of a resolution label, number zero-padded to 2 digits: '6' -> '06', '6-A' -> '06-A'.
// Shared by the agenda and the minutes.
export const printLabel = (label) => String(label).replace(/^\d+/, (n) => n.padStart(2, '0'));

export function insertResolution(list, index, fields = {}, defaultKeyId = null) {
  const id = `r${list.nextId}`;
  const at = Math.max(0, Math.min(list.items.length, index));
  const items = [...list.items];
  const created = make(id, fields, defaultKeyId);
  let notice;
  let pos = at;
  // Inserting inside a group: join it, or go after it when it is full.
  const prev = items[at - 1];
  if (prev?.groupId && prev.groupId === items[at]?.groupId) {
    const [, end] = runAt(items, at);
    const [start] = runAt(items, at);
    if (end - start < MAX_GROUP_SIZE) created.groupId = prev.groupId;
    else {
      pos = end;
      notice = `Le groupe contient déjà ${MAX_GROUP_SIZE} résolutions : la nouvelle résolution est placée après le groupe.`;
    }
  }
  items.splice(pos, 0, created);
  return { list: { ...list, nextId: list.nextId + 1, items }, id, ...(notice ? { notice } : {}) };
}

export function moveResolution(list, id, newIndex) {
  const from = list.items.findIndex((r) => r.id === id);
  if (from < 0) return list;
  const items = [...list.items];
  const [item] = items.splice(from, 1);
  items.splice(Math.max(0, Math.min(items.length, newIndex)), 0, item);
  return { ...list, items };
}

export function updateResolution(list, id, patch) {
  const { id: _ignored, groupId: _g, templateId: _t, ...rest } = patch;
  if ('competitionId' in rest) rest.competitionId = normalizeCompetition(rest.competitionId);
  if (rest.fondsChoice === null) rest.fondsChoice = undefined;
  if ('kind' in rest && !KIND_IDS.includes(rest.kind)) rest.kind = undefined;
  if ('preamble' in rest && (typeof rest.preamble !== 'string' || rest.preamble.trim() === '')) rest.preamble = undefined;
  if ('dismissReason' in rest) rest.dismissReason = normalizeReason(rest.dismissReason) ?? undefined;
  return { ...list, items: list.items.map((r) => (r.id === id ? { ...r, ...rest } : r)) };
}

export function deleteResolution(list, id) {
  return normalizeGroups({ ...list, items: list.items.filter((r) => r.id !== id) });
}


// Returns { ok, errors (French), list } with a clean copy of known fields.
export function validateResolutionList(input) {
  if (!isObj(input) || !Array.isArray(input.items) || !Number.isInteger(input.nextId) || input.nextId < 1) {
    return { ok: false, errors: ['Résolutions : la liste est absente ou invalide.'] };
  }
  const errors = [];
  const warnings = [];
  const seen = new Set();
  let maxNum = 0;
  const items = [];
  input.items.forEach((r, i) => {
    const where = `Résolution ${i + 1}`;
    if (!isObj(r)) { errors.push(`${where} : élément invalide.`); return; }
    const m = typeof r.id === 'string' ? /^r([1-9]\d*)$/.exec(r.id) : null;
    if (!m) errors.push(`${where} : identifiant invalide.`);
    else {
      if (seen.has(r.id)) errors.push(`${where} : identifiant en double (${r.id}).`);
      seen.add(r.id);
      maxNum = Math.max(maxNum, Number(m[1]));
    }
    for (const f of ['title', 'text']) {
      if (typeof r[f] !== 'string') errors.push(`${where} : « ${f} » doit être du texte.`);
    }
    if (!RULE_IDS.includes(r.rule)) errors.push(`${where} : règle inconnue.`);
    if (r.keyId !== null && typeof r.keyId !== 'string') errors.push(`${where} : clé invalide.`);
    if (typeof r.recurrent !== 'boolean') errors.push(`${where} : l'indicateur récurrent doit être vrai ou faux.`);
    if (!COMPLETION_IDS.includes(r.completion)) errors.push(`${where} : état d'avancement inconnu.`);
    // Missing groupId (older backups) means ungrouped.
    const groupId = r.groupId ?? null;
    if (groupId !== null && !(typeof groupId === 'string' && GROUP_ID.test(groupId))) {
      errors.push(`${where} : identifiant de groupe invalide.`);
    }
    const templateId = r.templateId ?? null;
    if (templateId !== null && !(typeof templateId === 'string' && /^[a-z0-9-]+$/.test(templateId))) {
      errors.push(`${where} : identifiant de modèle invalide.`);
    }
    const passerelle = r.passerelle ?? null;
    if (passerelle !== null && typeof passerelle !== 'boolean') errors.push(`${where} : l'indicateur de passerelle doit être vrai, faux ou absent.`);
    const competitionId = r.competitionId ?? null;
    if (competitionId !== null && !(typeof competitionId === 'string' && normalizeCompetition(competitionId) === competitionId && competitionId.length <= MAX_COMPETITION_LENGTH)) {
      errors.push(`${where} : le repère de mise en concurrence doit être un texte court (${MAX_COMPETITION_LENGTH} caractères au plus) ou absent.`);
    }
    const preamble = r.preamble ?? null;
    if (preamble !== null && typeof preamble !== 'string') errors.push(`${where} : le contexte doit être du texte ou absent.`);
    const dismissReason = r.dismissReason ?? null;
    if (dismissReason !== null && typeof dismissReason !== 'string') errors.push(`${where} : le motif d'écart doit être du texte ou absent.`);
    const fondsChoice = r.fondsChoice ?? null;
    if (fondsChoice !== null && fondsChoice !== 'information' && fondsChoice !== 'increase') errors.push(`${where} : choix du fonds de travaux inconnu.`);
    const kind = r.kind ?? null;
    if (kind !== null && !KIND_IDS.includes(kind)) errors.push(`${where} : type de résolution inconnu.`);
    items.push({
      ...(typeof kind === 'string' && KIND_IDS.includes(kind) ? { kind } : {}),
      ...(typeof fondsChoice === 'string' ? { fondsChoice } : {}),
      ...(typeof preamble === 'string' && preamble.trim() !== '' ? { preamble } : {}),
      ...(typeof dismissReason === 'string' && dismissReason !== '' ? { dismissReason } : {}),
      templateId, passerelle, competitionId,
      id: r.id, title: r.title, text: r.text, rule: r.rule, keyId: r.keyId,
      recurrent: r.recurrent, completion: r.completion, groupId,
    });
  });
  if (!errors.length) {
    const runs = new Map();
    let prevG = null;
    items.forEach((r, i) => {
      if (r.groupId && r.groupId !== prevG && runs.has(r.groupId)) errors.push(`Résolution ${i + 1} : un groupe doit réunir des résolutions consécutives.`);
      if (r.groupId) runs.set(r.groupId, (runs.get(r.groupId) ?? 0) + 1);
      prevG = r.groupId;
    });
    for (const [g, n] of runs) if (n > MAX_GROUP_SIZE) errors.push(`Le groupe ${g} dépasse ${MAX_GROUP_SIZE} résolutions.`);
  }
  const groupTitles = {};
  if (input.groupTitles !== undefined) {
    if (!isObj(input.groupTitles)) errors.push('Résolutions : les noms de groupe sont invalides.');
    else {
      const known = new Set(items.map((r) => r.groupId).filter(Boolean));
      for (const [g, t] of Object.entries(input.groupTitles)) {
        if (typeof t !== 'string') errors.push(`Nom du groupe ${g} : doit être du texte.`);
        else if (!known.has(g)) warnings.push(`Nom du groupe ${g} ignoré : ce groupe n'existe pas.`);
        else groupTitles[g] = t;
      }
    }
  }
  if (!errors.length && input.nextId <= maxNum) errors.push('Résolutions : le compteur d\'identifiants est incohérent.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], warnings, list: normalizeGroups(withGroupTitles({ nextId: input.nextId, items }, groupTitles)) };
}
