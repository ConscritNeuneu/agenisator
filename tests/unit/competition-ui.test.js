import { test } from 'node:test';
import assert from 'node:assert/strict';
import { competitionGroups, competitorLabels, newCompetitionId, COMPETITION_HELP } from '../../src/competition-ui.js';

const item = (id, competitionId = null) => ({ id, title: `T ${id}`, competitionId });
const list = { items: [item('r1', 'devis-1'), item('r2'), item('r3', 'devis-1'), item('r4', 'autre')] };

test('groups list their members in list order', () => {
  const g = competitionGroups(list);
  assert.deepEqual(g.map((x) => [x.id, x.members.map((m) => m.id)]), [['devis-1', ['r1', 'r3']], ['autre', ['r4']]]);
});

test('competitor labels exclude the resolution itself and non-members', () => {
  const labels = new Map([['r1', '1-A'], ['r3', '1-B'], ['r4', '2']]);
  assert.deepEqual(competitorLabels(list, list.items[0], labels), ['1-B']);
  assert.deepEqual(competitorLabels(list, list.items[1], labels), []);
  assert.deepEqual(competitorLabels(list, list.items[3], labels), []);
});

test('a new group id is unused and fits the marker limit', () => {
  assert.equal(newCompetitionId(list), 'devis-2');
  assert.equal(newCompetitionId({ items: [] }), 'devis-1');
  assert.ok(newCompetitionId(list).length <= 40);
});

test('help text states the passerelle and numbering points', () => {
  assert.match(COMPETITION_HELP, /art\. 25-1/);
  assert.match(COMPETITION_HELP, /numérotation/);
});
