// Guarded save: refuses to overwrite a dossier that another tab saved in between.
import { STORAGE_KEY, saveDossier } from './storage.js';

function storedRevision(storage) {
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (e) {
    return { readable: false };
  }
  if (raw === null) return { readable: true, revision: 0 };
  try {
    const rev = JSON.parse(raw).revision;
    if (Number.isInteger(rev)) return { readable: true, revision: rev };
  } catch (e) {
    // fall through: unreadable data may be replaced
  }
  return { readable: false };
}

function conflict() {
  return {
    ok: false,
    kind: 'conflict',
    error: "Le dossier a été modifié dans un autre onglet depuis son chargement ici. Rien n'a été écrasé.",
  };
}

function storedRaw(storage) {
  try {
    return { readable: true, raw: storage.getItem(STORAGE_KEY) };
  } catch (e) {
    return { readable: false };
  }
}

// base: the revision this tab loaded, or { unusableRaw } when it loaded unusable stored data.
// Unusable data is replaced only while storage still holds that exact string (or nothing):
// another tab writing a valid dossier in between is a real conflict.
// kind: 'conflict' (storage changed since load) | 'failed' (write error)
export function commitDossier(storage, dossier, base) {
  if (base !== null && typeof base === 'object') {
    const now = storedRaw(storage);
    if (now.readable && now.raw !== null && now.raw !== base.unusableRaw) return conflict();
    const saved = saveDossier(storage, dossier);
    return saved.ok ? { ok: true } : { ok: false, kind: 'failed', error: saved.error };
  }
  const baseRevision = base;
  const stored = storedRevision(storage);
  if (stored.readable && stored.revision !== baseRevision) {
    return conflict();
  }
  const saved = saveDossier(storage, dossier);
  if (saved.ok) return { ok: true };
  return { ok: false, kind: 'failed', error: saved.error };
}
