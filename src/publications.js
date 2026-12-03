// Agenda publication: immutable notified editions. Pure, no DOM, no storage.
// dossier.publications = { nextId, editions: [{ id:'e<n>', number, notifiedAt, createdAt,
//   header, items:[{ id, label, title, text, rule, groupId }] }] }
// An edition holds copies only: later working edits or deletions never touch it.
import { buildAgenda, isOnAgenda, draftsOmitted, printedHeadings } from './agenda.js';
import { isObj } from './util.js';
import { groupTitleOf } from './resolutions.js';

export function createEmptyPublications() {
  return { nextId: 1, editions: [] };
}

const HEADER_FIELDS = ['buildingName', 'buildingAddress', 'date', 'place', 'host', 'openingTime', 'accountingYear', 'budgetYear'];

function isRealDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// What a publication captures from the working dossier.
function snapshotContent(dossier) {
  const agenda = buildAgenda(dossier);
  const header = {};
  for (const f of HEADER_FIELDS) header[f] = agenda.header[f];
  const byId = new Map(dossier.resolutions.items.map((r) => [r.id, r]));
  const items = agenda.items.map((i) => ({
    id: i.id,
    label: i.label,
    title: i.title,
    text: byId.get(i.id).text,
    rule: i.rule,
    groupId: byId.get(i.id).groupId ?? null,
    // The printed procedure line is frozen with the edition (key and passerelle wording).
    procedure: i.procedure,
    // The group name printed on the agenda, frozen with the edition ('' when none).
    groupTitle: groupTitleOf(dossier.resolutions, byId.get(i.id).groupId),
    // Section headings printed above the item, frozen with the edition (absent when none).
    ...(i.headings ? { headings: [...i.headings] } : {}),
    // Optional context; kept out of the snapshot when empty so older editions still compare equal.
    ...(byId.get(i.id).preamble ? { preamble: byId.get(i.id).preamble } : {}),
  }));
  return { header, items };
}

// Editions saved before procedure lines were frozen have no procedure: ignore it when comparing with them.
// The same goes for group names.
const sameContent = (edition, content) => {
  const items = content.items.map((i, n) => {
    const old = edition.items[n];
    const skip = [...(old && old.procedure === undefined ? ['procedure'] : []), ...(old && old.groupTitle === undefined ? ['groupTitle'] : [])];
    return skip.length ? Object.fromEntries(Object.entries(i).filter(([k]) => !skip.includes(k))) : i;
  });
  return JSON.stringify({ header: edition.header, items: edition.items }) === JSON.stringify({ ...content, items });
};

// Returns { status: 'created'|'unchanged'|'needs-confirmation'|'invalid', publications, edition?, error?, omittedDrafts }.
// omittedDrafts lists the drafts left out (a non-blocking nudge for the UI).
// Never mutates its input. Unchanged content (compared with the latest edition) creates nothing.
export function publishAgenda(publications, dossier, { notifiedAt, now, confirmNewEdition = false }) {
  if (typeof notifiedAt !== 'string' || !isRealDate(notifiedAt)) {
    return { status: 'invalid', publications, error: 'Indiquez une date de notification valide avant de publier.' };
  }
  const content = snapshotContent(dossier);
  const omittedDrafts = draftsOmitted(dossier);
  const latest = publications.editions[publications.editions.length - 1];
  if (latest && sameContent(latest, content)) return { status: 'unchanged', publications, edition: latest, omittedDrafts };
  if (latest && !confirmNewEdition) return { status: 'needs-confirmation', publications, omittedDrafts };
  const edition = {
    id: `e${publications.nextId}`,
    number: publications.editions.length + 1,
    notifiedAt,
    createdAt: now,
    ...structuredClone(content),
  };
  return {
    status: 'created',
    omittedDrafts,
    edition,
    publications: { nextId: publications.nextId + 1, editions: [...publications.editions, edition] },
  };
}

// Line diff (LCS) between notified and working text.
export function diffLines(oldText, newText) {
  const a = oldText === '' ? [] : oldText.split('\n');
  const b = newText === '' ? [] : newText.split('\n');
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { out.push({ type: 'same', text: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ type: 'removed', text: a[i++] });
    else out.push({ type: 'added', text: b[j++] });
  }
  while (i < a.length) out.push({ type: 'removed', text: a[i++] });
  while (j < b.length) out.push({ type: 'added', text: b[j++] });
  return out;
}

// Compare the working list with a notified edition (matched by resolution id).
export function compareToEdition(dossier, edition) {
  const notified = new Map(edition.items.map((i) => [i.id, i]));
  const seen = new Set();
  // A resolution moved back to draft is off the agenda: it counts as removed from the edition.
  // The group name change is shown once, on the first member of the group that is on the edition.
  const groupShown = new Set();
  const headings = printedHeadings(dossier.resolutions);
  const items = dossier.resolutions.items.filter(isOnAgenda).map((r) => {
    const n = notified.get(r.id) ?? null;
    seen.add(r.id);
    const groupTitle = groupTitleOf(dossier.resolutions, r.groupId);
    const preamble = r.preamble ?? '';
    const working = { title: r.title, text: r.text, rule: r.rule, groupTitle, preamble };
    let groupChanged = false;
    if (n && r.groupId && !groupShown.has(r.groupId)) {
      groupShown.add(r.groupId);
      // Editions made before group names existed have none: nothing to compare.
      groupChanged = n.groupTitle !== undefined && n.groupTitle !== groupTitle;
    }
    // Adding, removing, renaming or moving a heading changes the item it prints above.
    const workingHeadings = headings.get(r.id) ?? [];
    const headingsChanged = !!n && JSON.stringify(n.headings ?? []) !== JSON.stringify(workingHeadings);
    let status = 'added';
    if (n) status = n.title === r.title && n.text === r.text && n.rule === r.rule && (n.preamble ?? '') === preamble && !groupChanged && !headingsChanged ? 'unchanged' : 'modified';
    return {
      id: r.id,
      status,
      notified: n ? { title: n.title, text: n.text, rule: n.rule, label: n.label, groupTitle: n.groupTitle ?? '', preamble: n.preamble ?? '' } : null,
      working,
      titleDiff: n ? diffLines(n.title, r.title) : [],
      textDiff: n ? diffLines(n.text, r.text) : [],
      preambleDiff: n ? diffLines(n.preamble ?? '', preamble) : [],
      groupTitleDiff: groupChanged ? diffLines(n.groupTitle, groupTitle) : [],
      headingsChanged,
      headingsDiff: headingsChanged ? diffLines((n.headings ?? []).join('\n'), workingHeadings.join('\n')) : [],
    };
  });
  const removed = edition.items.filter((i) => !seen.has(i.id)).map((i) => ({ id: i.id, label: i.label, title: i.title }));
  return { items, removed };
}


// Returns { ok, errors (French), publications } with a clean copy of known fields.
export function validatePublications(input) {
  const bad = (msg) => ({ ok: false, errors: [`Publications : ${msg}`] });
  if (!isObj(input) || !Array.isArray(input.editions) || !Number.isInteger(input.nextId) || input.nextId < 1) {
    return bad('structure invalide.');
  }
  const editions = [];
  const ids = new Set();
  for (const e of input.editions) {
    if (!isObj(e) || typeof e.id !== 'string' || ids.has(e.id)) return bad('édition invalide ou en double.');
    ids.add(e.id);
    if (!Number.isInteger(e.number) || e.number < 1) return bad(`numéro de l'édition ${e.id} invalide.`);
    if (typeof e.notifiedAt !== 'string' || !isRealDate(e.notifiedAt)) return bad(`date de notification de l'édition ${e.id} invalide.`);
    if (typeof e.createdAt !== 'string') return bad(`horodatage de l'édition ${e.id} invalide.`);
    if (!isObj(e.header) || !Array.isArray(e.items)) return bad(`contenu de l'édition ${e.id} invalide.`);
    const header = {};
    for (const f of HEADER_FIELDS) {
      const v = e.header[f];
      const yearField = f === 'accountingYear' || f === 'budgetYear';
      if (yearField ? !(v === null || Number.isInteger(v)) : typeof v !== 'string') return bad(`en-tête de l'édition ${e.id} invalide.`);
      header[f] = v;
    }
    const items = [];
    for (const i of e.items) {
      if (!isObj(i) || ['id', 'label', 'title', 'text', 'rule'].some((k) => typeof i[k] !== 'string')
        || !(i.groupId === null || typeof i.groupId === 'string')) {
        return bad(`point invalide dans l'édition ${e.id}.`);
      }
      items.push({ id: i.id, label: i.label, title: i.title, text: i.text, rule: i.rule, groupId: i.groupId,
        ...(typeof i.procedure === 'string' ? { procedure: i.procedure } : {}),
        ...(typeof i.groupTitle === 'string' ? { groupTitle: i.groupTitle } : {}),
        ...(Array.isArray(i.headings) && i.headings.length && i.headings.every((h) => typeof h === 'string') ? { headings: [...i.headings] } : {}),
        ...(typeof i.preamble === 'string' && i.preamble !== '' ? { preamble: i.preamble } : {}) });
    }
    editions.push({ id: e.id, number: e.number, notifiedAt: e.notifiedAt, createdAt: e.createdAt, header, items });
  }
  return { ok: true, errors: [], publications: { nextId: input.nextId, editions } };
}

// State of one resolution relative to a notified edition: 'removed' (notified, now a draft),
// otherwise the item status ('unchanged', 'modified', 'added'). Easy to extend with more states.
export function resolutionEditionState(dossier, edition, resolutionId) {
  const cmp = compareToEdition(dossier, edition);
  if (cmp.removed.some((r) => r.id === resolutionId)) return { state: 'removed', item: null };
  const item = cmp.items.find((i) => i.id === resolutionId) ?? null;
  // Dismissed stays on the agenda but its question was withdrawn: the notified edition is never changed.
  if (dossier.resolutions.items.find((r) => r.id === resolutionId)?.completion === 'dismissed') return { state: 'dismissed', item };
  return { state: item ? item.status : 'unchanged', item };
}
