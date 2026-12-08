// Meeting phase shared by the features that depend on the lifecycle. Pure, no DOM, no storage.
// 'preparation': nothing notified; 'notified': agenda snapshot exists, session not opened;
// 'started': the actual session opening time is filled in.
export function meetingPhase(dossier) {
  if (dossier.meeting?.sessionOpenedAt) return 'started';
  return dossier.publications?.notified ? 'notified' : 'preparation';
}
