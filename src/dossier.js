// Pure dossier model: shape, defaults and validation. No DOM, no storage.
import { emptyResolutionList, validateResolutionList, FONDS_KIND } from './resolutions.js';
import { createEmptyAttendance, validateAttendance, migrateEventAnchors } from './attendance.js';
import { createEmptyPublications, validatePublications } from './publications.js';
import { createEmptyBallots, validateBallots, validateBallotDraft } from './ballots.js';
import { createEmptyMinutes, validateMinutes } from './minutes.js';
import { createEmptyRegister, validateRegister } from './register.js';
import { createEmptyCouncil, validateCouncil } from './council.js';
import { createEmptyNotifications, validateNotifications } from './notification-record.js';
import { createEmptyCorrespondence, validateCorrespondence } from './correspondence.js';

export const SCHEMA_VERSION = 1;

export const MEETING_TYPES = ['ordinaire', 'extraordinaire'];
export const DEFAULT_CONSULTATION_TEXT = "Nous vous rappelons que les pièces justificatives des charges peuvent être vérifiées par tous les copropriétaires le 6e jour ouvré qui précède l'assemblée générale ou sur rendez-vous.";

// Syndic data (liasse, ticket 77): kept by the annual reset. Empty address means the building's default address.
export function createEmptySyndic() {
  return { name: '', email: '', address: '', volunteer: false, sentFrom: '' };
}

export function createEmptyDossier() {
  return {
    schemaVersion: SCHEMA_VERSION,
    revision: 0,
    // Building identity: reused from year to year.
    // preferredPlace/preferredHost: the usual venue, prefilled into an empty meeting place/host.
    // defaultAddress: multi-line postal address (\n between lines) for co-owners without one and for the syndic.
    building: { name: '', address: '', preferredPlace: '', preferredHost: '', defaultAddress: '' },
    syndic: createEmptySyndic(),
    // Voting register (holders and tantièmes keys). Reviewed each year.
    register: createEmptyRegister(),
    // Set by the annual reset: the retained register must be reviewed before use (ticket 20).
    registerReviewPending: false,
    // Meeting details: cleared by the annual reset.
    meeting: {
      date: '',
      place: '',
      host: '',
      // Convened time (agenda); the real session opening time is sessionOpenedAt (minutes, phase).
      openingTime: '',
      sessionOpenedAt: '',
      closingTime: '',
      accountingYear: null,
      budgetYear: null,
      // Footer and document title of printouts; empty means the computed default (running-title.js).
      runningTitle: '',
      // 'ordinaire' | 'extraordinaire'; annexes: one line per document annexed to the convocation ('-' starts a sub-item).
      type: 'ordinaire',
      annexes: '',
      // Text of the convocation about checking the supporting documents (ticket 91); empty omits the section.
      consultationText: DEFAULT_CONSULTATION_TEXT,
    },
    // Working list of resolutions (ticket 6).
    resolutions: emptyResolutionList(),
    // Opening attendance and mandates (ticket 11); cleared by register replacement and annual reset.
    attendance: createEmptyAttendance(),
    // Notified agenda snapshot (ticket 10); kept by register replacement, cleared by annual reset.
    publications: createEmptyPublications(),
    // Recorded ballots and discussed information points (ticket 12): frozen snapshots.
    ballots: createEmptyBallots(),
    // Vote dialog in progress (null when closed): saved so a reload does not lose entered choices.
    ballotDraft: null,
    // Received correspondence forms (ticket 16): cleared by register replacement and annual reset.
    correspondence: createEmptyCorrespondence(),
    // Council candidate roster (ticket 18): names kept by register replacement, links cleared; cleared by annual reset.
    council: createEmptyCouncil(),
    // Procès-verbal fields typed by the secretary (ticket 13); cleared by the annual reset.
    minutes: createEmptyMinutes(),
    // Notification table (ticket 116): per holder id, { notifiedOn: ISO date | null, forceFormal }. Cleared by register replacement and annual reset.
    notifications: createEmptyNotifications(),
  };
}

// Fills an empty meeting place/host from the building's preferred venue. Never overwrites typed text.
export function prefillVenue(dossier) {
  const { preferredPlace = '', preferredHost = '' } = dossier.building;
  const meeting = { ...dossier.meeting };
  if (meeting.place === '' && preferredPlace) meeting.place = preferredPlace;
  if (meeting.host === '' && preferredHost) meeting.host = preferredHost;
  return meeting.place === dossier.meeting.place && meeting.host === dossier.meeting.host ? dossier : { ...dossier, meeting };
}

const MIN_YEAR = 1900;
const MAX_YEAR = 2200;

function isRealDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function isTime(s) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

function isYear(v) {
  return Number.isInteger(v) && v >= MIN_YEAR && v <= MAX_YEAR;
}

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// Returns { ok, errors, dossier }. Errors are French, for display to the secretary.
// The returned dossier is a fresh copy containing only known fields.
// Older dossiers have no kind: a resolution that carries candidate ballots or a council review, or that comes
// from the council model while candidates exist, is the council resolution.
export function markCouncilResolutions(resolutions, ballots, council) {
  const hasCandidates = (council?.candidates?.length ?? 0) > 0;
  const linked = new Set(ballots.items.filter((b) => b.candidateId || b.kind === 'council-review').map((b) => b.resolutionId));
  let changed = false;
  const items = resolutions.items.map((r) => {
    if (r.kind || r.rule === 'information') return r;
    if (linked.has(r.id) || (hasCandidates && r.templateId === 'conseil-syndical')) { changed = true; return { ...r, kind: 'council' }; }
    return r;
  });
  return changed ? { ...resolutions, items } : resolutions;
}

const BUREAU_TEMPLATE_IDS = ['president', 'scrutateur-1', 'scrutateur-2', 'secretaire'];
// Older dossiers: the four bureau models have no kind. Give them kind 'bureau'.
export function markBureauResolutions(resolutions) {
  let changed = false;
  const items = resolutions.items.map((r) => {
    if (r.kind || !BUREAU_TEMPLATE_IDS.includes(r.templateId)) return r;
    changed = true;
    return { ...r, kind: 'bureau' };
  });
  return changed ? { ...resolutions, items } : resolutions;
}

// Older dossiers: the fonds model has no kind. Give it kind 'fonds-travaux'.
export function markFondsResolutions(resolutions) {
  let changed = false;
  const items = resolutions.items.map((r) => {
    if (r.kind || r.templateId !== FONDS_KIND) return r;
    changed = true;
    return { ...r, kind: FONDS_KIND };
  });
  return changed ? { ...resolutions, items } : resolutions;
}

export function validateDossier(input) {
  const errors = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: ['Le fichier ne contient pas un dossier (objet JSON attendu).'] };
  }
  if (input.schemaVersion !== SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [
        `Version de dossier non prise en charge : ${JSON.stringify(input.schemaVersion)} (version attendue : ${SCHEMA_VERSION}).`,
      ],
    };
  }
  if (!Number.isInteger(input.revision) || input.revision < 0) {
    errors.push('Le numéro de révision est invalide.');
  }
  for (const section of ['building', 'meeting']) {
    if (!isPlainObject(input[section])) errors.push(`La section « ${section} » est absente ou invalide.`);
  }
  if (errors.length) return { ok: false, errors };

  // Backups made before the resolution list existed have no such field.
  const warnings = [];
  let resolutions = emptyResolutionList();
  if (input.resolutions !== undefined) {
    const rv = validateResolutionList(input.resolutions);
    if (!rv.ok) return { ok: false, errors: rv.errors };
    resolutions = rv.list;
    warnings.push(...(rv.warnings ?? []));
  }

  const { building, meeting } = input;
  for (const f of ['name', 'address']) {
    if (typeof building[f] !== 'string') errors.push(`Immeuble : le champ « ${f} » doit être du texte.`);
  }
  // Added after the first version: absent in older backups.
  for (const f of ['preferredPlace', 'preferredHost']) {
    if (building[f] !== undefined && typeof building[f] !== 'string') errors.push(`Immeuble : le champ « ${f} » doit être du texte.`);
  }
  if (building.defaultAddress !== undefined && typeof building.defaultAddress !== 'string') errors.push('Immeuble : l\'adresse postale par défaut doit être du texte.');
  let syndic = createEmptySyndic();
  if (input.syndic !== undefined) {
    if (!isPlainObject(input.syndic)) errors.push('Syndic : la section est invalide.');
    else {
      for (const f of ['name', 'email', 'address', 'sentFrom']) {
        if (input.syndic[f] === undefined) continue;
        if (typeof input.syndic[f] !== 'string') errors.push(`Syndic : le champ « ${f} » doit être du texte.`);
        else syndic[f] = input.syndic[f];
      }
      if (input.syndic.volunteer !== undefined) {
        if (typeof input.syndic.volunteer !== 'boolean') errors.push('Syndic : « syndic bénévole » doit être vrai ou faux.');
        else syndic.volunteer = input.syndic.volunteer;
      }
    }
  }
  // Ticket 91: the consultation text moved from the syndic to the meeting; older data carries it in the syndic.
  let consultationText = DEFAULT_CONSULTATION_TEXT;
  if (meeting.consultationText !== undefined) {
    if (typeof meeting.consultationText !== 'string') errors.push('Réunion : le texte de consultation des pièces doit être du texte.');
    else consultationText = meeting.consultationText;
  }
  if (isPlainObject(input.syndic) && input.syndic.consultationText !== undefined) {
    if (typeof input.syndic.consultationText !== 'string') errors.push('Syndic : le champ « consultationText » doit être du texte.');
    else if (meeting.consultationText === undefined) consultationText = input.syndic.consultationText;
  }
  if (meeting.type !== undefined && !MEETING_TYPES.includes(meeting.type)) errors.push('Réunion : le type d\'assemblée doit être « ordinaire » ou « extraordinaire ».');
  if (meeting.annexes !== undefined && typeof meeting.annexes !== 'string') errors.push('Réunion : les documents annexés doivent être du texte.');
  for (const f of ['place', 'host']) {
    if (typeof meeting[f] !== 'string') errors.push(`Réunion : le champ « ${f} » doit être du texte.`);
  }
  if (typeof meeting.date !== 'string' || (meeting.date !== '' && !isRealDate(meeting.date))) {
    errors.push('Réunion : la date doit être une date réelle au format AAAA-MM-JJ.');
  }
  if (meeting.runningTitle !== undefined && typeof meeting.runningTitle !== 'string') errors.push('Réunion : le titre courant doit être du texte.');
  for (const f of ['openingTime', 'sessionOpenedAt', 'closingTime']) {
    if (typeof meeting[f] !== 'string' || (meeting[f] !== '' && !isTime(meeting[f]))) {
      errors.push(`Réunion : l'heure « ${f} » doit être au format HH:MM.`);
    }
  }
  for (const f of ['accountingYear', 'budgetYear']) {
    if (meeting[f] !== null && !isYear(meeting[f])) {
      errors.push(`Réunion : « ${f} » doit être une année entière entre ${MIN_YEAR} et ${MAX_YEAR}.`);
    }
  }
  // Dossiers saved before the register existed have no register: use an empty one.
  const reg = input.register === undefined ? validateRegister(createEmptyRegister()) : validateRegister(input.register);
  if (!reg.ok) errors.push(...reg.errors);
  let attendance = createEmptyAttendance();
  if (reg.ok && input.attendance !== undefined) {
    const av = validateAttendance(input.attendance, reg.register);
    if (!av.ok) errors.push(...av.errors); else attendance = av.attendance;
  }
  let publications = createEmptyPublications();
  if (input.publications !== undefined) {
    const pv = validatePublications(input.publications);
    if (!pv.ok) errors.push(...pv.errors); else publications = pv.publications;
  }
  let ballots = createEmptyBallots();
  if (reg.ok && input.ballots !== undefined) {
    const bv = validateBallots(input.ballots, reg.register);
    if (!bv.ok) errors.push(...bv.errors); else ballots = bv.ballots;
  }
  let ballotDraft = null;
  if (reg.ok) {
    const dv = validateBallotDraft(input.ballotDraft, { resolutions, register: reg.register });
    if (!dv.ok) errors.push(...dv.errors); else ballotDraft = dv.ballotDraft;
  }
  let correspondence = createEmptyCorrespondence();
  if (reg.ok && !errors.length && input.correspondence !== undefined) {
    const cv = validateCorrespondence(input.correspondence, { register: reg.register, publications });
    if (!cv.ok) errors.push(...cv.errors); else correspondence = cv.correspondence;
  }
  let council = createEmptyCouncil();
  if (reg.ok && input.council !== undefined) {
    const cv = validateCouncil(input.council, reg.register);
    if (!cv.ok) errors.push(...cv.errors); else council = cv.council;
  }
  let notifications = createEmptyNotifications();
  if (reg.ok) {
    const nv = validateNotifications(input.notifications, reg.register);
    if (!nv.ok) errors.push(...nv.errors); else notifications = nv.notifications;
  }
  if (reg.ok) resolutions = markFondsResolutions(markBureauResolutions(markCouncilResolutions(resolutions, ballots, council)));
  let minutes = createEmptyMinutes();
  if (input.minutes !== undefined) {
    const mv = validateMinutes(input.minutes);
    if (!mv.ok) errors.push(...mv.errors); else minutes = mv.minutes;
  }
  if (input.registerReviewPending !== undefined && typeof input.registerReviewPending !== 'boolean') {
    errors.push('L\'indicateur de relecture du registre est invalide.');
  }
  if (!errors.length) {
    attendance = migrateEventAnchors(attendance, ballots.items);
    const ids = new Set(resolutions.items.map((r) => r.id));
    for (const e of attendance.events) {
      if (e.beforeResolutionId != null && !ids.has(e.beforeResolutionId)) errors.push(`Présences : l'événement ${e.id} est placé avant une résolution inconnue.`);
    }
  }
  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    errors: [],
    warnings,
    dossier: {
      schemaVersion: SCHEMA_VERSION,
      revision: input.revision,
      building: { name: building.name, address: building.address, preferredPlace: building.preferredPlace ?? '', preferredHost: building.preferredHost ?? '', defaultAddress: building.defaultAddress ?? '' },
      syndic,
      register: reg.register,
      registerReviewPending: input.registerReviewPending === true,
      meeting: {
        date: meeting.date,
        place: meeting.place,
        host: meeting.host,
        openingTime: meeting.openingTime,
        sessionOpenedAt: meeting.sessionOpenedAt,
        closingTime: meeting.closingTime,
        accountingYear: meeting.accountingYear,
        budgetYear: meeting.budgetYear,
        runningTitle: meeting.runningTitle ?? '',
        type: meeting.type ?? 'ordinaire',
        annexes: meeting.annexes ?? '',
        consultationText,
      },
      resolutions,
      attendance,
      publications,
      ballots,
      ballotDraft,
      correspondence,
      council,
      minutes,
      notifications,
    },
  };
}
