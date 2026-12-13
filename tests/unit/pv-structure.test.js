import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMinutes } from '../../src/pv.js';
import {
  createEmptyMinutes, validateMinutes, fillTemplate, frClock,
  DEFAULT_OPENING_TEXT, DEFAULT_CLOSING_TEXT, DEFAULT_LEGAL_REMARKS, OLD_DEFAULT_CLOSING_TEXT, OLD_DEFAULT_LEGAL_REMARKS,
} from '../../src/minutes.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance, recordAttendanceEvent } from '../../src/attendance.js';
import { startDraft, toutPour, recordBallot } from '../../src/ballots.js';
import { applyAnnualReset } from '../../src/annual-reset.js';

const G = 'Tantièmes Généraux';
const nf = (n) => new Intl.NumberFormat('fr-FR').format(n);
const res = (id, title) => ({ id, title, text: `Texte ${title}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null });

// Weights: Alice 1000 present, Bob 2000 represented by Alice, Carl 1500 correspondence, Dora 2500 absent,
// Emma 1200 absent (arrives before r2, bringing Fred), Fred 1800 absent (then represented by Emma).
function setup() {
  const d = createEmptyDossier();
  d.building = { name: 'Résidence Test', address: '1 rue Exemple, 75000 Ville' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'la salle commune', host: 'Mme Hôte', openingTime: '18:00', sessionOpenedAt: '18:30', closingTime: '21:15', accountingYear: 2025, budgetYear: 2026 };
  const names = ['Alice', 'Bob', 'Carl', 'Dora', 'Emma', 'Fred'];
  const weights = [1000, 2000, 1500, 2500, 1200, 1800];
  d.register = { keys: [G], holders: names.map((n, i) => ({ id: `h${i + 1}`, name: n, lots: [String(i + 1)], weights: { [G]: weights[i] } })) };
  d.resolutions = { nextId: 3, items: [res('r1', 'Première'), res('r2', 'Seconde')] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } });
  d.attendance = a;
  d.correspondence.forms.push({ id: 'f1', holderId: 'h3', receivedOn: '2026-03-01', channel: 'post', sentOn: '', presumeSendDate: false, editionId: null, resolutionId: 'r1', round: 1, choice: 'pour', note: '' });
  return d;
}
function vote(d, id) {
  const r = recordBallot(d, toutPour(startDraft(d, id).draft), { now: new Date(2026, 2, 10, 19, 5) });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}
function withArrival(d) {
  d = vote(d, 'r1');
  const r = recordAttendanceEvent(d.attendance, d.register, {
    kind: 'arrival', subject: { type: 'holder', holderId: 'h5' }, time: '19:30', beforeResolutionId: 'r2',
    changes: [{ holderId: 'h5', after: { status: 'present' } }, { holderId: 'h6', after: { status: 'represented', proxy: { type: 'holder', holderId: 'h5' } } }],
  });
  assert.equal(r.ok, true, r.error);
  d = { ...d, attendance: r.attendance };
  return vote(d, 'r2');
}

test('title block and opening paragraph substitute the placeholders', () => {
  const m = buildMinutes(setup());
  assert.deepEqual(m.intro.title, [
    'Procès-verbal de séance de l\'assemblée générale', 'ordinaire des copropriétaires', 'du 1 rue Exemple, 75000 Ville', 'au titre de l\'année 2025']);
  assert.equal(m.intro.paragraph, 'Le 10 mars 2026 à 18 h 30, sur convocation adressée individuellement à chaque copropriétaire, s\'est déroulée, chez Mme Hôte – la salle commune, l\'assemblée générale ordinaire des copropriétaires du 1 rue Exemple, 75000 Ville, afin de délibérer sur l\'ordre du jour joint à la convocation.');
});

test('templates: unknown placeholders stay as typed, custom text is kept', () => {
  assert.equal(fillTemplate('{date} {inconnu} {heure}', { date: 'D', heure: 'H' }), 'D {inconnu} H');
  assert.equal(frClock('21:15'), '21 h 15');
  const d = setup();
  d.minutes.openingText = 'Réunion du {date} ({bonjour}).';
  assert.equal(buildMinutes(d).intro.paragraph, 'Réunion du 10 mars 2026 ({bonjour}).');
});

test('attendance groups: present, represented, correspondence, absent with counts and weights', () => {
  const m = buildMinutes(setup());
  const g = Object.fromEntries(m.attendance.groups.map((x) => [x.kind, x]));
  assert.deepEqual(m.attendance.groups.map((x) => x.kind), ['present', 'represented', 'correspondence', 'absent']);
  assert.deepEqual([g.present.count, g.present.weight], [1, 1000]);
  assert.deepEqual([g.represented.count, g.represented.weight], [1, 2000]);
  assert.deepEqual(g.represented.holders, [{ name: 'Bob', weight: 2000, proxy: 'Alice' }]);
  assert.deepEqual(g.correspondence.holders.map((h) => h.name), ['Carl']);
  assert.deepEqual([g.absent.count, g.absent.weight], [3, 5500]);
  assert.deepEqual(m.attendance.participating, { count: 2, weight: 3000 });
  assert.deepEqual(m.attendance.total, { count: 6, weight: 10000 });
});

test('a late correspondence form does not make a holder a correspondence voter', () => {
  const d = setup();
  d.correspondence.forms[0].receivedOn = '2026-03-09';
  const g = buildMinutes(d).attendance.groups.find((x) => x.kind === 'correspondence');
  assert.equal(g.count, 0);
});

test('late arrivals and event prose use formatted counts, with the vote they precede', () => {
  const m = buildMinutes(withArrival(setup()));
  assert.deepEqual(m.lateArrivals, [{ label: 'Arrivée au vote 02', people: [
    { name: 'Emma', weight: 1200, proxy: null }, { name: 'Fred', weight: 1800, proxy: 'Emma' }] }]);
  const ev = m.items.find((i) => i.kind === 'event');
  assert.equal(ev.prose, `Arrivée de Emma, qui représente par ailleurs Fred. La feuille de présence fait désormais état de ${nf(6000)}/${nf(10000)} tantièmes généraux et 4/6 copropriétaires présents ou représentés.`);
  // the opening attendance is unchanged by the arrival
  assert.equal(m.attendance.participating.count, 2);
});

test('departure and proxy change prose has no "(s)"', () => {
  let d = setup();
  const rec = (input) => { const r = recordAttendanceEvent(d.attendance, d.register, { beforeResolutionId: null, ...input }); assert.equal(r.ok, true, r.error); d = { ...d, attendance: r.attendance }; };
  rec({ kind: 'proxy-change', subject: { type: 'holder', holderId: 'h2' }, time: '19:10', changes: [{ holderId: 'h2', after: { status: 'represented', proxy: { type: 'external', name: 'Tiers' } } }] });
  rec({ kind: 'departure', subject: { type: 'holder', holderId: 'h1' }, time: '19:20', changes: [{ holderId: 'h1', after: { status: 'absent' } }] });
  d = vote(d, 'r1'); d = vote(d, 'r2');
  const prose = buildMinutes(d).items.filter((i) => i.kind === 'event').map((i) => i.prose);
  assert.match(prose[0], /^Changement de mandataire : Bob est désormais représenté par Tiers\. La feuille de présence fait désormais état de/);
  assert.match(prose[1], /^Départ de Alice\. La feuille/);
  assert.doesNotMatch(prose.join(' '), /\(s\)/);
});

test('closing sentence: default, {heure}, legacy text and old default migration', () => {
  const d = setup();
  assert.equal(buildMinutes(d).closingSentence, 'Sur interpellation du Président, personne ne demandant la parole, la séance est levée à 21 h 15.');
  d.minutes.closingText = 'Fin à {heure} précises.';
  assert.equal(buildMinutes(d).closingSentence, 'Fin à 21 h 15 précises.');
  d.minutes.closingText = 'Le président lève la séance.';
  assert.equal(buildMinutes(d).closingSentence, 'Le président lève la séance.\nLa séance est levée à 21 h 15.');
  const v = validateMinutes({ ...createEmptyMinutes(), closingText: OLD_DEFAULT_CLOSING_TEXT, legalRemarks: OLD_DEFAULT_LEGAL_REMARKS });
  assert.equal(v.minutes.closingText, DEFAULT_CLOSING_TEXT);
  assert.equal(v.minutes.legalRemarks, DEFAULT_LEGAL_REMARKS);
  assert.match(DEFAULT_LEGAL_REMARKS, /deux mois à compter de la notification du procès-verbal d'assemblée, sans ses annexes\. Cette notification est réalisée par le syndic dans le délai d'un mois/);
  const custom = validateMinutes({ ...createEmptyMinutes(), closingText: 'Mon texte', legalRemarks: 'Mes mentions' });
  assert.equal(custom.minutes.closingText, 'Mon texte');
  assert.equal(custom.minutes.legalRemarks, 'Mes mentions');
});

test('old backups without openingText import with the default; custom opening survives a round trip and the annual reset', () => {
  const d = setup();
  d.correspondence.forms = []; // the hand-made form above has no published edition
  const old = JSON.parse(JSON.stringify(d));
  delete old.minutes.openingText;
  const v = validateDossier(old);
  assert.equal(v.ok, true, v.errors?.join());
  assert.equal(v.dossier.minutes.openingText, DEFAULT_OPENING_TEXT);
  d.minutes.openingText = 'Texte {date} propre à l\'immeuble.';
  const rt = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(rt.dossier.minutes.openingText, d.minutes.openingText);
  assert.equal(validateMinutes({ ...createEmptyMinutes(), openingText: 3 }).ok, false);
  assert.equal(applyAnnualReset(d).minutes.openingText, d.minutes.openingText);
});

test('signatures: three columns, second scrutateur under the centre, syndic as 4th position', () => {
  const d = setup();
  d.minutes.roles = { president: 'Pierre', scrutateur1: 'Sonia', scrutateur2: 'Serge', secretary: 'Sara', syndic: 'Syl', syndicIsSecretary: false, additionalSyndicBlock: true };
  const s = buildMinutes(d).signatures;
  assert.deepEqual(s.scrutateurs, { role: 'Les Scrutateurs', names: ['Sonia', 'Serge'] });
  assert.deepEqual([s.president.role, s.secretary.role, s.syndic.role], ['Le président', 'Le secrétaire', 'Le syndic']);
});

test('opening paragraph uses the session opening time, not the convened time; empty shows the placeholder', () => {
  const d = setup();
  assert.match(buildMinutes(d).intro.paragraph, /à 18 h 30,/);
  d.meeting.sessionOpenedAt = '';
  assert.match(buildMinutes(d).intro.paragraph, /à \(heure non renseignée\),/);
});

test('PV title and default opening text follow the type of AG; a custom text is not rewritten', () => {
  const d = setup();
  d.meeting.type = 'extraordinaire';
  const m = buildMinutes(d);
  assert.equal(m.intro.title[1], 'extraordinaire des copropriétaires');
  assert.match(m.intro.paragraph, /l'assemblée générale extraordinaire des copropriétaires du 1 rue Exemple/);
  assert.equal(m.header.meetingType, 'extraordinaire');
  d.minutes.openingText = 'AG annuelle {type}.';
  assert.equal(buildMinutes(d).intro.paragraph, 'AG annuelle extraordinaire.');
  d.minutes.openingText = 'Ancien texte : assemblée générale annuelle.';
  assert.equal(buildMinutes(d).intro.paragraph, 'Ancien texte : assemblée générale annuelle.');
});
