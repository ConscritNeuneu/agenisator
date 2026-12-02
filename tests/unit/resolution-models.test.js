import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyResolutionList, deleteResolution, updateResolution, moveResolution, insertResolution, validateResolutionList } from '../../src/resolutions.js';
import { buildAgenda } from '../../src/agenda.js';
import { MODELS, generateMissingModels, setFondsChoice, isUntouchedFondsText, pendingFondsChoices } from '../../src/resolution-models.js';

const gen = (list, o = {}) => generateMissingModels(list, o);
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

test('generation needs no fonds choice: the item starts as à choisir with the information rule', () => {
  const res = generateMissingModels(emptyResolutionList(), {});
  assert.ok(res.ok);
  const f = byTid(res.list, 'fonds-travaux');
  assert.equal(f.rule, 'information');
  assert.equal(f.fondsChoice, undefined);
  assert.equal(pendingFondsChoices(res.list.items).length, 1);
  assert.ok(validateResolutionList(res.list).ok);
});

test('setFondsChoice switches rule and replaces untouched text only when asked', () => {
  const l = gen(emptyResolutionList()).list;
  const id = byTid(l, 'fonds-travaux').id;
  const inc = setFondsChoice(l, id, 'increase', { replaceText: true });
  const r = byTid(inc, 'fonds-travaux');
  assert.equal(r.rule, 'art25');
  assert.equal(r.fondsChoice, 'increase');
  assert.ok(!r.text.includes('[PRÉCISER'));
  assert.ok(isUntouchedFondsText(r.text));
  assert.equal(pendingFondsChoices(inc.items).length, 0);
  const kept = byTid(setFondsChoice(updateResolution(l, id, { text: 'Mon texte' }), id, 'information'), 'fonds-travaux');
  assert.equal(kept.text, 'Mon texte');
  assert.equal(kept.rule, 'information');
  assert.equal(isUntouchedFondsText('Mon texte'), false);
  assert.equal(r.title, 'Augmentation de la cotisation au fonds de travaux');
  assert.ok(r.text.includes('14-2-1'));
  assert.equal(byTid(setFondsChoice(l, id, 'information'), 'fonds-travaux').title, 'Information sur la cotisation au fonds de travaux');
  const own = updateResolution(l, id, { title: 'Mon titre' });
  assert.equal(byTid(setFondsChoice(own, id, 'increase'), 'fonds-travaux').title, 'Mon titre');
  const back = byTid(setFondsChoice(inc, id, '', { replaceText: true }), 'fonds-travaux');
  assert.equal(back.fondsChoice, undefined);
  assert.equal(back.rule, 'information');
  assert.equal(back.title, 'Cotisation au fonds de travaux');
});

test('the fonds choice survives validation (JSON round trip) and bad values are refused', () => {
  const l = gen(emptyResolutionList()).list;
  const id = byTid(l, 'fonds-travaux').id;
  const inc = setFondsChoice(l, id, 'increase', { replaceText: true });
  const back = validateResolutionList(JSON.parse(JSON.stringify(inc)));
  assert.ok(back.ok);
  assert.equal(byTid(back.list, 'fonds-travaux').fondsChoice, 'increase');
  const bad = JSON.parse(JSON.stringify(inc));
  bad.items.find((r) => r.templateId === 'fonds-travaux').fondsChoice = 'bogus';
  assert.equal(validateResolutionList(bad).ok, false);
});

test('agenda and minutes warn about a pending fonds choice, not for drafts', () => {
  const l = gen(emptyResolutionList()).list;
  const id = byTid(l, 'fonds-travaux').id;
  const dossier = (list) => ({ resolutions: list, building: {}, meeting: {}, register: { holders: [], keys: [] } });
  assert.deepEqual(buildAgenda(dossier(l)).warnings, []);
  const ready = updateResolution(l, id, { completion: 'ready' });
  assert.equal(buildAgenda(dossier(ready)).warnings.length, 1);
  assert.deepEqual(buildAgenda(dossier(setFondsChoice(ready, id, 'information'))).warnings, []);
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
  const res = gen(l);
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

test('the council model sets the council kind and no other model does', () => {
  const r = generateMissingModels(emptyResolutionList());
  assert.deepEqual(r.list.items.filter((x) => x.kind === 'council').map((x) => x.templateId), ['conseil-syndical']);
});

test('generated bureau models carry the bureau kind', async () => {
  const { generateMissingModels } = await import('../../src/resolution-models.js');
  const { emptyResolutionList } = await import('../../src/resolutions.js');
  const { list } = generateMissingModels(emptyResolutionList());
  const bureau = list.items.filter((r) => ['president', 'scrutateur-1', 'scrutateur-2', 'secretaire'].includes(r.templateId));
  assert.equal(bureau.length, 4);
  assert.ok(bureau.every((r) => r.kind === 'bureau'));
});

test('fonds kind: the generated model carries it; the menu depends on kind, not templateId', () => {
  const res = generateMissingModels(emptyResolutionList(), {});
  assert.equal(byTid(res.list, 'fonds-travaux').kind, 'fonds-travaux');
  assert.ok(validateResolutionList(res.list).ok);
  // A blank resolution set to the fonds kind is pending; no templateId needed.
  let l = insertResolution(emptyResolutionList(), 0, { title: 'X', text: 'x', rule: 'information' }).list;
  assert.equal(pendingFondsChoices(l.items).length, 0);
  l = updateResolution(l, 'r1', { kind: 'fonds-travaux' });
  assert.equal(pendingFondsChoices(l.items).length, 1);
  l = setFondsChoice(l, 'r1', 'increase');
  assert.equal(pendingFondsChoices(l.items).length, 0);
  // Back to ordinary: choice, text and rule unchanged; no nudge.
  const before = l.items[0];
  l = updateResolution(l, 'r1', { kind: 'ordinary' });
  assert.equal(l.items[0].fondsChoice, 'increase');
  assert.equal(l.items[0].text, before.text);
  assert.equal(l.items[0].rule, before.rule);
  assert.equal(pendingFondsChoices(l.items).length, 0);
  // A marked-kind-less resolution with the fonds templateId is not pending until migrated.
  const old = updateResolution(l, 'r1', { templateId: 'fonds-travaux', kind: null });
  assert.equal(pendingFondsChoices(old.items).length, 0);
});
