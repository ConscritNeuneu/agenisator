import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyResolutionList, deleteResolution, updateResolution, moveResolution, insertResolution, validateResolutionList } from '../../src/resolutions.js';
import { MODELS, generateMissingModels } from '../../src/resolution-models.js';

const gen = (list, o = {}) => generateMissingModels(list, { fondsChoice: 'information', ...o });
const tids = (l) => l.items.map((r) => r.templateId);
const byTid = (l, t) => l.items.find((r) => r.templateId === t);

test('first generation creates every model in canonical order with initial settings', () => {
  const res = gen(emptyResolutionList(), { defaultKeyId: 'general' });
  assert.ok(res.ok);
  const l = res.list;
  assert.deepEqual(tids(l), [
    'president', 'scrutateur-1', 'scrutateur-2', 'secretaire', 'rapport-cs',
    'comptes', 'comptes-fonds', 'comptes-repartition', 'fonds-travaux',
    'budget-revision', 'budget-suivant', 'marches', 'syndic', 'conseil-syndical',
  ]);
  assert.deepEqual(tids(l), MODELS.flatMap((m) => m.items.map((i) => i.templateId)));
  const rule = (t) => byTid(l, t).rule;
  for (const t of ['president', 'scrutateur-1', 'scrutateur-2', 'secretaire', 'comptes', 'comptes-fonds', 'comptes-repartition', 'budget-revision', 'budget-suivant']) assert.equal(rule(t), 'art24');
  assert.equal(rule('rapport-cs'), 'information');
  for (const t of ['marches', 'syndic', 'conseil-syndical']) assert.equal(rule(t), 'art25');
  assert.ok(l.items.every((r) => r.recurrent && r.completion === 'draft' && r.keyId === 'general'));
  const g = l.items.filter((r) => r.groupId);
  assert.equal(g.length, 3);
  assert.deepEqual(g.map((r) => r.templateId), ['comptes', 'comptes-fonds', 'comptes-repartition']);
  assert.equal(new Set(g.map((r) => r.groupId)).size, 1);
  assert.ok(validateResolutionList(l).ok);
});

test('fonds de travaux requires an explicit choice and applies its rule', () => {
  const none = generateMissingModels(emptyResolutionList(), {});
  assert.equal(none.ok, false);
  assert.equal(none.needsFondsChoice, true);
  assert.equal(generateMissingModels(emptyResolutionList(), { fondsChoice: 'bogus' }).ok, false);
  assert.equal(byTid(gen(emptyResolutionList()).list, 'fonds-travaux').rule, 'information');
  assert.equal(byTid(gen(emptyResolutionList(), { fondsChoice: 'increase' }).list, 'fonds-travaux').rule, 'art25');
});

test('no choice is needed when the fonds item already exists', () => {
  const l = gen(emptyResolutionList()).list;
  const again = generateMissingModels(l, {});
  assert.ok(again.ok);
  assert.deepEqual(again.added, []);
  assert.deepEqual(again.list, l);
});

test('regeneration restores only deleted models, in place, keeping edits and order', () => {
  let l = gen(emptyResolutionList()).list;
  const idOf = (t) => byTid(l, t).id;
  // operator edits, a custom item and a reorder
  l = updateResolution(l, idOf('syndic'), { title: 'Mon titre', rule: 'art24' });
  l = insertResolution(l, 3, { title: 'Perso' }).list;
  l = moveResolution(l, idOf('rapport-cs'), 0);
  const before = tids(l);
  l = deleteResolution(l, idOf('scrutateur-2'));
  l = deleteResolution(l, idOf('comptes-fonds'));
  l = deleteResolution(l, idOf('marches'));
  const edited = JSON.stringify(l.items.map((r) => [r.id, r.title, r.rule]));
  const res = gen(l, { fondsChoice: 'increase' });
  assert.deepEqual(res.added.length, 3);
  const out = res.list;
  assert.deepEqual(out.items.map((r) => r.templateId ?? 'custom'), before.map((t) => t ?? 'custom'));
  assert.equal(byTid(out, 'syndic').title, 'Mon titre');
  assert.equal(byTid(out, 'syndic').rule, 'art24');
  // existing items untouched
  for (const r of l.items) assert.deepEqual(out.items.find((x) => x.id === r.id), r);
  assert.ok(edited);
  // the restored comptes item rejoins the group
  assert.equal(byTid(out, 'comptes-fonds').groupId, byTid(out, 'comptes').groupId);
  assert.ok(validateResolutionList(out).ok);
});

test('missing models with no standard items around are appended, in canonical order', () => {
  const l = insertResolution(emptyResolutionList(), 0, { title: 'Perso' }).list;
  const out = gen(l).list;
  assert.equal(out.items[0].title, 'Perso');
  assert.equal(out.items[1].templateId, 'president');
  assert.equal(out.items.length, 15);
});

test('inserting a missing model never lands inside a group', () => {
  let l = gen(emptyResolutionList()).list;
  l = deleteResolution(l, byTid(l, 'fonds-travaux').id);
  l = deleteResolution(l, byTid(l, 'rapport-cs').id);
  const out = gen(l).list;
  assert.deepEqual(tids(out).slice(4, 10), ['rapport-cs', 'comptes', 'comptes-fonds', 'comptes-repartition', 'fonds-travaux', 'budget-revision']);
});

test('templates show placeholders and contain no digits or real data', () => {
  const l = gen(emptyResolutionList()).list;
  for (const r of l.items) {
    assert.ok(r.title.length > 0 && r.text.length > 0);
    assert.doesNotMatch(r.text, /\d/);
  }
  assert.match(byTid(l, 'president').text, /\[[^\]]+\]/);
  assert.match(byTid(l, 'budget-suivant').text, /\[ANNÉE/);
  assert.match(byTid(l, 'marches').text, /\[MONTANT/);
});

test('templateId survives validation and cannot be patched', () => {
  let l = gen(emptyResolutionList()).list;
  l = updateResolution(l, l.items[0].id, { templateId: 'x' });
  assert.equal(l.items[0].templateId, 'president');
  assert.equal(validateResolutionList(l).list.items[0].templateId, 'president');
  const old = { nextId: 2, items: [{ id: 'r1', title: '', text: '', rule: 'art24', keyId: null, recurrent: false, completion: 'draft' }] };
  assert.equal(validateResolutionList(old).list.items[0].templateId, null);
  assert.equal(validateResolutionList({ ...old, items: [{ ...old.items[0], templateId: 5 }] }).ok, false);
});

test('a restored first comptes item rejoins its group', () => {
  let l = gen(emptyResolutionList()).list;
  l = deleteResolution(l, byTid(l, 'comptes').id);
  const out = gen(l).list;
  assert.deepEqual(tids(out).slice(5, 8), ['comptes', 'comptes-fonds', 'comptes-repartition']);
  assert.equal(new Set(out.items.filter((r) => r.groupId).map((r) => r.groupId)).size, 1);
  assert.equal(out.items.filter((r) => r.groupId).length, 3);
});
