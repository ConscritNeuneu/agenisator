// Register edits allowed after notification: rename, address, and split of a holder (sale of lots).
// Pure, no DOM, no storage. Totals per key never change; linked data stays with the original holder.
import { DEFAULT_CHANNEL, DEFAULT_GRAMMATICAL_FORM, GRAMMATICAL_FORMS, MAX_WEIGHT, validateRegister } from './register.js';
import { usedHolderNumbers } from './register-edit.js';
import { nf } from './vote-wording.js';

export function restrictedDraft(register) {
  return register.holders.map((h) => ({
    id: h.id, name: h.name, grammaticalForm: h.grammaticalForm ?? DEFAULT_GRAMMATICAL_FORM, mailName: h.mailName ?? '', address: h.address ?? '',
    email: h.email ?? '', notificationChannel: h.notificationChannel ?? DEFAULT_CHANNEL, choiceDate: h.choiceDate ?? '',
  }));
}

const cleanAddress = (a) => String(a ?? '').split('\n').map((l) => l.trim()).filter((l) => l !== '').join('\n');
const parseWeight = (raw) => {
  const s = String(raw ?? '').trim();
  return /^\d+$/.test(s) && Number(s) <= MAX_WEIGHT ? Number(s) : null;
};

// Weight left to the original holder per key; null when the typed value is not valid or exceeds the holder's weight.
export function splitPreview(register, holderId, weights) {
  const holder = register.holders.find((h) => h.id === holderId);
  const out = {};
  for (const k of register.keys) {
    const w = parseWeight(weights?.[k]);
    out[k] = holder && w !== null && w <= holder.weights[k] ? holder.weights[k] - w : null;
  }
  return out;
}

// rows: [{id, name, address}], split: null | {holderId, lots: [..], name, address, weights: {key: text}}
// Returns { ok:true, dossier } or { ok:false, errors }.
export function applyRestrictedEdit(dossier, rows, split) {
  const reg = dossier.register;
  const errors = [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const holders = reg.holders.map((h) => {
    const row = byId.get(h.id);
    const name = String(row?.name ?? h.name).trim();
    if (name === '') errors.push(`${h.name} : nom du copropriétaire manquant.`);
    const grammaticalForm = row?.grammaticalForm ?? h.grammaticalForm ?? DEFAULT_GRAMMATICAL_FORM;
    if (!GRAMMATICAL_FORMS.includes(grammaticalForm)) errors.push(`${h.name} : forme grammaticale invalide (valeurs permises : ${GRAMMATICAL_FORMS.join(', ')}).`);
    return {
      ...h, lots: h.lots.slice(), weights: { ...h.weights }, name, grammaticalForm,
      mailName: row ? String(row.mailName ?? '').trim() : (h.mailName ?? ''),
      address: row ? cleanAddress(row.address) : (h.address ?? ''),
      email: row ? String(row.email ?? '').trim() : (h.email ?? ''),
      notificationChannel: row ? (row.notificationChannel ?? DEFAULT_CHANNEL) : (h.notificationChannel ?? DEFAULT_CHANNEL),
      choiceDate: row ? (row.choiceDate ?? '') : (h.choiceDate ?? ''),
    };
  });
  let newId = null;
  if (split) {
    const idx = holders.findIndex((h) => h.id === split.holderId);
    if (idx < 0) {
      errors.push('Copropriétaire à scinder introuvable.');
    } else {
      const orig = holders[idx];
      const lots = [...new Set(split.lots ?? [])];
      const newName = String(split.name ?? '').trim();
      let ok = true;
      const fail = (m) => { errors.push(`Scission de ${orig.name} : ${m}`); ok = false; };
      if (orig.lots.length < 2) fail('il faut au moins deux lots pour scinder.');
      else if (lots.length === 0) fail('choisissez au moins un lot à transférer.');
      else if (lots.some((l) => !orig.lots.includes(l))) fail('un lot choisi n\'appartient pas à ce copropriétaire.');
      else if (lots.length === orig.lots.length) fail('le copropriétaire ne peut pas céder tous les lots (utilisez le renommage).');
      if (newName === '') fail('nom du nouveau copropriétaire manquant.');
      const moved = {};
      for (const k of reg.keys) {
        const w = parseWeight(split.weights?.[k]);
        if (w === null) fail(`tantièmes « ${k} » invalides : « ${String(split.weights?.[k] ?? '').trim()} » (entier positif ou nul attendu).`);
        else if (w > orig.weights[k]) fail(`tantièmes « ${k} » : ${nf(w)} dépasse les ${nf(orig.weights[k])} du copropriétaire.`);
        else moved[k] = w;
      }
      if (ok) {
        newId = `h${usedHolderNumbers(dossier, rows) + 1}`;
        const added = {
          id: newId, name: newName, address: cleanAddress(split.address), comment: '',
          grammaticalForm: split.grammaticalForm ?? DEFAULT_GRAMMATICAL_FORM, mailName: String(split.mailName ?? '').trim(),
          email: String(split.email ?? '').trim(), notificationChannel: split.notificationChannel ?? DEFAULT_CHANNEL, choiceDate: split.choiceDate ?? '',
          lots: orig.lots.filter((l) => lots.includes(l)), weights: moved,
        };
        orig.lots = orig.lots.filter((l) => !lots.includes(l));
        for (const k of reg.keys) orig.weights[k] -= moved[k];
        holders.splice(idx + 1, 0, added);
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  const checked = validateRegister({ keys: reg.keys, holders });
  if (!checked.ok) return { ok: false, errors: checked.errors };
  const next = structuredClone(dossier);
  next.register = checked.register;
  if (newId) next.ballotDraft = null;
  return { ok: true, errors: [], dossier: next, newId };
}
