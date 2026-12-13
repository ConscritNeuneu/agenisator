// Agenda publication: the single notified snapshot. Pure, no DOM, no storage.
// dossier.publications = { notified: null | { notifiedAt, createdAt, header,
//   items:[{ id, label, title, text, rule, groupId, kind, procedure, groupTitle, headings?, preamble? }], header incl. meetingType } }
// The snapshot holds copies only: later working edits or deletions never touch it.
// Publishing again replaces it (the UI asks for confirmation first).
import { buildAgenda, isOnAgenda, draftsOmitted, printedHeadings } from './agenda.js';
import { isObj } from './util.js';
import { groupTitleOf } from './resolutions.js';
import { MEETING_TYPES } from './dossier.js';

export function createEmptyPublications() {
  return { notified: null };
}

const HEADER_FIELDS = ['buildingName', 'buildingAddress', 'date', 'place', 'host', 'openingTime', 'accountingYear', 'budgetYear', 'meetingType'];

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
    // Kind of resolution ('bureau', 'council', ...) or null, frozen for the liasse.
    kind: byId.get(i.id).kind ?? null,
    // The printed procedure line is frozen with the snapshot (key and passerelle wording).
    procedure: i.procedure,
    // The group name printed on the agenda, frozen with the snapshot ('' when none).
    groupTitle: groupTitleOf(dossier.resolutions, byId.get(i.id).groupId),
    // Section headings printed above the item, frozen with the snapshot (absent when none).
    ...(i.headings ? { headings: [...i.headings] } : {}),
    // Optional context; kept out of the snapshot when empty so the snapshot compares equal to an unchanged item.
    ...(byId.get(i.id).preamble ? { preamble: byId.get(i.id).preamble } : {}),
  }));
  return { header, items };
}

const sameContent = (notified, content) => JSON.stringify({ header: notified.header, items: notified.items }) === JSON.stringify(content);

// Returns { status: 'created'|'replaced'|'unchanged'|'needs-confirmation'|'invalid', publications, notified?, error?, omittedDrafts }.
// omittedDrafts lists the drafts left out (a non-blocking nudge for the UI).
// Never mutates its input. Content equal to the notified snapshot changes nothing; replacing an
// existing snapshot needs confirmReplace (the UI asks for it in a modal).
export function publishAgenda(publications, dossier, { notifiedAt, now, confirmReplace = false }) {
  if (typeof notifiedAt !== 'string' || !isRealDate(notifiedAt)) {
    return { status: 'invalid', publications, error: 'Indiquez une date de notification valide avant de publier.' };
  }
  const content = snapshotContent(dossier);
  const omittedDrafts = draftsOmitted(dossier);
  const current = publications.notified;
  if (current && sameContent(current, content)) return { status: 'unchanged', publications, notified: current, omittedDrafts };
  if (current && !confirmReplace) return { status: 'needs-confirmation', publications, omittedDrafts };
  const notified = { notifiedAt, createdAt: now, ...structuredClone(content) };
  return { status: current ? 'replaced' : 'created', omittedDrafts, notified, publications: { notified } };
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

// Compare the working list with the notified snapshot (matched by resolution id).
export function compareToNotified(dossier, snapshot) {
  const notified = new Map(snapshot.items.map((i) => [i.id, i]));
  const seen = new Set();
  // A resolution moved back to draft is off the agenda: it counts as removed from the snapshot.
  // The group name change is shown once, on the first member of the group that is on the snapshot.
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
      groupChanged = n.groupTitle !== groupTitle;
    }
    // Adding, removing, renaming or moving a heading changes the item it prints above.
    const workingHeadings = headings.get(r.id) ?? [];
    const headingsChanged = !!n && JSON.stringify(n.headings ?? []) !== JSON.stringify(workingHeadings);
    let status = 'added';
    if (n) status = n.title === r.title && n.text === r.text && n.rule === r.rule && (n.preamble ?? '') === preamble && !groupChanged && !headingsChanged ? 'unchanged' : 'modified';
    return {
      id: r.id,
      status,
      notified: n ? { title: n.title, text: n.text, rule: n.rule, label: n.label, groupTitle: n.groupTitle, preamble: n.preamble ?? '' } : null,
      working,
      titleDiff: n ? diffLines(n.title, r.title) : [],
      textDiff: n ? diffLines(n.text, r.text) : [],
      preambleDiff: n ? diffLines(n.preamble ?? '', preamble) : [],
      groupTitleDiff: groupChanged ? diffLines(n.groupTitle, groupTitle) : [],
      headingsChanged,
      headingsDiff: headingsChanged ? diffLines((n.headings ?? []).join('\n'), workingHeadings.join('\n')) : [],
    };
  });
  const removed = snapshot.items.filter((i) => !seen.has(i.id)).map((i) => ({ id: i.id, label: i.label, title: i.title }));
  return { items, removed };
}


// Returns { ok, errors (French), publications } with a clean copy of known fields.
// The older shape (several editions) is rejected with an explicit message: no migration.
export function validatePublications(input) {
  const bad = (msg) => ({ ok: false, errors: [`Publications : ${msg}`] });
  if (isObj(input) && (Array.isArray(input.editions) || 'nextId' in input)) {
    return bad("ancien format (plusieurs éditions de l'ordre du jour) non pris en charge. Cette version ne garde qu'un seul ordre du jour notifié : importez une sauvegarde récente ou republiez l'ordre du jour.");
  }
  if (!isObj(input) || !('notified' in input)) return bad('structure invalide.');
  const e = input.notified;
  if (e === null) return { ok: true, errors: [], publications: { notified: null } };
  if (!isObj(e)) return bad("ordre du jour notifié invalide.");
  if (typeof e.notifiedAt !== 'string' || !isRealDate(e.notifiedAt)) return bad("date de notification invalide.");
  if (typeof e.createdAt !== 'string') return bad("horodatage de l'ordre du jour notifié invalide.");
  if (!isObj(e.header) || !Array.isArray(e.items)) return bad("contenu de l'ordre du jour notifié invalide.");
  const header = {};
  for (const f of HEADER_FIELDS) {
    const v = f === 'meetingType' && e.header[f] === undefined ? 'ordinaire' : e.header[f];
    const yearField = f === 'accountingYear' || f === 'budgetYear';
    if (f === 'meetingType' ? !MEETING_TYPES.includes(v) : yearField ? !(v === null || Number.isInteger(v)) : typeof v !== 'string') return bad("en-tête de l'ordre du jour notifié invalide.");
    header[f] = v;
  }
  const items = [];
  for (const i of e.items) {
    if (!isObj(i) || ['id', 'label', 'title', 'text', 'rule', 'procedure', 'groupTitle'].some((k) => typeof i[k] !== 'string')
      || !(i.groupId === null || typeof i.groupId === 'string') || !(i.kind === undefined || i.kind === null || typeof i.kind === 'string')) {
      return bad("point invalide dans l'ordre du jour notifié.");
    }
    items.push({ id: i.id, label: i.label, title: i.title, text: i.text, rule: i.rule, groupId: i.groupId, kind: i.kind ?? null,
      procedure: i.procedure, groupTitle: i.groupTitle,
      ...(Array.isArray(i.headings) && i.headings.length && i.headings.every((h) => typeof h === 'string') ? { headings: [...i.headings] } : {}),
      ...(typeof i.preamble === 'string' && i.preamble !== '' ? { preamble: i.preamble } : {}) });
  }
  return { ok: true, errors: [], publications: { notified: { notifiedAt: e.notifiedAt, createdAt: e.createdAt, header, items } } };
}

// State of one resolution relative to the notified snapshot: 'removed' (notified, now a draft),
// otherwise the item status ('unchanged', 'modified', 'added'). Easy to extend with more states.
export function resolutionNotifiedState(dossier, snapshot, resolutionId) {
  const cmp = compareToNotified(dossier, snapshot);
  if (cmp.removed.some((r) => r.id === resolutionId)) return { state: 'removed', item: null };
  const item = cmp.items.find((i) => i.id === resolutionId) ?? null;
  // Dismissed stays on the agenda but its question was withdrawn: the notified snapshot is never changed.
  if (dossier.resolutions.items.find((r) => r.id === resolutionId)?.completion === 'dismissed') return { state: 'dismissed', item };
  return { state: item ? item.status : 'unchanged', item };
}
