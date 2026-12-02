// Opening attendance and mandates. Pure: no DOM, no storage.
// Shape: { blankProxyAllocator, entries: { [holderId]: { status, proxy, flags } },
//          acknowledgments: { [warningKey]: { disposition, explanation } } }
// A holder with no entry counts as absent. Exactly one channel per holder.
export const STATUSES = ['present', 'absent', 'represented'];
export const DISPOSITIONS = ['retained', 'set-aside'];
const FLAGS = ['ineligible', 'subdelegated', 'unusual'];
const MAX_MANDATES = 3;

export function createEmptyAttendance() {
  return { blankProxyAllocator: '', entries: {}, acknowledgments: {} };
}

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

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
  const acknowledgments = {};
  for (const [k, a] of Object.entries(input.acknowledgments)) {
    if (!isObj(a) || !DISPOSITIONS.includes(a.disposition) || typeof a.explanation !== 'string' || a.explanation.trim() === '') {
      errors.push(`Présences : confirmation invalide « ${k} ».`); continue;
    }
    acknowledgments[k] = { disposition: a.disposition, explanation: a.explanation };
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], attendance: { blankProxyAllocator: input.blankProxyAllocator, entries, acknowledgments } };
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
