// Meeting phase shared by the features that depend on the lifecycle. Pure, no DOM, no storage.
// 'preparation': nothing notified; 'notified': agenda snapshot exists, session not opened;
// 'started': the actual session opening time is filled in.
export function meetingPhase(dossier) {
  if (dossier.meeting?.sessionOpenedAt) return 'started';
  return dossier.publications?.notified ? 'notified' : 'preparation';
}

export const PHASE_LABELS = { preparation: 'Préparation', notified: 'Notifié', started: 'Séance ouverte' };

// Warnings only, never locks. `view` is a nav view id; `notifiedDate` is the French display date.
export function phaseWarnings(dossier, view, formatDate = (d) => d) {
  const phase = meetingPhase(dossier);
  if (view === 'assemblee' && phase === 'preparation') return ["L'ordre du jour n'a pas encore été notifié."];
  if (view === 'preparation' && phase !== 'preparation') {
    const out = [];
    // The session may have been opened without any notification (nudges only): then no notified-agenda line.
    const notified = dossier.publications?.notified;
    if (notified) out.push(`L'ordre du jour a été notifié le ${formatDate(notified.notifiedAt)} : une nouvelle publication remplacera l'ordre du jour notifié. Les liasses déjà imprimées ne correspondront plus.`);
    if (phase === 'started') out.push('La séance est ouverte : ne modifiez la préparation que pour corriger une erreur.');
    return out;
  }
  return [];
}
