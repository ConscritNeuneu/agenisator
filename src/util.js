// Small helpers shared by the pure modules. No DOM, no storage.

export const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export const pad = (n) => String(n).padStart(2, '0');
// "HH:MM" clock time of a Date, as shown on ballots and events.
export const clock = (now) => `${pad(now.getHours())}:${pad(now.getMinutes())}`;

// True for a real calendar date written "YYYY-MM-DD" (rejects 2026-02-31 and other shapes).
export function isRealDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// Today as "YYYY-MM-DD" in local time.
export const todayIso = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

// The three choices a participant can cast on a ballot.
export const CHOICES = Object.freeze(['pour', 'contre', 'abstention']);

// French date and time entry. Storage stays ISO ("YYYY-MM-DD", "HH:MM"); these helpers
// convert to and from what the operator types, whatever the browser locale.
// Each parser returns { ok: true, iso } (iso is '' for an empty entry) or { ok: false }.
export function parseFrDate(text) {
  const t = String(text ?? '').trim();
  if (t === '') return { ok: true, iso: '' };
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!m) return { ok: false };
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return { ok: false };
  return { ok: true, iso: `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}` };
}

export function formatFrDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return m && parseFrDate(`${Number(m[3])}/${Number(m[2])}/${m[1]}`).ok ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

// Accepts 19:42, 9:05, 19h42, 19h, 1942.
export function parseFrTime(text) {
  const t = String(text ?? '').trim();
  if (t === '') return { ok: true, iso: '' };
  const m = /^(\d{1,2})[:hH](\d{2})$/.exec(t) || /^(\d{1,2})[hH]()$/.exec(t) || /^(\d{2})(\d{2})$/.exec(t);
  if (!m) return { ok: false };
  const [h, min] = [Number(m[1]), m[2] === '' ? 0 : Number(m[2])];
  if (h > 23 || min > 59) return { ok: false };
  return { ok: true, iso: `${pad(h)}:${pad(min)}` };
}

export function formatFrTime(iso) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(iso ?? ''));
  return m && parseFrTime(iso).ok ? iso : '';
}
