// Editing the voting register by hand before notification. Pure, no DOM, no storage.
// Rows are plain strings as typed in the modal; tantièmes keys (columns) are never changed here.
import { DEFAULT_CHANNEL, DEFAULT_GRAMMATICAL_FORM, GENERAL_KEY, GRAMMATICAL_FORMS, MAX_WEIGHT, validateRegister } from './register.js';

export function draftRows(register) {
  return register.holders.map((h) => ({
    id: h.id, name: h.name, grammaticalForm: h.grammaticalForm ?? DEFAULT_GRAMMATICAL_FORM, lots: h.lots.join(','), mailName: h.mailName ?? '', address: h.address ?? '',
    email: h.email ?? '', notificationChannel: h.notificationChannel ?? DEFAULT_CHANNEL, choiceDate: h.choiceDate ?? '', comment: h.comment ?? '',
    weights: Object.fromEntries(register.keys.map((k) => [k, String(h.weights[k])])),
  }));
}

export function emptyRow(keys) {
  return { id: null, name: '', grammaticalForm: DEFAULT_GRAMMATICAL_FORM, lots: '', mailName: '', address: '', email: '', notificationChannel: DEFAULT_CHANNEL, choiceDate: '', comment: '', weights: Object.fromEntries(keys.map((k) => [k, '0'])) };
}

// Total per key of the typed rows; weights that are not valid integers count as 0.
export function editTotals(keys, rows) {
  const totals = {};
  for (const k of keys) {
    totals[k] = rows.reduce((s, r) => {
      const raw = String(r.weights?.[k] ?? '').trim();
      return s + (/^\d+$/.test(raw) && Number(raw) <= MAX_WEIGHT ? Number(raw) : 0);
    }, 0);
  }
  return totals;
}

// Every holder id that appears anywhere in the dossier, so a new id is never one used before.
export function usedHolderNumbers(dossier, rows) {
  let max = 0;
  const scan = (text) => { for (const m of text.matchAll(/(?<![\w])h(\d+)(?![\w])/g)) max = Math.max(max, Number(m[1])); };
  scan(JSON.stringify(dossier));
  for (const r of rows) if (typeof r.id === 'string') scan(r.id);
  return max;
}

const ballotsMention = (dossier, id) => JSON.stringify(dossier.ballots?.items ?? []).includes(`"holderId":"${id}"`);

// Same rules as the CSV import. Returns { ok:true, register, removedIds } or { ok:false, errors }.
export function validateRegisterEdit(dossier, rows) {
  const current = dossier.register;
  const keys = current.keys;
  const errors = [];
  const lotOwner = new Map();
  const known = new Map(current.holders.map((h) => [h.id, h]));
  const kept = [];
  let next = usedHolderNumbers(dossier, rows);
  const holders = [];
  rows.forEach((row, i) => {
    const n = i + 1;
    const err = (m) => errors.push(`Ligne ${n} : ${m}`);
    const name = String(row.name ?? '').trim();
    if (name === '') err('nom du copropriétaire manquant.');
    const lotsRaw = String(row.lots ?? '');
    const lots = lotsRaw.split(',').map((l) => l.trim());
    if (lotsRaw.trim() === '' || lots.some((l) => l === '')) {
      err('numéro de lot manquant.');
    } else {
      const own = new Set();
      for (const lot of lots) {
        if (own.has(lot)) { err(`le lot ${lot} est répété dans la même ligne.`); continue; }
        own.add(lot);
        if (lotOwner.has(lot)) err(`le lot ${lot} est déjà attribué à la ligne ${lotOwner.get(lot)}.`);
        else lotOwner.set(lot, n);
      }
    }
    const weights = {};
    for (const k of keys) {
      const raw = String(row.weights?.[k] ?? '').trim();
      if (!/^\d+$/.test(raw)) err(`tantièmes « ${k} » invalides : « ${raw} » (entier positif ou nul attendu).`);
      else if (!Number.isSafeInteger(Number(raw)) || Number(raw) > MAX_WEIGHT) err(`tantièmes « ${k} » hors limites : « ${raw} » (maximum ${MAX_WEIGHT}).`);
      else weights[k] = Number(raw);
    }
    const existing = typeof row.id === 'string' && known.has(row.id) && !kept.includes(row.id);
    if (existing) kept.push(row.id);
    const id = existing ? row.id : `h${++next}`;
    const address = String(row.address ?? '').split('\n').map((l) => l.trim()).filter((l) => l !== '').join('\n');
    const grammaticalForm = row.grammaticalForm ?? DEFAULT_GRAMMATICAL_FORM;
    if (!GRAMMATICAL_FORMS.includes(grammaticalForm)) err(`forme grammaticale invalide (valeurs permises : ${GRAMMATICAL_FORMS.join(', ')}).`);
    const mailName = String(row.mailName ?? '').trim();
    holders.push({ id, name, grammaticalForm, lots: lots.slice(), mailName, address, email: String(row.email ?? '').trim(),
      notificationChannel: row.notificationChannel ?? DEFAULT_CHANNEL, choiceDate: row.choiceDate ?? '', comment: String(row.comment ?? '').trim(), weights });
  });
  const removedIds = current.holders.filter((h) => !kept.includes(h.id)).map((h) => h.id);
  for (const id of removedIds) {
    if (ballotsMention(dossier, id)) errors.push(`${known.get(id).name} apparaît dans un ou plusieurs scrutins enregistrés : ce copropriétaire ne peut pas être supprimé.`);
  }
  if (keys.length === 0 && holders.length) errors.push(`Le registre n'a pas de clé de tantièmes (« ${GENERAL_KEY} ») : importez d'abord un fichier CSV.`);
  if (errors.length) return { ok: false, errors };
  const checked = validateRegister({ keys, holders });
  if (!checked.ok) return { ok: false, errors: checked.errors };
  return { ok: true, errors: [], register: checked.register, removedIds };
}

const refsHolder = (event, ids) => {
  const hit = (p) => p?.type === 'holder' && ids.has(p.holderId);
  if (event.subject?.type === 'holder' && ids.has(event.subject.holderId)) return true;
  return (event.changes ?? []).some((c) => ids.has(c.holderId) || hit(c.before?.proxy) || hit(c.after?.proxy));
};

// French lines describing what deleting these holders clears (empty when nothing is linked).
export function deletionEffects(dossier, removedIds) {
  if (!removedIds.length) return [];
  const ids = new Set(removedIds);
  const names = dossier.register.holders.filter((h) => ids.has(h.id)).map((h) => h.name);
  const lines = [];
  const links = (dossier.council?.candidates ?? []).filter((c) => ids.has(c.holderId)).length;
  if (links) lines.push(`${links} lien(s) avec un candidat au conseil syndical (le nom du candidat est conservé).`);
  const att = dossier.attendance;
  const entries = Object.keys(att?.entries ?? {}).filter((id) => ids.has(id)).length;
  if (entries) lines.push(`${entries} présence(s) enregistrée(s).`);
  const mandates = Object.entries(att?.entries ?? {}).filter(([id, e]) => !ids.has(id) && e.proxy?.type === 'holder' && ids.has(e.proxy.holderId)).length;
  if (mandates) lines.push(`${mandates} mandat(s) donné(s) à un copropriétaire supprimé (le mandataire sera à indiquer de nouveau).`);
  const events = (att?.events ?? []).filter((e) => refsHolder(e, ids)).length;
  if (events) lines.push(`${events} événement(s) de présence (arrivées, départs, changements de mandataire).`);
  const forms = (dossier.correspondence?.forms ?? []).filter((f) => ids.has(f.holderId)).length;
  if (forms) lines.push(`${forms} formulaire(s) de correspondance et leur traitement.`);
  const notes = Object.keys(dossier.notifications ?? {}).filter((id) => ids.has(id)).length;
  if (notes) lines.push(`${notes} date(s) de notification ou notification(s) formelle(s) forcée(s).`);
  return lines.length ? [`Suppression de : ${names.join(', ')}. Seront aussi effacés :`, ...lines] : [];
}

// New dossier with the edited register; data linked to removed holders is cleared.
export function applyRegisterEdit(dossier, register, removedIds) {
  const next = structuredClone(dossier);
  const oldIds = dossier.register.holders.map((h) => h.id).join();
  next.register = structuredClone(register);
  if (register.holders.map((h) => h.id).join() !== oldIds) next.ballotDraft = null;
  if (!removedIds.length) return next;
  const ids = new Set(removedIds);
  for (const c of next.council?.candidates ?? []) if (ids.has(c.holderId)) c.holderId = null;
  const att = next.attendance;
  if (att) {
    let touched = false;
    for (const id of Object.keys(att.entries)) {
      if (ids.has(id)) { delete att.entries[id]; touched = true; }
      else if (att.entries[id].proxy?.type === 'holder' && ids.has(att.entries[id].proxy.holderId)) { att.entries[id].proxy = null; touched = true; }
    }
    const before = att.events.length;
    att.events = att.events.filter((e) => !refsHolder(e, ids));
    if (touched || att.events.length !== before) att.acknowledgments = {};
  }
  for (const id of Object.keys(next.notifications ?? {})) if (ids.has(id)) delete next.notifications[id];
  const corr = next.correspondence;
  if (corr) {
    corr.forms = corr.forms.filter((f) => !ids.has(f.holderId));
    const drop = (o) => { for (const k of Object.keys(o ?? {})) if (ids.has(k.split('|')[0])) delete o[k]; };
    drop(corr.treatments); drop(corr.candidateConfirmations);
  }
  return next;
}
