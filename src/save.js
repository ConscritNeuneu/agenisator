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

// kind: 'conflict' (stored revision differs from baseRevision) | 'failed' (write error)
export function commitDossier(storage, dossier, baseRevision) {
  const stored = storedRevision(storage);
  if (stored.readable && stored.revision !== baseRevision) {
    return {
      ok: false,
      kind: 'conflict',
      error: "Le dossier a été modifié dans un autre onglet depuis son chargement ici. Rien n'a été écrasé.",
    };
  }
  const saved = saveDossier(storage, dossier);
  if (saved.ok) return { ok: true };
  return { ok: false, kind: 'failed', error: saved.error };
}
