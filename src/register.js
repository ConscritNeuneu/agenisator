import { createEmptyAttendance } from './attendance.js';
import { createEmptyBallots } from './ballots.js';
import { createEmptyCorrespondence } from './correspondence.js';
import { createEmptyCouncil, clearHolderLinks } from './council.js';
import { createEmptyPublications } from './publications.js';
import { meetingPhase } from './phase.js';
// Voting register: CSV import/export and validation. Pure, no DOM.
import { parseCsv, formatCsv } from './csv.js';
import { isObj } from './util.js';
import { nf } from './vote-wording.js';

export const NAME_HEADER = 'Nom du copropriétaire';
export const LOTS_HEADER = 'Numéro des lots';
export const ADDRESS_HEADER = 'Adresse';
export const COMMENT_HEADER = 'Commentaire';
export const GENERAL_KEY = 'Tantièmes Généraux';
export const MAX_WEIGHT = 10_000_000;

export function createEmptyRegister() {
  return { keys: [], holders: [] };
}


// Returns { ok, errors (French strings), register (fresh copy) }.
export function validateRegister(input) {
  const bad = (m) => ({ ok: false, errors: [m] });
  if (!isObj(input) || !Array.isArray(input.keys) || !Array.isArray(input.holders)) {
    return bad('Le registre de vote est invalide.');
  }
  const { keys, holders } = input;
  if (keys.length === 0) {
    if (holders.length) return bad('Le registre contient des copropriétaires sans clé de tantièmes.');
    return { ok: true, errors: [], register: createEmptyRegister() };
  }
  if (keys[0] !== GENERAL_KEY) return bad(`La première clé du registre doit être « ${GENERAL_KEY} ».`);
  if (keys.some((k) => typeof k !== 'string' || k.trim() === '') || new Set(keys).size !== keys.length) {
    return bad('Les clés de tantièmes du registre sont vides ou en double.');
  }
  const ids = new Set();
  const out = [];
  for (const h of holders) {
    if (!isObj(h) || typeof h.id !== 'string' || h.id === '' || ids.has(h.id)) return bad('Identifiant de copropriétaire invalide ou en double.');
    ids.add(h.id);
    if (typeof h.name !== 'string' || h.name === '') return bad(`Copropriétaire ${h.id} : nom manquant.`);
    if (!Array.isArray(h.lots) || h.lots.length === 0 || h.lots.some((l) => typeof l !== 'string' || l === '')) {
      return bad(`Copropriétaire ${h.id} : lots invalides.`);
    }
    // The comment is optional in older data.
    if (h.comment !== undefined && typeof h.comment !== 'string') return bad(`Copropriétaire ${h.id} : commentaire invalide.`);
    // The address is optional in older data; lines are separated by \n.
    if (h.address !== undefined && typeof h.address !== 'string') return bad(`Copropriétaire ${h.id} : adresse invalide.`);
    if (!isObj(h.weights)) return bad(`Copropriétaire ${h.id} : tantièmes invalides.`);
    const weights = {};
    for (const k of keys) {
      const w = h.weights[k];
      if (!Number.isInteger(w) || w < 0 || w > MAX_WEIGHT) return bad(`Copropriétaire ${h.id} : tantièmes « ${k} » invalides.`);
      weights[k] = w;
    }
    out.push({ id: h.id, name: h.name, lots: [...h.lots], address: h.address ?? '', comment: h.comment ?? '', weights });
  }
  return { ok: true, errors: [], register: { keys: [...keys], holders: out } };
}

// Row numbers count CSV records: the header is row 1, the first holder row 2.
export function parseRegisterCsv(text) {
  const errors = [];
  const warnings = [];
  const err = (row, column, code, message) => errors.push({ row, column, code, message });

  const parsed = parseCsv(text);
  if (!parsed.ok) return { ok: false, errors: [{ row: null, column: null, code: 'bad-csv', message: parsed.error }], warnings };
  // Ignore fully empty records (blank lines).
  const records = parsed.records
    .map((cells, idx) => ({ cells, row: idx + 1 }))
    .filter((r) => !(r.cells.length === 1 && r.cells[0].trim() === ''));
  if (records.length === 0) return { ok: false, errors: [{ row: null, column: null, code: 'empty', message: 'Le fichier est vide.' }], warnings };

  const header = records[0].cells.map((c) => c.trim());
  const headerRow = records[0].row;
  if (header[0] !== NAME_HEADER) err(headerRow, 'A', 'bad-header', `La première colonne doit s'intituler « ${NAME_HEADER} ».`);
  if (header[1] !== LOTS_HEADER) err(headerRow, 'B', 'bad-header', `La deuxième colonne doit s'intituler « ${LOTS_HEADER} ».`);
  // Optional « Adresse » then optional « Commentaire », in that order, between the lots and the keys.
  let keyStart = 2;
  const hasAddress = header[keyStart] === ADDRESS_HEADER;
  if (hasAddress) keyStart++;
  const hasComment = header[keyStart] === COMMENT_HEADER;
  if (hasComment) keyStart++;
  if (!hasAddress && header.indexOf(ADDRESS_HEADER) >= keyStart) {
    err(headerRow, header.indexOf(ADDRESS_HEADER) < 26 ? String.fromCharCode(65 + header.indexOf(ADDRESS_HEADER)) : ADDRESS_HEADER, 'bad-header',
      `La colonne « ${ADDRESS_HEADER} » doit précéder la colonne « ${COMMENT_HEADER} » et suivre « ${LOTS_HEADER} ».`);
  } else if (header[keyStart] !== GENERAL_KEY) {
    const ordinals = ['', '', 'troisième', 'quatrième', 'cinquième'];
    err(headerRow, String.fromCharCode(65 + keyStart), 'bad-header', `La ${ordinals[keyStart]} colonne doit s'intituler « ${GENERAL_KEY} ».`);
  }
  const seen = new Set();
  header.forEach((h, i) => {
    const col = String.fromCharCode(65 + (i % 26));
    if (h === '') err(headerRow, col, 'blank-header', `En-tête vide en colonne ${col}.`);
    else if (seen.has(h)) err(headerRow, h, 'duplicate-header', `En-tête en double : « ${h} ».`);
    seen.add(h);
  });
  if (errors.length) return { ok: false, errors, warnings };

  const keys = header.slice(keyStart);
  const holders = [];
  const lotOwner = new Map();
  const rowSignatures = new Map();
  for (const { cells, row } of records.slice(1)) {
    if (cells.length !== header.length) {
      err(row, null, 'cell-count', `${cells.length} cellule(s) au lieu de ${header.length}.`);
      continue;
    }
    const before = errors.length;
    const name = cells[0].trim();
    const lots = cells[1].split(',').map((l) => l.trim());
    if (name === '') err(row, NAME_HEADER, 'missing-name', 'Nom du copropriétaire manquant.');
    if (cells[1].trim() === '' || lots.some((l) => l === '')) err(row, LOTS_HEADER, 'missing-lots', 'Numéro de lot manquant.');
    const address = hasAddress
      ? cells[2].split('$').map((l) => l.trim()).filter((l) => l !== '').join('\n') : '';
    const comment = hasComment ? cells[hasAddress ? 3 : 2].trim() : '';
    const weights = {};
    keys.forEach((k, i) => {
      const raw = cells[keyStart + i].trim();
      if (raw === '') {
        err(row, k, 'blank-weight', 'Tantièmes vides : saisir 0 explicitement pour un poids nul.');
      } else if (!/^\d+$/.test(raw)) {
        err(row, k, 'invalid-weight', `Tantièmes invalides : « ${raw} » (entier positif ou nul attendu).`);
      } else if (!Number.isSafeInteger(Number(raw)) || Number(raw) > MAX_WEIGHT) {
        err(row, k, 'weight-out-of-range', `Tantièmes hors limites : « ${raw} » (maximum ${MAX_WEIGHT}).`);
      } else {
        weights[k] = Number(raw);
      }
    });
    const complete = errors.length === before;
    const signature = JSON.stringify([name, lots, keys.map((k) => weights[k])]);
    if (complete && rowSignatures.has(signature)) {
      err(row, null, 'duplicate-row', `Ligne identique à la ligne ${rowSignatures.get(signature)}.`);
      continue;
    }
    // Lot conflicts are checked even when weights are wrong, so all problems show at once.
    let lotsOk = cells[1].trim() !== '' && !lots.some((l) => l === '');
    if (lotsOk) {
      const own = new Set();
      for (const lot of lots) {
        if (own.has(lot)) { err(row, LOTS_HEADER, 'lot-conflict', `Le lot ${lot} est répété dans la même ligne.`); lotsOk = false; continue; }
        own.add(lot);
        if (lotOwner.has(lot)) { err(row, LOTS_HEADER, 'lot-conflict', `Le lot ${lot} est déjà attribué à la ligne ${lotOwner.get(lot)}.`); lotsOk = false; }
        else lotOwner.set(lot, row);
      }
    }
    if (errors.length > before) continue;

    rowSignatures.set(signature, row);
    holders.push({ id: `h${holders.length + 1}`, name, lots, address, comment, weights });
    if (weights[GENERAL_KEY] === 0) {
      warnings.push({ row, column: GENERAL_KEY, code: 'general-zero', message: `${name} : tantièmes généraux à 0, à vérifier avant tout scrutin.` });
    }
  }
  if (errors.length) return { ok: false, errors, warnings };
  if (holders.length === 0) return { ok: false, errors: [{ row: null, column: null, code: 'no-holders', message: 'Aucun copropriétaire dans le fichier.' }], warnings };

  const totals = {};
  for (const k of keys) totals[k] = holders.reduce((s, h) => s + h.weights[k], 0);
  return { ok: true, errors: [], warnings, register: { keys, holders }, summary: { ownerCount: holders.length, totals } };
}

export function exportRegisterCsv(register) {
  // An empty register exports the header row only (a template); Tantièmes Généraux is always present.
  const keys = register.keys.length ? register.keys : [GENERAL_KEY];
  const rows = [[NAME_HEADER, LOTS_HEADER, ADDRESS_HEADER, COMMENT_HEADER, ...keys]];
  for (const h of register.holders) rows.push([h.name, h.lots.join(','), (h.address ?? '').split('\n').join('$'), h.comment ?? '', ...keys.map((k) => String(h.weights[k]))]);
  return formatCsv(rows);
}

// Recovery after notification: drop the notified snapshot and the session opening time,
// put every resolution back to draft (dismiss reasons removed). Texts, order, groups, sections,
// building, other meeting fields and minutes are kept. Holder-linked data is cleared by applyRegister.
export function resetToPreparation(dossier) {
  const d = structuredClone(dossier);
  d.publications = createEmptyPublications();
  d.meeting.sessionOpenedAt = '';
  d.resolutions.items = d.resolutions.items.map(({ dismissReason: _reason, ...r }) => ({ ...r, completion: 'draft' }));
  return d;
}

// Replace the register. Meeting data linked to holders (ballots, attendance,
// mandates, correspondence, role holders) does not exist in the dossier yet;
// when it does, clear it here. Resolution text, building and meeting details are kept.
export function applyRegister(dossier, register) {
  // Holder-linked data cleared here: attendance and mandates (ticket 11), ballots (ticket 12), correspondence (ticket 16).
  const base = meetingPhase(dossier) === 'preparation' ? structuredClone(dossier) : resetToPreparation(dossier);
  return {
    ...base, register: structuredClone(register),
    // A freshly imported register was just reviewed in the import preview.
    registerReviewPending: false,
    attendance: createEmptyAttendance(), ballots: createEmptyBallots(), ballotDraft: null,
    correspondence: createEmptyCorrespondence(),
    // Candidate names are kept (templates); links to holders are cleared (ticket 18).
    council: clearHolderLinks(dossier.council ?? createEmptyCouncil()),
  };
}

// Human-readable effects of a replacement, for the preview.
export function replacementEffects(dossier) {
  const n = dossier.register ? dossier.register.holders.length : 0;
  const lines = [];
  if (n > 0) lines.push(`Le registre actuel (${nf(n)} copropriétaire(s)) sera remplacé.`);
  const ballots = dossier.ballots ? dossier.ballots.items.filter((b) => b.kind === 'ballot').length : 0;
  if (ballots > 0) lines.push(`${nf(ballots)} scrutin(s) enregistré(s) et leurs résultats seront effacés.`);
  const forms = dossier.correspondence ? dossier.correspondence.forms.length : 0;
  if (forms > 0) lines.push(`${nf(forms)} formulaire(s) de correspondance enregistré(s) seront effacés.`);
  const links = dossier.council ? dossier.council.candidates.filter((c) => c.holderId !== null).length : 0;
  if (links > 0) lines.push(`${nf(links)} lien(s) entre candidats au conseil syndical et copropriétaires seront effacés (les noms des candidats sont conservés).`);
  const events = dossier.attendance ? dossier.attendance.events.length : 0;
  if (events > 0) lines.push(`${nf(events)} événement(s) de présence (arrivées, départs, changements de mandataire) seront effacés.`);
  if (meetingPhase(dossier) !== 'preparation') lines.push("L'ordre du jour notifié sera effacé et toutes les résolutions repassent en projet.");
  lines.push('Seront effacés : scrutins et résultats, présences, mandats, correspondance, rôles attribués à des copropriétaires et événements associés.');
  lines.push('Seront conservés : textes et ordre des résolutions, immeuble, détails de la réunion, notes et modèles de candidats.');
  return lines;
}
