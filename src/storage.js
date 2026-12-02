// localStorage persistence. Takes the storage object as a parameter so it can be tested.
import { validateDossier } from './dossier.js';

export const STORAGE_KEY = 'agenisator.dossier';

// status: 'empty' | 'ok' | 'corrupt'
export function loadDossier(storage) {
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (e) {
    return { status: 'corrupt', errors: ['Le stockage du navigateur est inaccessible.'] };
  }
  if (raw === null) return { status: 'empty' };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { status: 'corrupt', errors: ['Le dossier enregistré est illisible (JSON invalide).'], raw };
  }
  const r = validateDossier(parsed);
  if (!r.ok) return { status: 'corrupt', errors: r.errors, raw };
  return { status: 'ok', dossier: r.dossier };
}

// One setItem call: the whole dossier is committed or nothing is.
export function saveDossier(storage, dossier) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(dossier));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: "L'enregistrement dans le navigateur a échoué. Exportez le dossier pour ne pas perdre vos modifications." };
  }
}
