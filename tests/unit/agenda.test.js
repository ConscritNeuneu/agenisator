import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgenda } from '../../src/agenda.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { insertResolution, groupWithNext } from '../../src/resolutions.js';

function dossierWith(fields) {
  let d = createEmptyDossier();
  d.building = { name: 'Résidence Test', address: '1 rue Exemple' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'Salle', host: 'M. Hôte', openingTime: '18:00', accountingYear: 2025, budgetYear: 2026 };
  let list = d.resolutions;
  for (const f of fields) list = insertResolution(list, list.items.length, f).list;
  d.resolutions = list;
  return d;
}

test('agenda includes drafts, numbers items and keeps meeting details', () => {
  const d = dossierWith([{ title: 'Budget', rule: 'art24', completion: 'draft' }, { title: 'Travaux', rule: 'art25' }]);
  const a = buildAgenda(d);
  assert.equal(a.header.buildingName, 'Résidence Test');
  assert.equal(a.header.date, '2026-03-10');
  assert.deepEqual(a.items.map((i) => [i.label, i.title]), [['1', 'Budget'], ['2', 'Travaux']]);
  assert.match(a.items[1].procedure, /article 25/);
});

test('grouped items get letters and tables become blocks', () => {
  let d = dossierWith([{ title: 'A', text: '| x | y |\n|---|---|\n| 1 | 2 |' }, { title: 'B' }, { title: 'C', rule: 'information' }]);
  d.resolutions = groupWithNext(d.resolutions, d.resolutions.items[0].id).list;
  const a = buildAgenda(d);
  assert.deepEqual(a.items.map((i) => i.label), ['1-A', '1-B', '2']);
  assert.equal(a.items[0].blocks[0].type, 'table');
  assert.match(a.items[2].procedure, /sans vote/i);
});

test('agenda carries no ballot or result data', () => {
  const a = buildAgenda(dossierWith([{ title: 'X' }]));
  const json = JSON.stringify(a);
  assert.doesNotMatch(json, /ballot|result|pour|contre|override/i);
});

test('building the agenda does not change the dossier', () => {
  const d = dossierWith([{ title: 'X' }]);
  const before = JSON.stringify(d);
  buildAgenda(d);
  assert.equal(JSON.stringify(d), before);
});
