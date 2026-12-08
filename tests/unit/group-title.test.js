import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyResolutionList, insertResolution, deleteResolution, validateResolutionList, groupWithNext, ungroup,
  tryMoveResolution, setGroupTitle, groupTitleOf,
} from '../../src/resolutions.js';
import { generateMissingModels, COMPTES_GROUP_TITLE } from '../../src/resolution-models.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { createEmptyPublications, publishAgenda, compareToNotified, resolutionNotifiedState, validatePublications } from '../../src/publications.js';
import { applyAnnualReset, previewAnnualReset } from '../../src/annual-reset.js';

function listOf(n) {
  let l = emptyResolutionList();
  for (let i = 0; i < n; i++) l = insertResolution(l, l.items.length, { title: `T${i + 1}`, completion: 'ready', recurrent: true }).list;
  return l;
}
// r1-r3 grouped as g1 named « Comptes », r4 alone.
function named() {
  let l = listOf(4);
  l = groupWithNext(l, 'r1').list;
  l = groupWithNext(l, 'r2').list;
  return setGroupTitle(l, 'g1', 'Comptes');
}

test('a group name is set, read and cleared by a blank value', () => {
  let l = named();
  assert.equal(groupTitleOf(l, 'g1'), 'Comptes');
  assert.equal(groupTitleOf(l, null), '');
  l = setGroupTitle(l, 'g1', '   ');
  assert.equal(l.groupTitles, undefined);
  assert.equal(setGroupTitle(named(), 'g9', 'x').groupTitles.g9, undefined);
});

test('the name survives a move inside the group and a member leaving a group of three', () => {
  let l = tryMoveResolution(named(), 'r1', 1).list;
  assert.equal(l.groupTitles.g1, 'Comptes');
  l = deleteResolution(named(), 'r2');
  assert.equal(l.groupTitles.g1, 'Comptes');
  assert.deepEqual(l.items.map((r) => r.groupId), ['g1', 'g1', null]);
});

test('merging keeps the first name, the second fills an empty first', () => {
  let l = listOf(4);
  l = groupWithNext(l, 'r1').list;
  l = groupWithNext(l, 'r3').list;
  let both = setGroupTitle(setGroupTitle(l, 'g1', 'Premier'), 'g2', 'Second');
  both = groupWithNext(both, 'r2').list;
  assert.deepEqual(both.groupTitles, { g1: 'Premier' });
  const onlySecond = groupWithNext(setGroupTitle(l, 'g2', 'Second'), 'r2').list;
  assert.deepEqual(onlySecond.groupTitles, { g1: 'Second' });
  // Joining a lone resolution to a named group keeps the name; joining before a named group too.
  const joinAfter = groupWithNext(named(), 'r3');
  assert.equal(joinAfter.list.groupTitles.g1, 'Comptes');
  const before = groupWithNext(setGroupTitle(groupWithNext(listOf(3), 'r2').list, 'g1', 'N'), 'r1').list;
  assert.deepEqual(before.groupTitles, { g1: 'N' });
  assert.equal(before.items[0].groupId, 'g1');
});

test('the name is removed when the group is ungrouped or dissolves', () => {
  assert.equal(ungroup(named(), 'r2').groupTitles, undefined);
  let l = deleteResolution(named(), 'r1');
  assert.equal(l.groupTitles.g1, 'Comptes');
  l = deleteResolution(l, 'r2');
  assert.equal(l.groupTitles, undefined);
  assert.equal(l.items.every((r) => r.groupId === null), true);
});

test('validation: drops unknown groups with a warning, rejects non-strings, old lists unchanged', () => {
  const l = named();
  const ok = validateResolutionList(JSON.parse(JSON.stringify(l)));
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.list.groupTitles, { g1: 'Comptes' });
  const unknown = validateResolutionList({ ...l, groupTitles: { g1: 'Comptes', g7: 'Fantôme' } });
  assert.equal(unknown.ok, true);
  assert.deepEqual(unknown.list.groupTitles, { g1: 'Comptes' });
  assert.equal(unknown.warnings.length, 1);
  assert.match(unknown.warnings[0], /g7/);
  assert.equal(validateResolutionList({ ...l, groupTitles: { g1: 3 } }).ok, false);
  assert.equal(validateResolutionList({ ...l, groupTitles: 'x' }).ok, false);
  const { groupTitles: _t, ...old } = l;
  const imported = validateResolutionList(old);
  assert.equal(imported.ok, true);
  assert.equal('groupTitles' in imported.list, false);
});

test('dossier round trip keeps the group names', () => {
  const d = createEmptyDossier();
  d.resolutions = named();
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.ok, true);
  assert.deepEqual(back.dossier.resolutions.groupTitles, { g1: 'Comptes' });
});

test('the comptes model creates its group with the default name, once', () => {
  let r = generateMissingModels(emptyResolutionList());
  const gid = r.list.items.find((x) => x.templateId === 'comptes').groupId;
  assert.ok(gid);
  assert.equal(r.list.groupTitles[gid], COMPTES_GROUP_TITLE);
  assert.match(COMPTES_GROUP_TITLE, /\[EXERCICE\]/);
  // A renamed group keeps its name when a missing comptes item is regenerated.
  const renamed = setGroupTitle(r.list, gid, 'Mes comptes');
  const without = { ...renamed, items: renamed.items.filter((x) => x.templateId !== 'comptes-fonds') };
  const again = generateMissingModels(without);
  assert.equal(again.list.groupTitles[gid], 'Mes comptes');
});

function dossierWithGroup() {
  const d = createEmptyDossier();
  d.building = { name: 'Résidence Test', address: '1 rue Exemple' };
  d.resolutions = named();
  return d;
}

test('editing the group name after publication marks the edition modified and gives a diff', () => {
  const d = dossierWithGroup();
  const first = publishAgenda(createEmptyPublications(), d, { notifiedAt: '2026-02-01', now: 'x' });
  assert.equal(first.notified.items[0].groupTitle, 'Comptes');
  assert.equal(first.notified.items[3].groupTitle, '');
  assert.equal(publishAgenda(first.publications, d, { notifiedAt: '2026-02-02', now: 'x' }).status, 'unchanged');
  d.resolutions = setGroupTitle(d.resolutions, 'g1', 'Comptes 2025');
  assert.equal(publishAgenda(first.publications, d, { notifiedAt: '2026-02-02', now: 'x' }).status, 'needs-confirmation');
  const cmp = compareToNotified(d, first.notified);
  assert.deepEqual(cmp.items.map((i) => i.status), ['modified', 'unchanged', 'unchanged', 'unchanged']);
  assert.deepEqual(cmp.items[0].groupTitleDiff.map((s) => s.type), ['removed', 'added']);
  assert.equal(resolutionNotifiedState(d, first.notified, 'r1').state, 'modified');
});

test('an edition survives validation unchanged, so republishing is "unchanged"', () => {
  const d = dossierWithGroup();
  const first = publishAgenda(createEmptyPublications(), d, { notifiedAt: '2026-02-01', now: 'x' });
  const v = validatePublications(JSON.parse(JSON.stringify(first.publications)));
  assert.equal(publishAgenda(v.publications, d, { notifiedAt: '2026-02-02', now: 'x' }).status, 'unchanged');
});
