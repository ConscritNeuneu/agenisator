import { createEmptyNotifications } from './notification-record.js';
import { createEmptyAttendance } from './attendance.js';
import { createEmptyBallots } from './ballots.js';
import { createEmptyCorrespondence } from './correspondence.js';
import { createEmptyCouncil, clearHolderLinks } from './council.js';
import { createEmptyPublications } from './publications.js';
import { meetingPhase } from './phase.js';
// Voting register: CSV import/export and validation. Pure, no DOM.
import { parseCsv, formatCsv } from './csv.js';
import { nf } from './vote-wording.js';
import { isObj, isRealDate, parseFrDate, formatFrDate } from './util.js';

export const NAME_HEADER = 'Nom du copropriétaire';
export const LOTS_HEADER = 'Numéro des lots';
export const PLURAL_HEADER = 'Pluriel';
export const MAIL_NAME_HEADER = 'Nom pour courrier';
export const ADDRESS_HEADER = 'Adresse';
export const EMAIL_HEADER = 'Courriel';
export const CHANNEL_HEADER = 'Mode de notification';
export const CHOICE_DATE_HEADER = 'Date du choix';
export const COMMENT_HEADER = 'Commentaire';
// Informational notification fields (ticket 113): they drive no behaviour. Empty choice date = regulatory default (LRE).
export const NOTIFICATION_CHANNELS = ['lre', 'lrar'];
export const DEFAULT_CHANNEL = 'lre';
// The holder's notification fields (email, channel, choice date) with their defaults.
export const notificationFields = (src) => ({ email: src.email ?? '', notificationChannel: src.notificationChannel ?? DEFAULT_CHANNEL, choiceDate: src.choiceDate ?? '' });
export const channelLabel = (c) => (c === 'lrar' ? 'LRAR' : 'LRE');
// Channel shown in tables: « LRE (par défaut) » while no choice date is recorded and the channel is LRE.
export const channelDisplay = (h) => (h.choiceDate ? channelLabel(h.notificationChannel) : `${channelLabel(h.notificationChannel ?? DEFAULT_CHANNEL)} (par défaut)`);
const channelFromCsv = (cell) => {
  const v = String(cell ?? '').trim().toLowerCase();
  return v === '' ? DEFAULT_CHANNEL : NOTIFICATION_CHANNELS.includes(v) ? v : null;
};
export const GENERAL_KEY = 'Tantièmes Généraux';
export const MAX_WEIGHT = 10_000_000;

// Grammatical form of a holder in the liasse wording (singular « Je soussigné(e) », plural « Nous soussignés »).
// A third form (legal entity) is added here and in HOLDER_WORDING (src/liasse-proxy-text.js).
export const GRAMMATICAL_FORMS = ['singular', 'plural'];
export const DEFAULT_GRAMMATICAL_FORM = 'singular';

// The only place that maps the CSV « Pluriel » cell to a form, and back. null = invalid cell.
export function formFromCsv(cell) {
  const v = String(cell ?? '').trim().toLowerCase();
  if (v === '' || v === 'f') return 'singular';
  if (v === 't') return 'plural';
  return null;
}
export const formToCsv = (form) => (form === 'plural' ? 't' : '');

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
    if (h.mailName !== undefined && typeof h.mailName !== 'string') return bad(`Copropriétaire ${h.id} : nom pour courrier invalide.`);
    if (h.email !== undefined && typeof h.email !== 'string') return bad(`Copropriétaire ${h.id} : courriel invalide.`);
    if (h.notificationChannel !== undefined && !NOTIFICATION_CHANNELS.includes(h.notificationChannel)) {
      return bad(`Copropriétaire ${h.id} : mode de notification invalide (valeurs permises : LRE, LRAR).`);
    }
    if (h.choiceDate !== undefined && (typeof h.choiceDate !== 'string' || (h.choiceDate !== '' && !isRealDate(h.choiceDate)))) {
      return bad(`Copropriétaire ${h.id} : date du choix invalide.`);
    }
    if (h.grammaticalForm !== undefined && !GRAMMATICAL_FORMS.includes(h.grammaticalForm)) {
      return bad(`Copropriétaire ${h.id} : forme grammaticale invalide (valeurs permises : ${GRAMMATICAL_FORMS.join(', ')}).`);
    }
    if (!isObj(h.weights)) return bad(`Copropriétaire ${h.id} : tantièmes invalides.`);
    const weights = {};
    for (const k of keys) {
      const w = h.weights[k];
      if (!Number.isInteger(w) || w < 0 || w > MAX_WEIGHT) return bad(`Copropriétaire ${h.id} : tantièmes « ${k} » invalides.`);
      weights[k] = w;
    }
    out.push({ id: h.id, name: h.name, grammaticalForm: h.grammaticalForm ?? DEFAULT_GRAMMATICAL_FORM, lots: [...h.lots], mailName: h.mailName ?? '', address: h.address ?? '',
      ...notificationFields(h), comment: h.comment ?? '', weights });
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
  const ORDINALS = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième'];
  const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));
  if (header[0] !== NAME_HEADER) err(headerRow, 'A', 'bad-header', `La première colonne doit s'intituler « ${NAME_HEADER} ».`);
  // Order: name, optional « Pluriel », lots, optional « Nom pour courrier », optional « Adresse »,
  // optional « Commentaire », then the keys.
  let at = 1;
  const col = {};
  if (header[at] === PLURAL_HEADER) col.plural = at++;
  col.lots = at;
  if (header[at] !== LOTS_HEADER) {
    err(headerRow, letter(at), 'bad-header', `La ${ORDINALS[at]} colonne doit s'intituler « ${LOTS_HEADER} ».`);
  }
  at++;
  for (const [id, title] of [['mailName', MAIL_NAME_HEADER], ['address', ADDRESS_HEADER], ['email', EMAIL_HEADER], ['channel', CHANNEL_HEADER], ['choiceDate', CHOICE_DATE_HEADER], ['comment', COMMENT_HEADER]]) {
    if (header[at] === title) col[id] = at++;
  }
  const keyStart = at;
  const misplaced = [[PLURAL_HEADER, `La colonne « ${PLURAL_HEADER} » doit suivre « ${NAME_HEADER} » et précéder « ${LOTS_HEADER} ».`],
    [MAIL_NAME_HEADER, `La colonne « ${MAIL_NAME_HEADER} » doit suivre « ${LOTS_HEADER} » et précéder « ${ADDRESS_HEADER} ».`],
    [ADDRESS_HEADER, `La colonne « ${ADDRESS_HEADER} » doit précéder la colonne « ${COMMENT_HEADER} » et suivre « ${LOTS_HEADER} ».`],
    [EMAIL_HEADER, `La colonne « ${EMAIL_HEADER} » doit suivre « ${ADDRESS_HEADER} » et précéder « ${CHANNEL_HEADER} ».`],
    [CHANNEL_HEADER, `La colonne « ${CHANNEL_HEADER} » doit suivre « ${EMAIL_HEADER} » et précéder « ${CHOICE_DATE_HEADER} ».`],
    [CHOICE_DATE_HEADER, `La colonne « ${CHOICE_DATE_HEADER} » doit suivre « ${CHANNEL_HEADER} » et précéder « ${COMMENT_HEADER} ».`]];
  let misplacedFound = false;
  for (const [title, message] of misplaced) {
    const i = header.indexOf(title);
    if (i >= 0 && !Object.values(col).includes(i)) { err(headerRow, letter(i), 'bad-header', message); misplacedFound = true; }
  }
  if (!misplacedFound && header[keyStart] !== GENERAL_KEY) {
    err(headerRow, letter(keyStart), 'bad-header', `La ${ORDINALS[keyStart] ?? `${keyStart + 1}e`} colonne doit s'intituler « ${GENERAL_KEY} ».`);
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
    const lotsCell = cells[col.lots];
    const lots = lotsCell.split(',').map((l) => l.trim());
    if (name === '') err(row, NAME_HEADER, 'missing-name', 'Nom du copropriétaire manquant.');
    if (lotsCell.trim() === '' || lots.some((l) => l === '')) err(row, LOTS_HEADER, 'missing-lots', 'Numéro de lot manquant.');
    let grammaticalForm = DEFAULT_GRAMMATICAL_FORM;
    if (col.plural !== undefined) {
      const form = formFromCsv(cells[col.plural]);
      if (form === null) err(row, PLURAL_HEADER, 'invalid-plural', `Valeur invalide pour « ${PLURAL_HEADER} » : « ${cells[col.plural].trim()} » (t, f ou vide attendu).`);
      else grammaticalForm = form;
    }
    const mailName = col.mailName !== undefined ? cells[col.mailName].trim() : '';
    const address = col.address !== undefined
      ? cells[col.address].split('$').map((l) => l.trim()).filter((l) => l !== '').join('\n') : '';
    const email = col.email !== undefined ? cells[col.email].trim() : '';
    let notificationChannel = DEFAULT_CHANNEL;
    if (col.channel !== undefined) {
      const c = channelFromCsv(cells[col.channel]);
      if (c === null) err(row, CHANNEL_HEADER, 'invalid-channel', `Valeur invalide pour « ${CHANNEL_HEADER} » : « ${cells[col.channel].trim()} » (LRE, LRAR ou vide attendu).`);
      else notificationChannel = c;
    }
    let choiceDate = '';
    if (col.choiceDate !== undefined) {
      const d = parseFrDate(cells[col.choiceDate]);
      if (!d.ok) err(row, CHOICE_DATE_HEADER, 'invalid-choice-date', `Date invalide pour « ${CHOICE_DATE_HEADER} » : « ${cells[col.choiceDate].trim()} » (JJ/MM/AAAA ou vide attendu).`);
      else choiceDate = d.iso;
    }
    const comment = col.comment !== undefined ? cells[col.comment].trim() : '';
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
    let lotsOk = lotsCell.trim() !== '' && !lots.some((l) => l === '');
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
    holders.push({ id: `h${holders.length + 1}`, name, grammaticalForm, lots, mailName, address, email, notificationChannel, choiceDate, comment, weights });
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
  const rows = [[NAME_HEADER, PLURAL_HEADER, LOTS_HEADER, MAIL_NAME_HEADER, ADDRESS_HEADER, EMAIL_HEADER, CHANNEL_HEADER, CHOICE_DATE_HEADER, COMMENT_HEADER, ...keys]];
  for (const h of register.holders) rows.push([h.name, formToCsv(h.grammaticalForm), h.lots.join(','), h.mailName ?? '', (h.address ?? '').split('\n').join('$'),
    h.email ?? '', channelLabel(h.notificationChannel), formatFrDate(h.choiceDate), h.comment ?? '', ...keys.map((k) => String(h.weights[k]))]);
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
    notifications: createEmptyNotifications(),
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
  const notified = Object.keys(dossier.notifications ?? {}).length;
  if (notified > 0) lines.push(`${nf(notified)} date(s) de notification ou notification(s) formelle(s) forcée(s) seront effacées.`);
  if (meetingPhase(dossier) !== 'preparation') lines.push("L'ordre du jour notifié sera effacé et toutes les résolutions repassent en projet.");
  lines.push('Seront effacés : scrutins et résultats, présences, mandats, correspondance, rôles attribués à des copropriétaires et événements associés.');
  lines.push('Seront conservés : textes et ordre des résolutions, immeuble, détails de la réunion, notes et modèles de candidats.');
  return lines;
}
