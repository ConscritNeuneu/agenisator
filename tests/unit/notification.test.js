import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notificationDocuments, allNotificationDocuments } from '../../src/notification.js';
import { buildMinutes } from '../../src/pv.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { setEntry, createEmptyAttendance } from '../../src/attendance.js';
import { startDraft, setChoice, recordBallot, confirmCollege, toutPour, startSecondRound } from '../../src/ballots.js';
import { publishAgenda } from '../../src/publications.js';

const KEY = 'Tantièmes Généraux';
const res = (id, title, o = {}) => ({ id, title, text: `Texte ${title}`, rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null, templateId: null, ...o });
const NOW = new Date(2026, 2, 10, 19, 5);

// h1 present, h2 represented by h1, h3 absent, h4 present, h5 present, h6 present (weight 0 outside the key? no: ordinary).
function setup() {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', address: '1 rue Exemple', defaultAddress: '1 rue Exemple\n75000 Ville' };
  d.syndic = { ...d.syndic, name: 'Syndic Exemple', volunteer: false, sentFrom: 'Ville' };
  d.meeting = { ...d.meeting, date: '2026-03-10', accountingYear: 2025 };
  d.register = { keys: [KEY], holders: [100, 100, 100, 100, 100].map((w, i) => ({ id: `h${i + 1}`, name: `Copro ${i + 1}`, lots: [String(i + 1)], weights: { [KEY]: w } })) };
  d.resolutions = { nextId: 6, items: [res('r1', 'Adoptée'), res('r2', 'Rejetée'), res('r3', 'Information', { rule: 'information' }), res('r4', 'Retirée', { completion: 'dismissed', dismissReason: 'Devis manquant' }), res('r5', 'Sans vote')] };
  let a = createEmptyAttendance();
  a = setEntry(a, 'h1', { status: 'present' });
  a = setEntry(a, 'h2', { status: 'represented', proxy: { type: 'holder', holderId: 'h1' } });
  a = setEntry(a, 'h4', { status: 'present' });
  a = setEntry(a, 'h5', { status: 'present' });
  d.attendance = a;
  return d;
}
function vote(d, id, choices) {
  let draft = startDraft(d, id).draft;
  for (const [h, c] of Object.entries(choices)) draft = setChoice(draft, h, c);
  const r = recordBallot(d, confirmCollege(toutPour(draft)), { now: NOW });
  assert.equal(r.ok, true, r.error);
  return r.dossier;
}
const published = (d) => {
  const r = publishAgenda(d.publications, d, { notifiedAt: '2026-02-10', now: NOW.toISOString() });
  assert.equal(r.status, 'created');
  return { ...d, publications: r.publications };
};
const point = (docs, label) => docs.points.find((p) => p.printLabel === label);
const OPTS = { today: '2026-03-20' };

function scenario() {
  let d = setup();
  // r1 adopted: pour h1+h2 (200), contre h4 (100), abstention h5; h3 absent.
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'abstention' });
  // r2 rejected: contre h1+h2 (200), pour h4 (100); h5 abstains; h3 absent.
  d = vote(d, 'r2', { h1: 'contre', h2: 'contre', h4: 'pour', h5: 'abstention' });
  return d;
}

test('adopted point: contre voter is opposant, pour voter and abstainer have no status, absent is défaillant', () => {
  const d = scenario();
  const doc = (id) => point(notificationDocuments(d, id, OPTS), '01');
  assert.deepEqual([doc('h1').vote, doc('h1').status], ['pour', null]);
  assert.deepEqual([doc('h2').vote, doc('h2').status], ['pour', null]);
  assert.deepEqual([doc('h3').vote, doc('h3').status], ['absent', 'defaillant']);
  assert.deepEqual([doc('h4').vote, doc('h4').status], ['contre', 'opposant']);
  assert.deepEqual([doc('h5').vote, doc('h5').status], ['abstention', null]);
  assert.equal(doc('h1').kind, 'ballot');
  assert.equal(doc('h1').outcome, 'Résolution adoptée');
});

test('rejected point: pour voter is opposant to the rejection, contre voter is not', () => {
  const d = scenario();
  const doc = (id) => point(notificationDocuments(d, id, OPTS), '02');
  assert.equal(doc('h1').outcome, 'Résolution rejetée');
  assert.deepEqual([doc('h1').vote, doc('h1').status], ['contre', null]);
  assert.deepEqual([doc('h4').vote, doc('h4').status], ['pour', 'opposant']);
  assert.deepEqual([doc('h3').vote, doc('h3').status], ['absent', 'defaillant']);
});

test('present non-voter and correspondence défaillant are told apart', () => {
  const d = scenario();
  const snap = d.ballots.items.find((s) => s.resolutionId === 'r1');
  snap.entries.find((e) => e.holderId === 'h5').choice = null;
  const h3 = snap.entries.find((e) => e.holderId === 'h3');
  h3.correspondence = { treatment: 'defaillant', choice: 'pour' };
  const doc = (id) => point(notificationDocuments(d, id, OPTS), '01');
  assert.deepEqual([doc('h5').vote, doc('h5').status], ['not-participating', null]);
  assert.deepEqual([doc('h3').vote, doc('h3').status], ['correspondence-defaillant', 'defaillant']);
});

test('correspondence défaillant: amendment keeps its own vote, other causes are neutral', () => {
  const d = scenario();
  const snap = d.ballots.items.find((s) => s.resolutionId === 'r1');
  snap.entries.find((e) => e.holderId === 'h5').choice = null;
  const h3 = snap.entries.find((e) => e.holderId === 'h3');
  const doc = () => point(notificationDocuments(d, 'h3', OPTS), '01');
  h3.correspondence = { treatment: 'defaillant', choice: null, overridden: true };
  assert.deepEqual([doc().vote, doc().status], ['correspondence-assimilated', 'defaillant']);
  h3.correspondence = { treatment: 'defaillant', choice: null, candidateConfirmation: true };
  assert.deepEqual([doc().vote, doc().status], ['correspondence-assimilated', 'defaillant']);
  h3.correspondence = { treatment: 'defaillant', choice: null, overridden: false };
  assert.deepEqual([doc().vote, doc().status], ['correspondence-defaillant', 'defaillant']);
});

test('a holder outside the college is not concerned, with no status', () => {
  const d = scenario();
  for (const e of d.ballots.items.find((s) => s.resolutionId === 'r1').entries) if (e.holderId === 'h3') e.inCollege = false;
  const p = point(notificationDocuments(d, 'h3', OPTS), '01');
  assert.deepEqual([p.vote, p.status], ['not-concerned', null]);
});

test('a holder missing from the recorded ballot is not registered yet, with no status', () => {
  const d = scenario();
  d.register.holders.push({ id: 'h6', name: 'Copro 6', lots: ['6'], weights: { [KEY]: 100 } });
  const p = point(notificationDocuments(d, 'h6', OPTS), '01');
  assert.deepEqual([p.vote, p.status], ['not-registered', null]);
});

test('other point kinds: information, dismissed, nothing recorded', () => {
  const d = scenario();
  const docs = notificationDocuments(d, 'h1', OPTS);
  assert.deepEqual(docs.points.map((p) => [p.printLabel, p.kind]), [['01', 'ballot'], ['02', 'ballot'], ['03', 'information'], ['04', 'dismissed'], ['05', 'none']]);
  assert.equal(point(docs, '04').withdrawal, 'Ce point a été retiré de l\'ordre du jour (motif : Devis manquant).');
  assert.equal(point(docs, '03').status, null);
  assert.equal(point(docs, '05').status, null);
});

test('formal block is required only for an opposant or défaillant, and lists the points', () => {
  const d = scenario();
  const h1 = notificationDocuments(d, 'h1', OPTS);
  assert.equal(h1.formalRequired, false);
  assert.equal(h1.formal, false);
  assert.deepEqual(h1.concerned, []);
  const h4 = notificationDocuments(d, 'h4', OPTS);
  assert.equal(h4.formalRequired, true);
  assert.equal(h4.formal, true);
  assert.deepEqual(h4.concerned.map((p) => p.printLabel), ['01', '02']);
  const h5 = notificationDocuments(d, 'h5', OPTS);
  assert.equal(h5.formalRequired, false);
});

test('a forced flag adds the block; an unticked flag never removes a required one', () => {
  const d = scenario();
  d.notifications = { h5: { notifiedOn: null, forceFormal: true }, h4: { notifiedOn: null, forceFormal: false } };
  const h5 = notificationDocuments(d, 'h5', OPTS);
  assert.deepEqual([h5.formalRequired, h5.formalForced, h5.formal], [false, true, true]);
  const h4 = notificationDocuments(d, 'h4', OPTS);
  assert.deepEqual([h4.formalRequired, h4.formalForced, h4.formal], [true, false, true]);
});

test('letter header: recipient, syndic signature, date and meeting', () => {
  let d = scenario();
  d.register.holders[0].mailName = 'M. et Mme Un';
  d.register.holders[0].address = '3 rue B';
  d.register.holders[0].grammaticalForm = 'plural';
  const docs = notificationDocuments(d, 'h1', OPTS);
  assert.deepEqual(docs.recipient, ['M. et Mme Un', '3 rue B']);
  assert.equal(docs.holder.grammaticalForm, 'plural');
  assert.equal(docs.signature, 'Syndic Exemple, syndic');
  assert.equal(docs.letterDate, '2026-03-20');
  assert.equal(docs.meeting.date, '2026-03-10');
  assert.deepEqual(notificationDocuments(d, 'h2', OPTS).recipient, ['Copro 2', '1 rue Exemple', '75000 Ville']);
  assert.equal(notificationDocuments(d, 'nope', OPTS), null);
});

test('the point list follows the notified agenda, not later edits of the working text', () => {
  let d = published(setup());
  d = vote(d, 'r1', { h1: 'pour', h4: 'pour' });
  d.resolutions.items[0].title = 'Titre modifié';
  assert.equal(point(notificationDocuments(d, 'h1', OPTS), '01').title, 'Adoptée');
});

test('passerelle second round is the deciding ballot; statuses follow it', () => {
  let d = setup();
  d.resolutions.items[0].rule = 'art25';
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'contre' });
  const first = d.ballots.items.find((s) => s.resolutionId === 'r1');
  assert.equal(first.adopted, false);
  const second = startSecondRound(d, 'r1');
  assert.ok(second.draft, second.error);
  let draft = second.draft;
  draft = setChoice(draft, 'h1', 'pour');
  draft = setChoice(draft, 'h2', 'pour');
  draft = setChoice(draft, 'h4', 'contre');
  draft = setChoice(draft, 'h5', 'pour');
  const rec = recordBallot(d, confirmCollege(draft), { now: NOW });
  assert.equal(rec.ok, true, rec.error);
  d = rec.dossier;
  const p = point(notificationDocuments(d, 'h4', OPTS), '01');
  assert.equal(p.outcome, 'Résolution adoptée');
  assert.deepEqual([p.vote, p.status], ['contre', 'opposant']);
});

test('every opposant and défaillant matches the names of the PV', () => {
  const d = scenario();
  const minutes = buildMinutes(d);
  const docs = allNotificationDocuments(d, OPTS);
  assert.deepEqual(docs.map((x) => x.holder.id), d.register.holders.map((h) => h.id));
  for (const item of minutes.items.filter((i) => i.ballot)) {
    const label = item.printLabel;
    const names = (status) => docs.filter((x) => point(x, label).status === status).map((x) => x.holder.name);
    assert.deepEqual(names('opposant').sort(), item.ballot.namedOpposition.holders.map((h) => h.name).sort(), `opposants ${label}`);
    // The PV only names correspondence défaillants; absent holders are counted, not named.
    const absent = docs.filter((x) => point(x, label).vote === 'absent').map((x) => x.holder.name);
    assert.deepEqual(names('defaillant').sort(), [...absent, ...item.ballot.defaillants.map((h) => h.name)].sort(), `défaillants ${label}`);
  }
});

// ---- Council candidates and no-decision points (ticket 115) ----
import { addCandidate, recordCouncilReview } from '../../src/council.js';
import { recordNoDecision, recordLinkedBallot } from '../../src/corrections.js';
import { startRevote } from '../../src/ballots.js';
import { addForm } from '../../src/correspondence.js';
import { applyRestrictedEdit, restrictedDraft } from '../../src/register-restricted.js';
import { notificationContent } from '../../src/notification-wording.js';

function councilDossier() {
  let d = setup();
  d.resolutions = { nextId: 3, items: [res('r1', 'Désignation du conseil', { rule: 'art25', completion: 'done' }), res('r2', 'Point sans décision')] };
  const ids = [];
  for (const n of ['Alice', 'Bob']) { const r = addCandidate(d.council, d.register, { name: n }); d = { ...d, council: r.council }; ids.push(r.candidate.id); }
  // Alice: pour h1,h2 (200) h4,h5 (200) = 400 > 250 adopted; h3 absent. Bob: h1,h2 pour, h4,h5 contre = 200: rejected.
  const cand = (dos, id, choices) => {
    let draft = startDraft(dos, 'r1', { candidateId: id }).draft;
    for (const [h, c] of Object.entries(choices)) draft = setChoice(draft, h, c);
    const r = recordBallot(dos, confirmCollege(draft), { now: NOW });
    assert.equal(r.ok, true, r.error);
    return r.dossier;
  };
  d = cand(d, ids[0], { h1: 'pour', h2: 'pour', h4: 'pour', h5: 'contre' });
  d = cand(d, ids[1], { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'contre' });
  const rev = recordCouncilReview(d, 'r1', { seats: 1, electedIds: [ids[0]], ineligibleIds: [], confirmed: true });
  assert.equal(rev.ok, true, rev.error);
  return rev.dossier;
}

test('council point lists each candidate with its result, the holder\'s vote and status', () => {
  const d = councilDossier();
  const p = (id) => point(notificationDocuments(d, id, OPTS), '01');
  assert.equal(p('h1').kind, 'council');
  assert.deepEqual(p('h1').candidates.map((c) => [c.name, c.outcome, c.vote, c.status]), [['Alice', 'elected', 'pour', null], ['Bob', 'not-elected', 'pour', 'opposant']]);
  assert.deepEqual(p('h4').candidates.map((c) => [c.vote, c.status]), [['pour', null], ['contre', null]]);
  assert.deepEqual(p('h5').candidates.map((c) => [c.vote, c.status]), [['contre', 'opposant'], ['contre', null]]);
  assert.deepEqual(p('h3').candidates.map((c) => [c.vote, c.status]), [['absent', 'defaillant'], ['absent', 'defaillant']]);
  assert.equal(p('h5').status, 'opposant');
  assert.equal(p('h3').status, 'defaillant');
  assert.equal(notificationDocuments(d, 'h5', OPTS).formalRequired, true);
});

test('council rows and the formal list name the candidates concerned', () => {
  const d = councilDossier();
  const c = notificationContent(notificationDocuments(d, 'h5', OPTS));
  const rows = c.rows.filter((r) => r.label === '01');
  assert.deepEqual(rows.map((r) => [r.title, r.result, r.vote, r.status]), [
    ['Désignation du conseil – Alice', 'Élu(e)', 'Contre', 'Opposant(e)'],
    ['Désignation du conseil – Bob', 'Non élu(e)', 'Contre', ''],
  ]);
  assert.ok(c.formal.concerned.includes('01 – Désignation du conseil – Alice (Opposant(e))'));
  assert.equal(c.formal.concerned.some((t) => t.includes('Bob')), false);
});

test('no-decision point states the absence of decision with its reason, no vote or status', () => {
  let d = councilDossier();
  const r = recordNoDecision(d, 'r2', { reason: 'Quorum insuffisant' }, { now: NOW });
  assert.equal(r.ok, true, r.error);
  d = r.dossier;
  const docs = notificationDocuments(d, 'h3', OPTS);
  const p = point(docs, '02');
  assert.deepEqual([p.kind, p.vote, p.status, p.reason], ['no-decision', null, null, 'Quorum insuffisant']);
  const row = notificationContent(docs).rows.find((x) => x.label === '02');
  assert.equal(row.result, 'Aucune décision (motif : Quorum insuffisant).');
});

// ---- Letter-level cases of the ticket (115) ----
const statusOf = (d, holder, label) => { const p = point(notificationDocuments(d, holder, OPTS), label); return [p.vote, p.status]; };

test('a ballot replaced by a linked revote is ignored; statuses follow the operative ballot', () => {
  let d = vote(setup(), 'r1', { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'abstention' });
  assert.deepEqual(statusOf(d, 'h4', '01'), ['contre', 'opposant']);
  const first = d.ballots.items[0];
  let draft = startRevote(d, first.id).draft;
  draft = setChoice(draft, 'h4', 'pour');
  draft = setChoice(draft, 'h5', 'contre');
  const r = recordLinkedBallot(d, draft, { linkedTo: first.id, operative: 'new', reason: 'Vote à refaire' }, { now: NOW });
  assert.equal(r.ok, true, r.error);
  d = r.dossier;
  assert.deepEqual(statusOf(d, 'h4', '01'), ['pour', null]);
  assert.deepEqual(statusOf(d, 'h5', '01'), ['contre', 'opposant']);
});

test('competing resolutions each get their own outcome and the holder\'s own status', () => {
  let d = setup();
  d.resolutions.items[0].competitionId = 'c1';
  d.resolutions.items[1].competitionId = 'c1';
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'pour', h5: 'contre' });
  d = vote(d, 'r2', { h1: 'contre', h2: 'contre', h4: 'pour', h5: 'contre' });
  const docs = notificationDocuments(d, 'h4', OPTS);
  assert.deepEqual([point(docs, '01').outcome, point(docs, '01').status], ['Résolution adoptée', null]);
  assert.deepEqual([point(docs, '02').outcome, point(docs, '02').status], ['Résolution rejetée', 'opposant']);
});

test('a correspondence « pour » on a non-amended resolution counts as pour, not défaillant', () => {
  let d = published(setup());
  const f = addForm(d.correspondence, d, { holderId: 'h3', receivedOn: '2026-03-05', channel: 'post', resolutionId: 'r1', round: 1, choice: 'pour' });
  assert.equal(f.ok, true, f.error);
  d = { ...d, correspondence: f.correspondence };
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'abstention' });
  assert.deepEqual(statusOf(d, 'h3', '01'), ['pour', null]);
});

test('a holder split before any ballot: both holders get correct statuses on later ballots', () => {
  let d = setup();
  d.register = { ...d.register, holders: d.register.holders.map((h) => (h.id === 'h4' ? { ...h, lots: ['4', '40'] } : h)) };
  const r = applyRestrictedEdit(d, restrictedDraft(d.register), { holderId: 'h4', lots: ['40'], name: 'Acheteur', address: '', weights: { [KEY]: '40' } });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  d = r.dossier;
  const newId = d.register.holders.find((h) => h.name === 'Acheteur').id;
  d.attendance = setEntry(d.attendance, newId, { status: 'present' });
  d = vote(d, 'r1', { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'abstention', [newId]: 'pour' });
  assert.deepEqual(statusOf(d, 'h4', '01'), ['contre', 'opposant']);
  assert.deepEqual(statusOf(d, newId, '01'), ['pour', null]);
  assert.deepEqual(statusOf(d, 'h3', '01'), ['absent', 'defaillant']);
});

test('PV cross-check on council candidates and a passerelle second round', () => {
  const d = councilDossier();
  const docs = allNotificationDocuments(d, OPTS);
  const pv = buildMinutes(d);
  const council = pv.items.find((i) => i.council).council;
  assert.equal(council.candidates.length, 2);
  for (const c of council.candidates) {
    const mine = (x) => x.holder && point(x, '01').candidates.find((k) => k.name === c.name);
    const names = (status) => docs.filter((x) => mine(x).status === status).map((x) => x.holder.name).sort();
    assert.deepEqual(names('opposant'), c.ballot.namedOpposition.holders.map((h) => h.name).sort(), `opposants ${c.name}`);
    const absent = docs.filter((x) => mine(x).vote === 'absent').map((x) => x.holder.name);
    assert.deepEqual(names('defaillant'), [...absent, ...c.ballot.defaillants.map((h) => h.name)].sort(), `défaillants ${c.name}`);
  }
  // Passerelle: the PV's second round is the one the letter follows.
  let p = setup();
  p.resolutions.items[0].rule = 'art25';
  p = vote(p, 'r1', { h1: 'pour', h2: 'pour', h4: 'contre', h5: 'contre' });
  let draft = startSecondRound(p, 'r1').draft;
  for (const [h, c] of Object.entries({ h1: 'pour', h2: 'pour', h4: 'contre', h5: 'pour' })) draft = setChoice(draft, h, c);
  p = recordBallot(p, confirmCollege(draft), { now: NOW }).dossier;
  const second = buildMinutes(p).items.filter((i) => i.ballot && i.round === 2)[0].ballot;
  const pdocs = allNotificationDocuments(p, OPTS);
  assert.deepEqual(pdocs.filter((x) => point(x, '01').status === 'opposant').map((x) => x.holder.name).sort(), second.namedOpposition.holders.map((h) => h.name).sort());
});
