// Pure annual reset: prepares next year's AG from the current dossier. No DOM, no storage.
import { normalizeGroups, removeResolutions, sectionsOf } from './resolutions.js';
import { createEmptyDossier, prefillVenue } from './dossier.js';
import { createEmptyAttendance } from './attendance.js';
import { createEmptyBallots } from './ballots.js';
import { createEmptyCorrespondence } from './correspondence.js';
import { createEmptyPublications } from './publications.js';
import { createEmptyMinutes } from './minutes.js';
import { createEmptyCouncil } from './council.js';
import { createEmptyNotifications } from './notification-record.js';
import { nf } from './vote-wording.js';

export function applyAnnualReset(dossier) {
  const d = structuredClone(dossier);
  // Headings are kept; those anchored to a removed resolution move to the next remaining one.
  const pruned = removeResolutions(d.resolutions, (r) => !r.recurrent);
  const kept = { ...pruned, items: pruned.items.map(({ dismissReason: _reason, ...r }) => ({ ...r, completion: 'draft' })) };
  return prefillVenue({
    ...d,
    meeting: createEmptyDossier().meeting,
    resolutions: normalizeGroups(kept),
    attendance: createEmptyAttendance(),
    publications: createEmptyPublications(),
    ballots: createEmptyBallots(),
    ballotDraft: null,
    correspondence: createEmptyCorrespondence(),
    council: createEmptyCouncil(),
    notifications: createEmptyNotifications(),
    // Meeting-specific minutes fields are cleared; the legal remarks and closing wording are building-specific.
    minutes: { ...createEmptyMinutes(), legalRemarks: d.minutes.legalRemarks, openingText: d.minutes.openingText, closingText: d.minutes.closingText },
    registerReviewPending: true,
  });
}

const HONORIFIC = /\b(?:M\.|Mme|Mlle|Monsieur|Madame|Mademoiselle)\s+\p{Lu}[\p{L}'-]+/u;
const YEAR = /\b(?:19|20)\d{2}\b/;
const AMOUNT = /\d[\d\s.,  ]*\s*(?:€|euros?\b|EUR\b)/i;

// Literal values worth a manual look before reuse. Placeholders such as [ANNÉE] are not flagged.
export function findLiteralValues(text, holderNames = []) {
  const found = [];
  const add = (kind, re) => { const m = re.exec(text); if (m) found.push({ kind, excerpt: m[0].trim() }); };
  add('year', YEAR);
  add('amount', AMOUNT);
  const lower = text.toLowerCase();
  const holder = holderNames.find((n) => n.trim().length >= 3 && lower.includes(n.trim().toLowerCase()));
  if (holder) found.push({ kind: 'name', excerpt: holder.trim() });
  else add('name', HONORIFIC);
  return found;
}

const plural = (n, one, many) => `${nf(n)} ${n > 1 ? many : one}`;

// What survives and what is cleared, for the confirmation preview.
export function previewAnnualReset(dossier) {
  const items = dossier.resolutions.items;
  const next = applyAnnualReset(dossier);
  const removed = items.filter((r) => !r.recurrent);
  const holders = dossier.register.holders;
  const count = (v) => (v ? v.length : 0);
  const ballots = dossier.ballots.items.length;
  const cleared = [
    'Date, lieu, hôte, heures, exercice comptable, année du budget, titre courant (pied de page), type d\'assemblée (remis à « ordinaire »), documents annexés à la convocation et texte de consultation des pièces (remis au texte par défaut).',
    dossier.publications.notified ? "L'ordre du jour notifié." : "Aucun ordre du jour notifié.",
    `${plural(ballots, 'scrutin ou enregistrement de vote', 'scrutins ou enregistrements de vote')} (résultats, corrections, ajustements manuels, décisions sans vote).`,
    `${plural(count(dossier.correspondence.forms), 'formulaire de correspondance', 'formulaires de correspondance')} et leurs traitements.`,
    `${plural(Object.keys(dossier.notifications ?? {}).length, 'date de notification ou notification formelle forcée', 'dates de notification ou notifications formelles forcées')} (tableau « Après l\'AG »).`,
    `Présences, mandats et ${plural(count(dossier.attendance.events), 'événement de présence', 'événements de présence')}.`,
    `${plural(count(dossier.council.candidates), 'candidat au conseil syndical', 'candidats au conseil syndical')}.`,
    'Rôles du bureau, réserves, incidents et notes du procès-verbal (à l\'exception des mentions légales et du texte de clôture).',
    `${plural(removed.length, 'résolution non récurrente retirée', 'résolutions non récurrentes retirées')}.`,
  ];
  const retained = [
    'Immeuble : nom, adresse, adresse postale par défaut, lieu et hôte habituels (préremplis dans la nouvelle assemblée).',
    'Syndic : nom, courriel, adresse, mention « bénévole », ville d\'envoi.',
    'Mentions légales et texte de clôture du procès-verbal, propres à l\'immeuble.',
    `Registre de vote : ${plural(holders.length, 'copropriétaire', 'copropriétaires')} (à relire avant usage).`,
    'Registre : courriel, mode de notification et date du choix de chaque copropriétaire.',
    `${plural(next.resolutions.items.length, 'résolution récurrente conservée', 'résolutions récurrentes conservées')}, avec leur ordre, leurs groupes, leur règle et leur clé ; toutes repassent en brouillon.`,
    ...(sectionsOf(next.resolutions).length ? [`${plural(sectionsOf(next.resolutions).length, 'intertitre conservé', 'intertitres conservés')} de l'ordre du jour.`] : []),
  ];
  const names = holders.map((h) => h.name);
  const flags = [];
  const groupSeen = new Set();
  for (const r of next.resolutions.items) {
    const fields = [['title', r.title], ['preamble', r.preamble ?? ''], ['text', r.text]];
    // A group name is checked once, on behalf of the first member of its group.
    if (r.groupId && !groupSeen.has(r.groupId)) {
      groupSeen.add(r.groupId);
      fields.push(['groupTitle', next.resolutions.groupTitles?.[r.groupId] ?? '']);
    }
    for (const [field, value] of fields) {
      for (const f of findLiteralValues(value, names)) flags.push({ resolutionId: r.id, title: r.title, field, kind: f.kind, excerpt: f.excerpt });
    }
  }
  for (const s of sectionsOf(next.resolutions)) {
    for (const f of findLiteralValues(s.title, names)) flags.push({ resolutionId: s.id, title: s.title, field: 'sectionTitle', kind: f.kind, excerpt: f.excerpt });
  }
  return { retained, cleared, removedResolutions: removed.map((r) => r.title), flags, registerReview: true };
}
