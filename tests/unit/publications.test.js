import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyPublications, publishAgenda, compareToNotified, resolutionNotifiedState, diffLines, validatePublications,
} from '../../src/publications.js';
import { agendaFromNotified, buildAgenda } from '../../src/agenda.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { insertResolution, updateResolution, deleteResolution, groupWithNext } from '../../src/resolutions.js';
import { applyRegister } from '../../src/register.js';

function dossierWith(fields) {
  const d = createEmptyDossier();
  d.building = { name: 'Résidence Test', address: '1 rue Exemple' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'Salle' };
  let list = d.resolutions;
  for (const f of fields) list = insertResolution(list, list.items.length, { completion: 'ready', ...f }).list;
  d.resolutions = list;
  return d;
}
const NOW = '2026-02-01T10:00:00.000Z';
const opts = (extra = {}) => ({ notifiedAt: '2026-02-01', now: NOW, ...extra });

test('first publication freezes order, groups, text and settings', () => {
  let d = dossierWith([{ title: 'A', text: 'x' }, { title: 'B' }, { title: 'C' }]);
  d.resolutions = groupWithNext(d.resolutions, d.resolutions.items[0].id).list;
  const r = publishAgenda(d.publications ?? createEmptyPublications(), d, opts());
  assert.equal(r.status, 'created');
  const e = r.publications.notified;
  assert.equal(e.notifiedAt, '2026-02-01');
  assert.deepEqual(e.items.map((i) => i.label), ['1-A', '1-B', '2']);
  assert.equal(e.header.date, '2026-03-10');
  assert.equal(e.items[0].text, 'x');
});

test('republishing unchanged content creates nothing', () => {
  const d = dossierWith([{ title: 'A' }]);
  const first = publishAgenda(createEmptyPublications(), d, opts()).publications;
  const again = publishAgenda(first, d, opts({ notifiedAt: '2026-02-05' }));
  assert.equal(again.status, 'unchanged');
  assert.deepEqual(again.publications, first);
});

test('changed content needs confirmation; unconfirmed creates nothing; confirmed replaces the single snapshot', () => {
  const d = dossierWith([{ title: 'A', text: 'old' }]);
  const first = publishAgenda(createEmptyPublications(), d, opts()).publications;
  d.resolutions = updateResolution(d.resolutions, 'r1', { text: 'new' });
  const ask = publishAgenda(first, d, opts());
  assert.equal(ask.status, 'needs-confirmation');
  assert.deepEqual(ask.publications, first);
  const ok = publishAgenda(first, d, opts({ confirmReplace: true, notifiedAt: '2026-02-20' }));
  assert.equal(ok.status, 'replaced');
  assert.equal(ok.publications.notified.items[0].text, 'new');
  assert.equal(ok.publications.notified.notifiedAt, '2026-02-20');
  assert.deepEqual(Object.keys(ok.publications), ['notified']);
});

test('publication needs a real notification date', () => {
  const d = dossierWith([{ title: 'A' }]);
  assert.equal(publishAgenda(createEmptyPublications(), d, opts({ notifiedAt: '' })).status, 'invalid');
  assert.equal(publishAgenda(createEmptyPublications(), d, opts({ notifiedAt: '2026-02-30' })).status, 'invalid');
});

test('edition is independent of later working edits', () => {
  const d = dossierWith([{ title: 'A', text: 'old' }]);
  const pubs = publishAgenda(createEmptyPublications(), d, opts()).publications;
  d.resolutions = updateResolution(d.resolutions, 'r1', { title: 'Changé', text: 'new' });
  assert.equal(pubs.notified.items[0].title, 'A');
});

test('comparison flags modified, added and removed items against the notified edition', () => {
  const d = dossierWith([{ title: 'A', text: 'l1\nl2' }, { title: 'B' }, { title: 'C' }]);
  const pubs = publishAgenda(createEmptyPublications(), d, opts()).publications;
  const ed = pubs.notified;
  assert.ok(compareToNotified(d, ed).items.every((i) => i.status === 'unchanged'));
  d.resolutions = updateResolution(d.resolutions, 'r1', { text: 'l1\nl2 modifié' });
  d.resolutions = deleteResolution(d.resolutions, 'r2');
  d.resolutions = insertResolution(d.resolutions, 0, { title: 'Neuf', completion: 'ready' }).list;
  const c = compareToNotified(d, ed);
  const byTitle = Object.fromEntries(c.items.map((i) => [i.working.title, i]));
  assert.equal(byTitle.A.status, 'modified');
  assert.equal(byTitle.C.status, 'unchanged');
  assert.equal(byTitle.Neuf.status, 'added');
  assert.deepEqual(c.removed.map((r) => r.title), ['B']);
  assert.deepEqual(byTitle.A.textDiff.map((s) => s.type), ['same', 'removed', 'added']);
  assert.equal(byTitle.A.notified.text, 'l1\nl2');
});

test('diffLines marks removed and added lines', () => {
  assert.deepEqual(diffLines('a\nb', 'a\nc'), [
    { type: 'same', text: 'a' }, { type: 'removed', text: 'b' }, { type: 'added', text: 'c' },
  ]);
  assert.deepEqual(diffLines('', 'x'), [{ type: 'added', text: 'x' }]);
});

test('a frozen edition prints after the working item is deleted', () => {
  const d = dossierWith([{ title: 'A', text: 'old' }]);
  const pubs = publishAgenda(createEmptyPublications(), d, opts()).publications;
  const before = agendaFromNotified(pubs.notified);
  d.resolutions = updateResolution(d.resolutions, 'r1', { text: 'new' });
  d.resolutions = deleteResolution(d.resolutions, 'r1');
  const after = agendaFromNotified(pubs.notified);
  assert.deepEqual(after, before);
  assert.equal(after.items[0].title, 'A');
  assert.equal(after.header.date, '2026-03-10');
  assert.deepEqual(after.items[0].blocks, [{ type: 'paragraph', lines: ['old'] }]);
  assert.deepEqual(after.items.map((i) => i.label), buildAgenda(dossierWith([{ title: 'A', text: 'old' }])).items.map((i) => i.label));
});

test('publications survive validateDossier round trip and bad data is rejected', () => {
  const d = dossierWith([{ title: 'A' }]);
  d.publications = publishAgenda(createEmptyPublications(), d, opts()).publications;
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true);
  assert.deepEqual(v.dossier.publications, d.publications);
  const bad = structuredClone(d);
  bad.publications.notified.items[0].title = 5;
  assert.equal(validateDossier(bad).ok, false);
  assert.equal(validatePublications({ notified: {} }).ok, false);
  assert.equal(validateDossier({ ...structuredClone(d), publications: undefined }).dossier.publications.notified, null);
  // Old shape (several editions) is rejected with a clear French message.
  const old = validatePublications({ nextId: 2, editions: [d.publications.notified] });
  assert.equal(old.ok, false);
  assert.match(old.errors[0], /ancien format/);
  assert.equal(validateDossier({ ...structuredClone(d), publications: { nextId: 2, editions: [] } }).ok, false);
});

test('register replacement after notification clears the notified agenda (ticket 71)', () => {
  const d = dossierWith([{ title: 'A' }]);
  d.publications = publishAgenda(createEmptyPublications(), d, opts()).publications;
  const next = applyRegister(d, d.register);
  assert.equal(next.publications.notified, null);
});

test('new editions freeze only non-draft items and report the omitted drafts', () => {
  const d = dossierWith([{ title: 'A' }, { title: 'Brouillon', completion: 'draft' }, { title: 'C' }]);
  const r = publishAgenda(createEmptyPublications(), d, { notifiedAt: '2026-02-01', now: 'x' });
  assert.deepEqual(r.notified.items.map((i) => [i.label, i.title]), [['1', 'A'], ['2', 'C']]);
  assert.deepEqual(r.omittedDrafts.map((x) => x.title), ['Brouillon']);
});

test('comparison: moved to draft is removed, draft moved to ready is added', () => {
  const d = dossierWith([{ title: 'A' }, { title: 'B' }, { title: 'Brouillon', completion: 'draft' }]);
  const ed = publishAgenda(createEmptyPublications(), d, { notifiedAt: '2026-02-01', now: 'x' }).notified;
  d.resolutions = updateResolution(d.resolutions, 'r2', { completion: 'draft' });
  d.resolutions = updateResolution(d.resolutions, 'r3', { completion: 'ready' });
  const c = compareToNotified(d, ed);
  assert.deepEqual(c.removed.map((x) => x.id), ['r2']);
  assert.deepEqual(c.items.map((i) => [i.id, i.status]), [['r1', 'unchanged'], ['r3', 'added']]);
});

test('an old edition that contains drafts is kept unchanged by validation', () => {
  const d = dossierWith([{ title: 'A' }]);
  const ed = publishAgenda(createEmptyPublications(), d, { notifiedAt: '2026-02-01', now: 'x' }).notified;
  const v = validatePublications({ notified: ed });
  assert.equal(v.ok, true);
  assert.deepEqual(v.publications.notified.items, ed.items);
});

test('resolutionNotifiedState reports removed for a notified resolution now a draft', () => {
  const d = dossierWith([{ title: 'A' }, { title: 'B' }]);
  const ed = publishAgenda(createEmptyPublications(), d, opts()).publications.notified;
  d.resolutions = updateResolution(d.resolutions, 'r1', { completion: 'draft' });
  assert.equal(resolutionNotifiedState(d, ed, 'r1').state, 'removed');
  assert.equal(resolutionNotifiedState(d, ed, 'r2').state, 'unchanged');
  d.resolutions = updateResolution(d.resolutions, 'r2', { text: 'autre' });
  assert.equal(resolutionNotifiedState(d, ed, 'r2').state, 'modified');
});

test('resolutionNotifiedState reports dismissed, and the edition itself is untouched', () => {
  const d = dossierWith([{ title: 'A' }, { title: 'B' }]);
  const ed = publishAgenda(createEmptyPublications(), d, opts()).publications.notified;
  const before = JSON.stringify(ed);
  d.resolutions = updateResolution(d.resolutions, 'r1', { completion: 'dismissed' });
  assert.equal(resolutionNotifiedState(d, ed, 'r1').state, 'dismissed');
  assert.equal(resolutionNotifiedState(d, ed, 'r2').state, 'unchanged');
  assert.equal(JSON.stringify(ed), before);
  d.resolutions = updateResolution(d.resolutions, 'r1', { completion: 'draft' });
  assert.equal(resolutionNotifiedState(d, ed, 'r1').state, 'removed');
});
