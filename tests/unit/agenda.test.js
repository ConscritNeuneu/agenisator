import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgenda } from '../../src/agenda.js';
import { createEmptyDossier } from '../../src/dossier.js';
import { insertResolution, groupWithNext, numberResolutions } from '../../src/resolutions.js';

function dossierWith(fields) {
  let d = createEmptyDossier();
  d.building = { name: 'Résidence Test', address: '1 rue Exemple' };
  d.meeting = { ...d.meeting, date: '2026-03-10', place: 'Salle', host: 'M. Hôte', openingTime: '18:00', accountingYear: 2025, budgetYear: 2026 };
  let list = d.resolutions;
  for (const f of fields) list = insertResolution(list, list.items.length, { completion: 'ready', ...f }).list;
  d.resolutions = list;
  return d;
}

test('agenda leaves out drafts, keeps other states and carries meeting details', () => {
  const d = dossierWith([{ title: 'Budget', rule: 'art24', completion: 'draft' }, { title: 'Travaux', rule: 'art25' }, { title: 'Fait', completion: 'done' }]);
  const a = buildAgenda(d);
  assert.equal(a.header.buildingName, 'Résidence Test');
  assert.equal(a.header.date, '2026-03-10');
  assert.deepEqual(a.items.map((i) => [i.label, i.title]), [['1', 'Travaux'], ['2', 'Fait']]);
  assert.deepEqual(a.omittedDrafts.map((x) => x.title), ['Budget']);
  assert.match(a.items[0].procedure, /article 25/);
});

test('agenda numbering matches the PV numbering with a draft in the middle and one inside a group', () => {
  let d = dossierWith([{ title: 'A' }, { title: 'D1', completion: 'draft' }, { title: 'B' }, { title: 'C' }, { title: 'D2', completion: 'draft' }, { title: 'E' }]);
  d.resolutions = groupWithNext(d.resolutions, d.resolutions.items[2].id).list; // B + C
  d.resolutions = groupWithNext(d.resolutions, d.resolutions.items[3].id).list; // B + C + D2
  const a = buildAgenda(d);
  assert.deepEqual(a.items.map((i) => [i.label, i.title]), [['1', 'A'], ['2-A', 'B'], ['2-B', 'C'], ['3', 'E']]);
  const pv = numberResolutions(d.resolutions, (r) => r.completion !== 'draft').map((n) => [n.label, d.resolutions.items.find((r) => r.id === n.id).title]);
  assert.deepEqual(a.items.map((i) => [i.label, i.title]), pv);
});

test('procedure lines follow the samples: majority condition, passerelle mention and special key', () => {
  const d = dossierWith([
    { title: 'a', rule: 'art24' }, { title: 'b', rule: 'art25' }, { title: 'c', rule: 'art26' },
    { title: 'd', rule: 'art25', passerelle: false }, { title: 'e', rule: 'art25', templateId: 'marches' },
    { title: 'f', rule: 'art24', keyId: 'Ascenseur' }, { title: 'g', rule: 'art25', keyId: 'Ascenseur' },
    { title: 'h', rule: 'art24', keyId: 'Tantièmes Généraux' },
  ]);
  d.register = { keys: ['Tantièmes Généraux', 'Ascenseur'], holders: [] };
  const p = buildAgenda(d).items.map((i) => i.procedure);
  assert.deepEqual(p, [
    'Condition de majorité de l\'article 24',
    'Condition de majorité de l\'article 25, le cas échéant 25-1',
    'Condition de majorité de l\'article 26, le cas échéant 26-1',
    'Condition de majorité de l\'article 25',
    'Condition de majorité de l\'article 25',
    'Condition de majorité de l\'article 24 - Vote aux tantièmes Ascenseur',
    'Condition de majorité de l\'article 25, le cas échéant 25-1 - Vote aux tantièmes Ascenseur',
    'Condition de majorité de l\'article 24',
  ]);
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

import { agendaEntries } from '../../src/agenda.js';
import { setGroupTitle, printLabel } from '../../src/resolutions.js';

function groupedDossier(rules) {
  let d = dossierWith(rules.map((rule, i) => ({ title: `T${i}`, rule })));
  for (let k = 0; k < rules.length - 1; k++) d.resolutions = groupWithNext(d.resolutions, d.resolutions.items[k].id).list;
  return d;
}

test('printLabel zero-pads the number only', () => {
  assert.deepEqual(['1', '6-A', '12', '10-B'].map(printLabel), ['01', '06-A', '12', '10-B']);
});

test('agenda items carry the group name; a group is one entry with a shared procedure line', () => {
  let d = groupedDossier(['art24', 'art24', 'art24']);
  d.resolutions = setGroupTitle(d.resolutions, d.resolutions.items[0].groupId, 'Comptes');
  const [e] = agendaEntries(buildAgenda(d).items);
  assert.equal(e.kind, 'group');
  assert.equal(e.name, 'Comptes');
  assert.equal(e.unnamed, false);
  assert.equal(e.number, '1');
  assert.equal(e.members.length, 3);
  assert.match(e.procedure, /article 24/);
});

test('mixed rules in a group leave the procedure to each member; no name falls back to the first title', () => {
  const d = groupedDossier(['art24', 'art25', 'art24']);
  const [e] = agendaEntries(buildAgenda(d).items);
  assert.equal(e.procedure, '');
  assert.equal(e.unnamed, true);
  assert.equal(e.name, 'T0');
});

test('a group reduced to one agenda member is a plain item', () => {
  const d = groupedDossier(['art24', 'art24']);
  d.resolutions.items[1].completion = 'draft';
  assert.equal(agendaEntries(buildAgenda(d).items)[0].kind, 'single');
});

test('agenda header carries the convened time only', () => {
  const d = createEmptyDossier();
  d.meeting = { ...d.meeting, openingTime: '18:00', sessionOpenedAt: '18:40' };
  const a = buildAgenda(d);
  assert.equal(a.header.openingTime, '18:00');
  assert.equal(a.header.sessionOpenedAt, undefined);
});
