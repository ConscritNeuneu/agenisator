// Notification table data (ticket 116, spec 111): per-holder notification date and formal override.
// A memento for the syndic: no deadline check, no warning. Pure: no DOM, no storage.
import { isObj } from './util.js';

function isRealDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export const createEmptyNotifications = () => ({});

// Missing `notifications` (older data) reads as empty. Unknown holder ids are rejected, as for attendance.
export function validateNotifications(input, register) {
  if (input === undefined) return { ok: true, errors: [], notifications: createEmptyNotifications() };
  if (!isObj(input)) return { ok: false, errors: ['Notifications : les données de notification sont invalides.'], notifications: null };
  const ids = new Set(register.holders.map((h) => h.id));
  const errors = [];
  const notifications = {};
  for (const [id, e] of Object.entries(input)) {
    if (!ids.has(id)) { errors.push(`Notifications : copropriétaire inconnu « ${id} ».`); continue; }
    if (!isObj(e)) { errors.push(`Notifications : l'entrée de ${id} est invalide.`); continue; }
    const on = e.notifiedOn ?? null;
    if (on !== null && (typeof on !== 'string' || !isRealDate(on))) { errors.push(`Notifications : la date de notification de ${id} doit être une date réelle au format AAAA-MM-JJ ou vide.`); continue; }
    if (e.forceFormal !== undefined && typeof e.forceFormal !== 'boolean') { errors.push(`Notifications : l'indicateur « notification formelle » de ${id} doit être vrai ou faux.`); continue; }
    notifications[id] = { notifiedOn: on, forceFormal: e.forceFormal === true };
  }
  return errors.length ? { ok: false, errors, notifications: null } : { ok: true, errors: [], notifications };
}

// An entry with no date and no override is the same as no entry.
function put(notifications, id, patch) {
  const cur = notifications[id] ?? { notifiedOn: null, forceFormal: false };
  const entry = { ...cur, ...patch };
  const next = { ...notifications };
  if (entry.notifiedOn === null && !entry.forceFormal) delete next[id]; else next[id] = entry;
  return next;
}

// iso: ISO date or null (cleared).
export const setNotifiedOn = (notifications, id, iso) => put(notifications, id, { notifiedOn: iso || null });
export const setForceFormal = (notifications, id, on) => put(notifications, id, { forceFormal: Boolean(on) });

// First print: fills the empty dates of the printed holders, keeps the others. Same object when nothing changes.
export function stampPrintDate(notifications, ids, today) {
  let next = notifications;
  for (const id of ids) if (!(next[id]?.notifiedOn)) next = put(next, id, { notifiedOn: today });
  return next;
}
