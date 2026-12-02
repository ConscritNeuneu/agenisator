// JSON export and validated import. Pure functions.
import { validateDossier } from './dossier.js';

export function exportDossier(dossier) {
  return JSON.stringify(dossier, null, 2);
}

export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: ["Le fichier n'est pas un JSON valide."] };
  }
  return validateDossier(parsed);
}
