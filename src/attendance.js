// Opening attendance and mandates. Pure: no DOM, no storage.
// Shape: { blankProxyAllocator, entries: { [holderId]: { status, proxy, flags } },
//          acknowledgments: { [warningKey]: { disposition, explanation } },
//          events: [{ id:'a<n>', kind, subject, time, beforeResolutionId, note, changes:[{holderId,before,after}], participating }],
//          nextEventId }
// entries is the CURRENT attendance; events are the ordered history of arrivals, departures and
// proxy changes. beforeResolutionId = the resolution the event is placed before in the agenda (null = at the end).
// Older dossiers stored afterBallots (a ballot count); migrateEventAnchors replaces it when a dossier is loaded.
// A holder with no entry counts as absent. Exactly one channel per holder.
import { isObj } from './util.js';
export const STATUSES = ['present', 'absent', 'represented'];
export const DISPOSITIONS = ['retained', 'set-aside'];
const FLAGS = ['ineligible', 'subdelegated', 'unusual'];
const MAX_MANDATES = 3;

export function createEmptyAttendance() {
  return { blankProxyAllocator: '', entries: {}, acknowledgments: {}, events: [], nextEventId: 1 };
}


function normalizeEntry(e) {
  const status = e.status;
  const flags = {};
  for (const f of FLAGS) flags[f] = Boolean(e.flags && e.flags[f]);
  if (status !== 'represented') return { status, proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } };
  const p = e.proxy;
  let proxy = null;
  if (p && p.type === 'holder') proxy = { type: 'holder', holderId: p.holderId };
  else if (p && p.type === 'external') proxy = { type: 'external', name: typeof p.name === 'string' ? p.name.trim() : p.name };
  return { status, proxy, flags };
}

// A represented holder only votes through a proxy that is actually recorded.
export function hasEffectiveProxy(entry) {
  const p = entry?.status === 'represented' ? entry.proxy : null;
  return Boolean(p) && (p.type === 'holder' || (typeof p.name === 'string' && p.name.trim() !== ''));
}

// Returns a new attendance. Changing any mandate drops acknowledgements: they must be re-confirmed.
export function setEntry(attendance, holderId, entry) {
  const next = structuredClone(attendance);
  next.entries[holderId] = normalizeEntry(entry);
  next.acknowledgments = {};
  return next;
}

export function setBlankProxyAllocator(attendance, text) {
  return { ...structuredClone(attendance), blankProxyAllocator: text };
}

const proxyId = (p) => (p.type === 'holder' ? `h:${p.holderId}` : `x:${p.name}`);

// Unknown or invalid data returns {ok:false, errors}; otherwise a clean copy.
export function validateAttendance(input, register) {
  const errors = [];
  if (!isObj(input)) return { ok: false, errors: ['Présences : objet attendu.'] };
  if (typeof input.blankProxyAllocator !== 'string') errors.push('Présences : l\'auteur de l\'attribution des pouvoirs en blanc doit être du texte.');
  if (!isObj(input.entries)) errors.push('Présences : liste des présences invalide.');
  if (!isObj(input.acknowledgments)) errors.push('Présences : liste des confirmations invalide.');
  if (errors.length) return { ok: false, errors };
  const ids = new Set(register.holders.map((h) => h.id));
  const entries = {};
  for (const [id, e] of Object.entries(input.entries)) {
    if (!ids.has(id)) { errors.push(`Présences : copropriétaire inconnu « ${id} ».`); continue; }
    if (!isObj(e) || !STATUSES.includes(e.status)) { errors.push(`Présences : statut invalide pour ${id}.`); continue; }
    const n = normalizeEntry(e);
    if (e.status !== 'represented' && e.proxy != null) errors.push(`Présences : ${id} ne peut avoir de mandataire que s'il est représenté.`);
    if (n.status === 'represented') {
      // A represented holder without a proxy yet is allowed (draft); mandateWarnings prompts for it.
      if (!n.proxy) { /* incomplete */ } else if (n.proxy.type === 'holder' && !ids.has(n.proxy.holderId)) errors.push(`Présences : mandataire inconnu pour ${id}.`);
      else if (n.proxy.type === 'holder' && n.proxy.holderId === id) errors.push(`Présences : ${id} ne peut pas être son propre mandataire.`);
      else if (n.proxy.type === 'external' && typeof n.proxy.name !== 'string') errors.push(`Présences : nom du mandataire externe invalide pour ${id}.`);
    }
    entries[id] = n;
  }
  const ev = validateEvents(input.events, input.nextEventId, ids);
  errors.push(...ev.errors);
  const acknowledgments = {};
  for (const [k, a] of Object.entries(input.acknowledgments)) {
    if (!isObj(a) || !DISPOSITIONS.includes(a.disposition) || typeof a.explanation !== 'string' || a.explanation.trim() === '') {
      errors.push(`Présences : confirmation invalide « ${k} ».`); continue;
    }
    acknowledgments[k] = { disposition: a.disposition, explanation: a.explanation };
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], attendance: { blankProxyAllocator: input.blankProxyAllocator, entries, acknowledgments, events: ev.events, nextEventId: ev.nextEventId } };
}

// ---- Events: arrivals, departures and proxy changes during the meeting.

export const EVENT_KINDS = ['arrival', 'departure', 'proxy-change'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ABSENT = () => ({ status: 'absent', proxy: null, flags: { ineligible: false, subdelegated: false, unusual: false } });
const sameEntry = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const currentEntry = (attendance, id) => normalizeEntry(attendance.entries[id] ?? ABSENT());

function validateEvents(events, nextEventId, ids) {
  if (events === undefined) return { errors: [], events: [], nextEventId: 1 }; // older backups
  const errors = [];
  if (!Array.isArray(events) || !Number.isInteger(nextEventId) || nextEventId < 1) {
    return { errors: ['Présences : liste des événements invalide.'], events: [], nextEventId: 1 };
  }
  const out = [];
  const seen = new Set();
  let maxN = 0;
  const entryOk = (e) => isObj(e) && STATUSES.includes(e.status) && (e.status === 'represented' || e.proxy == null)
    && (e.proxy == null || (e.proxy.type === 'holder' && ids.has(e.proxy.holderId)) || (e.proxy.type === 'external' && typeof e.proxy.name === 'string'));
  events.forEach((e, i) => {
    const bad = (m) => errors.push(`Présences : événement ${i + 1} : ${m}`);
    if (!isObj(e)) return bad('objet attendu.');
    const m = typeof e.id === 'string' ? /^a([1-9]\d*)$/.exec(e.id) : null;
    if (!m || seen.has(e.id)) return bad('identifiant invalide ou en double.');
    seen.add(e.id); maxN = Math.max(maxN, Number(m[1]));
    if (!EVENT_KINDS.includes(e.kind)) return bad('type invalide.');
    if (typeof e.time !== 'string' || !TIME_RE.test(e.time)) return bad('heure invalide.');
    const legacy = e.beforeResolutionId === undefined;
    if (legacy ? !Number.isInteger(e.afterBallots) || e.afterBallots < 0 : !(e.beforeResolutionId === null || typeof e.beforeResolutionId === 'string')) return bad('position invalide.');
    if (typeof e.note !== 'string') return bad('note invalide.');
    const s = e.subject;
    if (!isObj(s) || !((s.type === 'holder' && ids.has(s.holderId)) || (s.type === 'external' && typeof s.name === 'string'))) return bad('personne concernée invalide.');
    if (!Array.isArray(e.changes) || e.changes.length === 0) return bad('aucun changement.');
    for (const c of e.changes) {
      if (!isObj(c) || !ids.has(c.holderId) || !entryOk(c.before) || !entryOk(c.after)) return bad('changement invalide.');
    }
    const p = e.participating;
    if (!isObj(p) || typeof p.key !== 'string' || !Number.isInteger(p.count) || !Number.isSafeInteger(p.weight)) return bad('totaux invalides.');
    out.push({
      id: e.id, kind: e.kind, subject: structuredClone(s), time: e.time, note: e.note,
      ...(legacy ? { afterBallots: e.afterBallots } : { beforeResolutionId: e.beforeResolutionId }),
      changes: e.changes.map((c) => ({ holderId: c.holderId, before: normalizeEntry(c.before), after: normalizeEntry(c.after) })),
      participating: { key: p.key, count: p.count, weight: p.weight },
    });
  });
  if (nextEventId <= maxN) errors.push('Présences : le compteur d\'événements est incohérent.');
  return { errors, events: out, nextEventId };
}

// People who can be the subject of an event of this kind, given the attendance now (opening + events so far).
// Returns [{type:'holder', holderId, name} | {type:'external', name}].
export function eventSubjects(attendance, register, kind) {
  const holders = (statuses) => register.holders
    .filter((h) => statuses.includes(currentEntry(attendance, h.id).status))
    .map((h) => ({ type: 'holder', holderId: h.id, name: h.name }));
  if (kind === 'arrival') return holders(['absent', 'represented']);
  if (kind === 'proxy-change') return holders(['represented']);
  if (kind !== 'departure') return [];
  const names = new Set();
  for (const e of Object.values(attendance.entries)) {
    if (e.status === 'represented' && e.proxy?.type === 'external' && e.proxy.name) names.add(e.proxy.name);
  }
  return [...holders(['present']), ...[...names].map((name) => ({ type: 'external', name }))];
}

// Proposed new channels for confirmation: [{holderId, reason, after}]. The secretary may change any of them.
export function proposeEventChanges(attendance, register, { kind, subject }) {
  const out = [];
  const add = (holderId, reason, after) => out.push({ holderId, reason, after });
  const mandantsOf = (match) => Object.entries(attendance.entries)
    .filter(([, e]) => e.status === 'represented' && e.proxy && match(e.proxy)).map(([id]) => id);
  if (kind === 'proxy-change') {
    if (subject.type === 'holder') add(subject.holderId, 'Nouveau mandataire à indiquer.', { status: 'represented', proxy: null });
  } else if (kind === 'arrival') {
    if (subject.type === 'holder') add(subject.holderId, 'Participe désormais en personne.', { status: 'present', proxy: null });
  } else if (kind === 'departure') {
    if (subject.type === 'holder') {
      add(subject.holderId, 'N\'est plus présent en séance.', { status: 'absent', proxy: null });
      for (const id of mandantsOf((p) => p.type === 'holder' && p.holderId === subject.holderId)) {
        add(id, `Son mandataire ${nameOf(register, subject.holderId)} est parti : le mandat n'est plus effectif.`, { status: 'absent', proxy: null });
      }
    } else {
      for (const id of mandantsOf((p) => p.type === 'external' && p.name === subject.name)) {
        add(id, `Son mandataire ${subject.name} est parti : le mandat n'est plus effectif.`, { status: 'absent', proxy: null });
      }
    }
  }
  return out;
}

// Confirms an event: changes = [{holderId, after:{status, proxy, flags?}}]. Returns {ok, attendance} or {ok:false, error}.
// Changes that leave the channel as it is are ignored. Acknowledgements are dropped (mandates changed).
export function recordAttendanceEvent(attendance, register, { kind, subject, time, beforeResolutionId = null, note = '', changes }) {
  const ids = new Set(register.holders.map((h) => h.id));
  if (!EVENT_KINDS.includes(kind)) return { ok: false, error: 'Type d\'événement inconnu.' };
  if (typeof time !== 'string' || !TIME_RE.test(time)) return { ok: false, error: 'Heure invalide (HH:MM).' };
  if (!isObj(subject) || !((subject.type === 'holder' && ids.has(subject.holderId)) || (subject.type === 'external' && typeof subject.name === 'string' && subject.name.trim()))) {
    return { ok: false, error: 'Personne concernée inconnue.' };
  }
  if (kind === 'arrival' && subject.type === 'holder' && currentEntry(attendance, subject.holderId).status === 'present') {
    return { ok: false, error: 'Ce copropriétaire est déjà présent.' };
  }
  const real = [];
  for (const c of changes ?? []) {
    if (!ids.has(c.holderId)) return { ok: false, error: `Copropriétaire inconnu « ${c.holderId} ».` };
    const after = normalizeEntry(c.after);
    if (!STATUSES.includes(after.status)) return { ok: false, error: 'Statut invalide.' };
    if (after.proxy?.type === 'holder' && (!ids.has(after.proxy.holderId) || after.proxy.holderId === c.holderId)) return { ok: false, error: 'Mandataire invalide.' };
    const before = currentEntry(attendance, c.holderId);
    if (!sameEntry(before, after)) real.push({ holderId: c.holderId, before, after });
  }
  if (real.length === 0) return { ok: false, error: 'Aucun changement de présence à enregistrer.' };
  let next = structuredClone(attendance);
  for (const c of real) next = setEntry(next, c.holderId, c.after);
  const t = openingTotals(next, register).participating;
  const key = register.keys[0] ?? '';
  const id = `a${next.nextEventId}`;
  next.nextEventId += 1;
  next.events.push({
    id, kind, subject: structuredClone(subject), time, beforeResolutionId, note, changes: real,
    participating: { key, count: t.count, weight: key ? t.weights[key] : 0 },
  });
  return { ok: true, attendance: next };
}

// Attendance as it was at opening: current entries with the events undone, latest first.
export function openingEntries(attendance) {
  const entries = structuredClone(attendance.entries);
  for (const e of [...attendance.events].reverse()) {
    for (const c of e.changes) {
      if (c.before.status === 'absent') delete entries[c.holderId]; else entries[c.holderId] = structuredClone(c.before);
    }
  }
  return entries;
}

function stateLabel(entry, register) {
  if (entry.status === 'present') return 'présent';
  if (entry.status === 'absent') return 'absent';
  if (!entry.proxy) return 'représenté (mandataire non indiqué)';
  return `représenté par ${entry.proxy.type === 'holder' ? nameOf(register, entry.proxy.holderId) : entry.proxy.name}`;
}

// French text of an event for the PV and the event list: {headline, lines}.
export function describeEvent(event, register) {
  const who = event.subject.type === 'holder' ? nameOf(register, event.subject.holderId) : event.subject.name;
  const headline = {
    arrival: `Arrivée de ${who} à ${event.time.replace(':', ' h ')}`,
    departure: event.subject.type === 'holder' ? `Départ de ${who} à ${event.time.replace(':', ' h ')}` : `Départ du mandataire ${who} à ${event.time.replace(':', ' h ')}`,
    'proxy-change': `Changement de mandataire pour ${who} à ${event.time.replace(':', ' h ')}`,
  }[event.kind];
  const lines = event.changes.map((c) => `${nameOf(register, c.holderId)} : ${stateLabel(c.before, register)} → ${stateLabel(c.after, register)}`);
  const p = event.participating;
  lines.push(`Participants après cet événement : ${p.count} copropriétaire(s)${p.key ? `, ${p.weight} tantièmes (${p.key})` : ''}.`);
  if (event.note) lines.push(event.note);
  return { headline, lines };
}

function nameOf(register, id) {
  const h = register.holders.find((x) => x.id === id);
  return h ? h.name : id;
}

// Prompts only: nothing here blocks the secretary.
export function mandateWarnings(attendance, register) {
  const key = register.keys[0];
  const weight = (id) => register.holders.find((h) => h.id === id)?.weights[key] ?? 0;
  const total = register.holders.reduce((s, h) => s + (h.weights[key] ?? 0), 0);
  const out = [];
  const add = (code, k, message) => {
    const ack = attendance.acknowledgments[k];
    out.push({ code, key: k, message, acknowledged: Boolean(ack), disposition: ack?.disposition ?? null, explanation: ack?.explanation ?? '' });
  };
  const byProxy = new Map();
  for (const [id, e] of Object.entries(attendance.entries)) {
    if (e.status !== 'represented') continue;
    if (!e.proxy || (e.proxy.type === 'external' && e.proxy.name === '')) { add('proxy-missing', `proxy-missing:${id}`, `${nameOf(register, id)} est représenté mais le mandataire n'est pas indiqué.`); continue; }
    const pid = proxyId(e.proxy);
    if (!byProxy.has(pid)) byProxy.set(pid, { proxy: e.proxy, mandants: [] });
    byProxy.get(pid).mandants.push(id);
    if (e.proxy.type === 'holder') {
      const status = attendance.entries[e.proxy.holderId]?.status ?? 'absent';
      if (status !== 'present') add('proxy-not-present', `proxy-not-present:${id}`, `${nameOf(register, id)} : le mandataire ${nameOf(register, e.proxy.holderId)} n'est pas présent en personne.`);
    }
    if (e.flags.ineligible) add('ineligible-proxy', `ineligible-proxy:${id}`, `${nameOf(register, id)} : mandataire signalé comme inéligible (art. 22 de la loi du 10 juillet 1965).`);
    if (e.flags.subdelegated) add('subdelegation', `subdelegation:${id}`, `${nameOf(register, id)} : substitution de mandataire à vérifier.`);
    if (e.flags.unusual) add('unusual-mandate', `unusual-mandate:${id}`, `${nameOf(register, id)} : mandat inhabituel à vérifier.`);
  }
  for (const [pid, { proxy, mandants }] of byProxy) {
    if (mandants.length <= MAX_MANDATES) continue;
    const delegated = mandants.reduce((s, id) => s + weight(id), 0);
    const own = proxy.type === 'holder' ? weight(proxy.holderId) : 0;
    // Exception: delegated voices plus the proxy's own stay within 10 % of all voices.
    if ((delegated + own) * 10 <= total) continue;
    const who = proxy.type === 'holder' ? nameOf(register, proxy.holderId) : proxy.name;
    add('mandate-limit', `mandate-limit:${pid}`, `${who} détient ${mandants.length} mandats (limite usuelle : ${MAX_MANDATES}) ; ${delegated + own} voix mandats et droits propres sur ${total} dépassent 10 % (${key}).`);
  }
  return out;
}

export function acknowledgeWarning(attendance, warningKey, { disposition, explanation }) {
  if (!DISPOSITIONS.includes(disposition)) return { ok: false, error: 'Décision invalide.' };
  if (typeof explanation !== 'string' || explanation.trim() === '') return { ok: false, error: 'Une explication est requise.' };
  const next = structuredClone(attendance);
  next.acknowledgments[warningKey] = { disposition, explanation };
  return { ok: true, attendance: next };
}

export function openingTotals(attendance, register) {
  const zero = () => ({ count: 0, weights: Object.fromEntries(register.keys.map((k) => [k, 0])) });
  const t = { present: zero(), represented: zero(), absent: zero(), participating: zero(), total: zero() };
  const add = (b, h) => { b.count += 1; for (const k of register.keys) b.weights[k] += h.weights[k]; };
  for (const h of register.holders) {
    const status = attendance.entries[h.id]?.status ?? 'absent';
    add(t[status], h);
    add(t.total, h);
    if (status !== 'absent') add(t.participating, h);
  }
  return t;
}

// ---- Placement of events in the agenda.

// Index of the resolution an event is placed before; items.length = at the end (also for an unknown id).
export function eventAnchorIndex(event, items) {
  if (event.beforeResolutionId == null) return items.length;
  const i = items.findIndex((r) => r.id === event.beforeResolutionId);
  return i < 0 ? items.length : i;
}

// Attendance entries in force at a vote on a resolution: the opening attendance plus the events placed
// before that resolution, in recorded order. extraSlots = 1 also takes the events placed just before the
// next resolution (a second round follows its first round immediately, with any event entered between them).
// Unknown resolution: the current entries. Recorded ballots keep their own snapshot, so nothing here rewrites them.
export function entriesAtResolution(attendance, items, resolutionId, { extraSlots = 0 } = {}) {
  const index = items.findIndex((r) => r.id === resolutionId);
  if (index < 0) return attendance.entries;
  const entries = openingEntries(attendance);
  for (const e of attendance.events) {
    if (eventAnchorIndex(e, items) > index + extraSlots) continue;
    for (const c of e.changes) entries[c.holderId] = structuredClone(c.after);
  }
  return entries;
}

// Dossiers with afterBallots: the event goes before the resolution of the (afterBallots + 1)-th recorded ballot.
// When that ballot belongs to the same resolution as the previous one (an event between two rounds), the event
// goes before the next different resolution in ballot order; null (at the end) when there is none.
export function migrateEventAnchors(attendance, ballotItems) {
  if (!attendance.events.some((e) => e.afterBallots !== undefined)) return attendance;
  const sorted = [...ballotItems].sort((a, b) => a.position - b.position);
  const events = attendance.events.map((e) => {
    if (e.afterBallots === undefined) return e;
    const { afterBallots, ...rest } = e;
    let k = afterBallots;
    const previous = k > 0 ? sorted[k - 1] : null;
    while (sorted[k] && previous && sorted[k].resolutionId === previous.resolutionId) k += 1;
    return { ...rest, beforeResolutionId: sorted[k]?.resolutionId ?? null };
  });
  return { ...attendance, events };
}

// When resolutions are deleted, their events move before the next remaining resolution (or to the end).
export function reanchorEvents(attendance, oldItems, newItems) {
  const kept = new Set(newItems.map((r) => r.id));
  let changed = false;
  const events = attendance.events.map((e) => {
    if (e.beforeResolutionId == null || kept.has(e.beforeResolutionId)) return e;
    changed = true;
    const from = oldItems.findIndex((r) => r.id === e.beforeResolutionId);
    const next = from < 0 ? null : oldItems.slice(from + 1).find((r) => kept.has(r.id));
    return { ...e, beforeResolutionId: next ? next.id : null };
  });
  return changed ? { ...attendance, events } : attendance;
}

function replayParticipation(attendance, register) {
  const entries = openingEntries(attendance);
  const key = register.keys[0] ?? '';
  return attendance.events.map((e) => {
    for (const c of e.changes) entries[c.holderId] = structuredClone(c.after);
    const t = openingTotals({ entries }, register).participating;
    return { ...e, participating: { key, count: t.count, weight: key ? t.weights[key] : 0 } };
  });
}

// Edit the time and the note of an event; its placement and changes stay.
export function updateEvent(attendance, eventId, { time, note }) {
  const i = attendance.events.findIndex((e) => e.id === eventId);
  if (i < 0) return { ok: false, error: 'Événement introuvable.' };
  if (typeof time !== 'string' || !TIME_RE.test(time)) return { ok: false, error: 'Heure invalide (HH:MM).' };
  const next = structuredClone(attendance);
  next.events[i] = { ...next.events[i], time, note: typeof note === 'string' ? note : '' };
  return { ok: true, attendance: next };
}

export const MOVE_SAME_HOLDER_ERROR = 'Cet événement concerne un copropriétaire également visé par l\'événement voisin ; supprimez et recréez-les dans l\'ordre voulu.';

// Move an event one step up or down the agenda (direction -1 / +1). Within a slot (same beforeResolutionId) it
// swaps with its neighbour; at the edge of its slot it crosses the neighbouring resolution into the end
// (up) or the start (down) of the adjacent slot. The events array is kept in agenda order. Time is unchanged.
// register (optional) refreshes the participation counts stored on events after a swap.
// Returns { ok, attendance, crossed } (crossed = id of the resolution crossed, if any) or { ok: false, error }.
export function moveEvent(attendance, eventId, direction, items, register = null) {
  const events = attendance.events;
  const i = events.findIndex((e) => e.id === eventId);
  if (i < 0) return { ok: false, error: 'Événement introuvable.' };
  if (direction !== -1 && direction !== 1) return { ok: false, error: 'Direction invalide.' };
  const slot = eventAnchorIndex(events[i], items);
  const neighbour = events[i + direction];
  if (neighbour && eventAnchorIndex(neighbour, items) === slot) {
    const mine = new Set(events[i].changes.map((c) => c.holderId));
    if (neighbour.changes.some((c) => mine.has(c.holderId))) return { ok: false, error: MOVE_SAME_HOLDER_ERROR };
    const next = structuredClone(attendance);
    [next.events[i], next.events[i + direction]] = [next.events[i + direction], next.events[i]];
    return { ok: true, attendance: register ? { ...next, events: replayParticipation(next, register) } : next };
  }
  const target = slot + direction;
  if (target < 0 || target > items.length) return { ok: false, error: direction < 0 ? 'Cet événement est déjà en haut de la liste.' : 'Cet événement est déjà en bas de la liste.' };
  const next = structuredClone(attendance);
  next.events[i].beforeResolutionId = target === items.length ? null : items[target].id;
  return { ok: true, attendance: next, crossed: items[direction < 0 ? slot - 1 : slot].id };
}

// An event can be deleted only if no later event touches the same holders (its changes are then undone).
export function canDeleteEvent(attendance, eventId) {
  const i = attendance.events.findIndex((e) => e.id === eventId);
  if (i < 0) return false;
  const mine = new Set(attendance.events[i].changes.map((c) => c.holderId));
  return !attendance.events.slice(i + 1).some((e) => e.changes.some((c) => mine.has(c.holderId)));
}

export function deleteEvent(attendance, eventId, register) {
  if (!canDeleteEvent(attendance, eventId)) {
    return { ok: false, error: 'Cet événement ne peut pas être supprimé : un événement plus récent concerne les mêmes copropriétaires. Supprimez d\'abord celui-là.' };
  }
  const event = attendance.events.find((e) => e.id === eventId);
  let next = structuredClone(attendance);
  for (const c of event.changes) {
    if (c.before.status === 'absent') delete next.entries[c.holderId]; else next.entries[c.holderId] = structuredClone(c.before);
  }
  next.acknowledgments = {};
  next.events = next.events.filter((e) => e.id !== eventId);
  next = { ...next, events: replayParticipation(next, register) };
  return { ok: true, attendance: next };
}
