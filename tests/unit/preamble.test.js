import test from 'node:test';
import assert from 'node:assert/strict';
import { insertResolution, updateResolution, validateResolutionList, groupWithNext } from '../../src/resolutions.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { buildAgenda, agendaFromEdition, agendaEntries } from '../../src/agenda.js';
import { createEmptyPublications, publishAgenda, compareToEdition, validatePublications } from '../../src/publications.js';
import { applyAnnualReset, previewAnnualReset } from '../../src/annual-reset.js';
import { buildMinutes } from '../../src/pv.js';

function dossierWith(fields) {
  const d = createEmptyDossier();
  d.meeting = { ...d.meeting, date: '2026-03-10' };
  let list = d.resolutions;
  for (const f of fields) list = insertResolution(list, list.items.length, { completion: 'ready', recurrent: true, ...f }).list;
  d.resolutions = list;
  return d;
}
const opts = { notifiedAt: '2026-02-01', now: '2026-02-01T10:00:00.000Z' };

test('the preamble is optional: absent by default, set and cleared by update', () => {
  let d = dossierWith([{ title: 'A' }]);
  assert.equal('preamble' in d.resolutions.items[0], false);
  d.resolutions = updateResolution(d.resolutions, 'r1', { preamble: 'Rappel du contexte.' });
  assert.equal(d.resolutions.items[0].preamble, 'Rappel du contexte.');
  d.resolutions = updateResolution(d.resolutions, 'r1', { preamble: '  ' });
  assert.equal(d.resolutions.items[0].preamble, undefined);
  assert.equal('preamble' in insertResolution(d.resolutions, 0, { preamble: '' }).list.items[0], false);
});

test('validation accepts a missing preamble, rejects a non-text one, and old backups import unchanged', () => {
  const d = dossierWith([{ title: 'A', preamble: 'Contexte' }, { title: 'B' }]);
  const ok = validateResolutionList(JSON.parse(JSON.stringify(d.resolutions)));
  assert.ok(ok.ok);
  assert.equal(ok.list.items[0].preamble, 'Contexte');
  assert.equal('preamble' in ok.list.items[1], false);
  assert.deepEqual(ok.list, d.resolutions);
  const bad = JSON.parse(JSON.stringify(d.resolutions));
  bad.items[1].preamble = 3;
  assert.equal(validateResolutionList(bad).ok, false);
  const old = JSON.parse(JSON.stringify(dossierWith([{ title: 'A' }])));
  assert.ok(validateDossier(old).ok);
});

test('the dossier round trips the preamble', () => {
  const d = dossierWith([{ title: 'A', preamble: 'Contexte\n\n| a | b |\n|---|---|\n| 1 | 2 |' }]);
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.ok(back.ok);
  assert.equal(back.dossier.resolutions.items[0].preamble, d.resolutions.items[0].preamble);
});

test('the agenda carries preamble blocks for singles and group members, none when empty', () => {
  let d = dossierWith([{ title: 'A', preamble: 'Rappel A' }, { title: 'B' }, { title: 'C', preamble: 'Rappel C' }]);
  d.resolutions = groupWithNext(d.resolutions, 'r2').list;
  const entries = agendaEntries(buildAgenda(d).items);
  assert.equal(entries[0].item.preambleBlocks[0].lines[0], 'Rappel A');
  assert.deepEqual(entries[1].members[0].preambleBlocks, []);
  assert.equal(entries[1].members[1].preambleBlocks[0].lines[0], 'Rappel C');
});

test('the PV does not contain the preamble', () => {
  const d = dossierWith([{ title: 'A', preamble: 'CONTEXTE-SECRET', text: 'Texte' }]);
  assert.doesNotMatch(JSON.stringify(buildMinutes(d)), /CONTEXTE-SECRET/);
});

test('editions store the preamble, show it frozen, and a later change is a modification with a diff', () => {
  const d = dossierWith([{ title: 'A', preamble: 'Ancien contexte' }]);
  const pubs = publishAgenda(createEmptyPublications(), d, opts).publications;
  const e = pubs.editions[0];
  assert.equal(e.items[0].preamble, 'Ancien contexte');
  assert.equal(agendaFromEdition(e).items[0].preambleBlocks[0].lines[0], 'Ancien contexte');
  assert.equal(compareToEdition(d, e).items[0].status, 'unchanged');
  d.resolutions = updateResolution(d.resolutions, 'r1', { preamble: 'Nouveau contexte' });
  const cmp = compareToEdition(d, e).items[0];
  assert.equal(cmp.status, 'modified');
  assert.deepEqual(cmp.preambleDiff.filter((s) => s.type !== 'same').map((s) => [s.type, s.text]), [['removed', 'Ancien contexte'], ['added', 'Nouveau contexte']]);
  assert.equal(publishAgenda(pubs, d, { ...opts, confirmNewEdition: true }).status, 'created');
});

test('adding a preamble to an item of an older edition is a modification; no preamble keeps it unchanged', () => {
  const d = dossierWith([{ title: 'A' }]);
  const e = publishAgenda(createEmptyPublications(), d, opts).publications.editions[0];
  assert.equal('preamble' in e.items[0], false);
  assert.equal(compareToEdition(d, e).items[0].status, 'unchanged');
  d.resolutions = updateResolution(d.resolutions, 'r1', { preamble: 'Nouveau' });
  assert.equal(compareToEdition(d, e).items[0].status, 'modified');
});

test('editions validate and round trip the preamble', () => {
  const d = dossierWith([{ title: 'A', preamble: 'C' }]);
  const pubs = publishAgenda(createEmptyPublications(), d, opts).publications;
  const v = validatePublications(JSON.parse(JSON.stringify(pubs)));
  assert.ok(v.ok);
  assert.deepEqual(v.publications, pubs);
});

test('annual reset keeps the preamble and flags literal years and amounts in it', () => {
  const d = dossierWith([{ title: 'Budget', preamble: 'Voté en 2025 pour 12 500 € lors de la dernière assemblée.' }]);
  const n = applyAnnualReset(d);
  assert.equal(n.resolutions.items[0].preamble, d.resolutions.items[0].preamble);
  const flags = previewAnnualReset(d).flags.filter((f) => f.field === 'preamble');
  assert.deepEqual(flags.map((f) => f.kind).sort(), ['amount', 'year']);
});
