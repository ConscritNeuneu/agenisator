import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyResolutionList, insertResolution, deleteResolution, validateResolutionList, groupWithNext, ungroup,
  tryMoveResolution, moveResolution, insertSection, updateSection, deleteSection, moveSection, displaySequence,
} from '../../src/resolutions.js';
import { generateMissingModels, MODEL_SECTIONS } from '../../src/resolution-models.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { buildAgenda, agendaEntries, entryHeadings, printedHeadings } from '../../src/agenda.js';
import { createEmptyPublications, publishAgenda, compareToNotified, validatePublications } from '../../src/publications.js';
import { applyAnnualReset, previewAnnualReset } from '../../src/annual-reset.js';

function listOf(n, completion = 'ready') {
  let l = emptyResolutionList();
  for (let i = 0; i < n; i++) l = insertResolution(l, l.items.length, { title: `T${i + 1}`, completion, recurrent: true }).list;
  return l;
}
// Compact view of the display sequence: 'S1' for a heading, 'r1' for a resolution.
const view = (l) => displaySequence(l).map((e) => (e.type === 'section' ? e.section.id.toUpperCase() : e.item.id)).join(' ');
const withSection = (l, index, title = 'H') => insertSection(l, index, title).list;
const dossierOf = (resolutions) => ({ ...createEmptyDossier(), resolutions });

test('a list without headings is unchanged and has no sections field', () => {
  const l = listOf(2);
  assert.equal('sections' in l, false);
  assert.equal(view(l), 'r1 r2');
});

test('insert: before a resolution, at the end, with stable never-reused ids', () => {
  let l = listOf(2);
  let r = insertSection(l, 1, 'Un');
  assert.equal(r.ok, true);
  assert.equal(r.id, 's1');
  l = r.list;
  assert.equal(view(l), 'r1 S1 r2');
  l = insertSection(l, 2, 'Fin').list;
  assert.equal(view(l), 'r1 S1 r2 S2');
  assert.deepEqual(l.sections.map((s) => s.beforeId), ['r2', null]);
  // A second heading at the same place goes after the first.
  l = insertSection(l, 1, 'Deux').list;
  assert.equal(view(l), 'r1 S1 S3 r2 S2');
  l = deleteSection(l, 'S3'.toLowerCase());
  assert.equal(insertSection(l, 0, 'x').id, 's4');
  // The counter survives deleting every heading.
  let m = insertSection(listOf(1), 0, 'a').list;
  m = deleteSection(m, 's1');
  assert.equal(m.sections, undefined);
  assert.equal(insertSection(m, 0, 'b').id, 's2');
});

test('edit the title and delete', () => {
  let l = withSection(listOf(2), 0, 'Avant');
  l = updateSection(l, 's1', 'Après');
  assert.equal(l.sections[0].title, 'Après');
  assert.equal(updateSection(l, 's9', 'x'), l);
  l = deleteSection(l, 's1');
  assert.equal(view(l), 'r1 r2');
});

test('moveSection steps over one resolution, over a whole group, and past another heading', () => {
  let l = listOf(4);
  l = groupWithNext(l, 'r2').list;
  l = groupWithNext(l, 'r3').list; // r2 r3 r4 in one group
  l = withSection(l, 0, 'A'); // S1 r1 r2 r3 r4
  l = moveSection(l, 's1', 1);
  assert.equal(view(l), 'r1 S1 r2 r3 r4');
  l = moveSection(l, 's1', 1);
  assert.equal(view(l), 'r1 r2 r3 r4 S1');
  assert.deepEqual(l.sections, [{ id: 's1', title: 'A', beforeId: null }]);
  l = moveSection(l, 's1', -1);
  assert.equal(view(l), 'r1 S1 r2 r3 r4');
  l = moveSection(l, 's1', -1);
  assert.equal(view(l), 'S1 r1 r2 r3 r4');
  assert.equal(moveSection(l, 's1', -1), l, 'no move past the top');
  // Past another heading.
  l = insertSection(l, 0, 'B').list;
  assert.equal(view(l), 'S1 S2 r1 r2 r3 r4');
  l = moveSection(l, 's2', -1);
  assert.equal(view(l), 'S2 S1 r1 r2 r3 r4');
});

test('a heading cannot be inserted inside a group, and groups cannot swallow a heading', () => {
  let l = groupWithNext(listOf(3), 'r1').list; // r1 r2 grouped
  const r = insertSection(l, 1, 'x');
  assert.equal(r.ok, false);
  assert.match(r.error, /groupe/);
  assert.equal(r.list, l);
  assert.equal(insertSection(l, 2, 'ok').ok, true);
  // r2 | S | r3: grouping r2 with r3 is refused.
  const m = withSection(listOf(3), 2, 'H');
  const g = groupWithNext(m, 'r2');
  assert.equal(g.ok, false);
  assert.match(g.error, /intertitre/);
});

test('moving a resolution leaves headings in place: it crosses them', () => {
  let l = withSection(listOf(3), 1, 'H'); // r1 S1 r2 r3
  // r1 down one place: headings stay, r1 crosses r2 and H.
  let m = tryMoveResolution(l, 'r1', 1).list;
  assert.equal(view(m), 'S1 r2 r1 r3');
  // r2 (the card after the heading) up: it crosses the heading.
  m = tryMoveResolution(l, 'r2', 0).list;
  assert.equal(view(m), 'r2 r1 S1 r3');
  assert.deepEqual(m.items.map((r) => r.id), ['r2', 'r1', 'r3']);
  assert.equal(m.sections[0].beforeId, 'r3', 'the heading stays between the same neighbours r1 and r3');
  // A move to the same place changes nothing.
  assert.equal(moveResolution(l, 'r2', 1), l);
  // Moving r3 to the end region keeps a trailing heading last.
  const t = withSection(listOf(2), 2, 'Fin'); // r1 r2 S1
  assert.equal(view(moveResolution(t, 'r1', 1)), 'r2 r1 S1');
});

test('a resolution moved past a heading crosses that heading', () => {
  const l = withSection(listOf(2), 1, 'H'); // r1 S1 r2
  assert.equal(view(moveResolution(l, 'r1', 1)), 'S1 r2 r1');
  assert.equal(view(moveResolution(l, 'r2', 0)), 'r2 r1 S1');
});

test('group move constraints still hold with headings present', () => {
  let l = groupWithNext(listOf(3), 'r1').list;
  l = withSection(l, 3, 'Fin');
  const ok = tryMoveResolution(l, 'r3', 0);
  assert.equal(ok.ok, true);
  assert.equal(view(ok.list), 'r3 r1 r2 S1');
  assert.equal(tryMoveResolution(l, 'r3', 1).ok, false, 'would split the group');
  assert.equal(tryMoveResolution(l, 'r1', 2).ok, false, 'would leave the group');
});

test('deleting a resolution hands its heading to the next one, or to the end', () => {
  let l = withSection(listOf(3), 1, 'H'); // r1 S1 r2 r3
  assert.equal(view(deleteResolution(l, 'r2')), 'r1 S1 r3');
  l = withSection(listOf(2), 1, 'H'); // r1 S1 r2
  l = deleteResolution(l, 'r2');
  assert.equal(view(l), 'r1 S1');
  assert.equal(l.sections[0].beforeId, null);
});

test('an imported heading inside a group is moved just after the group', () => {
  const items = [1, 2, 3].map((n) => ({ ...fullItem(`r${n}`), groupId: n < 3 ? 'g1' : null }));
  const v = validateResolutionList({ nextId: 4, items, sections: [{ id: 's1', title: 'H', beforeId: 'r2' }] });
  assert.equal(v.ok, true);
  assert.equal(view(v.list), 'r1 r2 S1 r3');
});

function fullItem(id) {
  return { id, title: 't', text: '', rule: 'art24', keyId: null, recurrent: false, completion: 'ready', groupId: null };
}

test('insert after X puts the new item before the headings that precede X\'s old successor', () => {
  const l = withSection(listOf(2), 1, 'H'); // r1 S1 r2
  const r = insertResolution(l, 1, { title: 'new' });
  assert.equal(view(r.list), 'r1 r3 S1 r2');
  const end = insertResolution(withSection(listOf(1), 1, 'Fin'), 1, {});
  assert.equal(view(end.list), 'r1 r2 S1');
});

test('validation: old lists import unchanged, sections round trip, bad anchors are normalised', () => {
  const old = { nextId: 2, items: [fullItem('r1')] };
  const v = validateResolutionList(old);
  assert.equal(v.ok, true);
  assert.equal('sections' in v.list, false);
  const l = withSection(withSection(listOf(2), 1, 'H'), 2, 'Fin');
  const back = validateResolutionList(JSON.parse(JSON.stringify(l)));
  assert.equal(back.ok, true);
  assert.deepEqual(back.list, l);
  const dangling = validateResolutionList({ ...old, sections: [{ id: 's1', title: 'X', beforeId: 'r9' }] });
  assert.equal(dangling.ok, true);
  assert.equal(dangling.list.sections[0].beforeId, null);
  assert.equal(dangling.warnings.length, 1);
  assert.equal(dangling.list.nextSectionId, 2);
  assert.equal(validateResolutionList({ ...old, sections: [{ id: 'x', title: 'X', beforeId: null }] }).ok, false);
  assert.equal(validateResolutionList({ ...old, sections: [{ id: 's1', title: 3, beforeId: null }] }).ok, false);
  assert.equal(validateResolutionList({ ...old, sections: 'no' }).ok, false);
  assert.equal(validateResolutionList({ ...old, sections: [{ id: 's2', title: 'a', beforeId: null }], nextSectionId: 2 }).ok, false);
});

test('a full dossier round trip keeps the headings', () => {
  const d = dossierOf(withSection(listOf(2), 1, 'H'));
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(back.ok, true);
  assert.deepEqual(back.dossier.resolutions.sections, d.resolutions.sections);
});

test('annual reset keeps headings and re-anchors those of removed resolutions', () => {
  let l = listOf(3);
  l = { ...l, items: l.items.map((r) => ({ ...r, recurrent: r.id !== 'r2' })) };
  l = withSection(withSection(l, 1, 'Mil'), 3, 'Budget 2027'); // r1 S1 r2 r3 S2
  const next = applyAnnualReset(dossierOf(l)).resolutions;
  assert.deepEqual(next.items.map((r) => r.id), ['r1', 'r3']);
  assert.equal(view(next), 'r1 S1 r3 S2');
  assert.equal(next.sections[0].beforeId, 'r3');
  const p = previewAnnualReset(dossierOf(l));
  assert.ok(p.flags.some((f) => f.field === 'sectionTitle' && f.kind === 'year' && f.excerpt === '2027'));
  assert.ok(p.retained.some((t) => /intertitre/.test(t)));
  // Everything non-recurrent: headings fall to the end.
  const none = applyAnnualReset(dossierOf({ ...l, items: l.items.map((r) => ({ ...r, recurrent: false })) })).resolutions;
  assert.equal(none.items.length, 0);
  assert.ok(none.sections.every((s) => s.beforeId === null));
});

test('agenda: headings print above their item and carry over past a draft', () => {
  let l = listOf(4); // r1 r2 r3 r4
  l = { ...l, items: l.items.map((r) => (r.id === 'r2' ? { ...r, completion: 'draft' } : r)) };
  l = withSection(l, 1, 'Carried'); // r1 S1 r2(draft) r3 r4
  l = withSection(l, 0, 'Top');
  let a = buildAgenda(dossierOf(l));
  assert.deepEqual(a.items.map((i) => i.headings ?? null), [['Top'], ['Carried'], null]);
  // Carry-over yields to the next item's own heading.
  const own = withSection(l, 2, 'Own'); // ... r2(draft) S3 r3
  a = buildAgenda(dossierOf(own));
  assert.deepEqual(a.items[1].headings, ['Own']);
  // Consecutive headings both print; trailing headings and blank titles are dropped.
  const two = withSection(withSection(withSection(listOf(1), 0, 'A'), 0, 'B'), 1, 'End');
  a = buildAgenda(dossierOf(withSection(two, 0, '  ')));
  assert.deepEqual(a.items[0].headings, ['A', 'B']);
  assert.equal(a.items.length, 1);
});

test('agenda entries: headings sit above a group or a single item', () => {
  let l = groupWithNext(listOf(3), 'r2').list; // r2 r3 grouped
  l = withSection(l, 1, 'Groupe');
  const entries = agendaEntries(buildAgenda(dossierOf(l)).items);
  assert.deepEqual(entries.map(entryHeadings), [[], ['Groupe']]);
  assert.equal(entries[1].kind, 'group');
});

test('a heading before a draft that starts a group carries to the first printed member', () => {
  let l = groupWithNext(listOf(3), 'r1').list; // r1 r2 grouped, r3
  l = { ...l, items: l.items.map((r) => (r.id === 'r1' ? { ...r, completion: 'draft' } : r)) };
  l = withSection(l, 0, 'H');
  assert.deepEqual([...printedHeadings(l)], [['r2', ['H']]]);
});

test('publication: heading changes after publishing mark the edition as modified', () => {
  const base = withSection(listOf(2), 0, 'Titre');
  const dossier = dossierOf(base);
  const pub = publishAgenda(createEmptyPublications(), dossier, { notifiedAt: '2026-05-01', now: 'n' });
  assert.equal(pub.status, 'created');
  assert.deepEqual(pub.notified.items[0].headings, ['Titre']);
  assert.equal('headings' in pub.notified.items[1], false);
  const ed = pub.notified;
  const status = (l) => compareToNotified(dossierOf(l), ed).items.map((i) => i.status);
  assert.deepEqual(status(base), ['unchanged', 'unchanged']);
  assert.deepEqual(status(updateSection(base, 's1', 'Autre')), ['modified', 'unchanged']);
  assert.deepEqual(status(deleteSection(base, 's1')), ['modified', 'unchanged']);
  assert.deepEqual(status(withSection(base, 1, 'Neuf')), ['unchanged', 'modified']);
  assert.deepEqual(status(moveSection(base, 's1', 1)), ['modified', 'modified']);
  assert.equal(compareToNotified(dossierOf(updateSection(base, 's1', 'Autre')), ed).items[0].headingsChanged, true);
  // Publishing again with the same headings creates nothing, with a change it needs confirmation.
  assert.equal(publishAgenda(pub.publications, dossier, { notifiedAt: '2026-05-02', now: 'n' }).status, 'unchanged');
  assert.equal(publishAgenda(pub.publications, dossierOf(updateSection(base, 's1', 'Autre')), { notifiedAt: '2026-05-02', now: 'n' }).status, 'needs-confirmation');
  // Round trip of the edition and an edition frozen before headings existed.
  const v = validatePublications(JSON.parse(JSON.stringify(pub.publications)));
  assert.equal(v.ok, true);
  assert.deepEqual(v.publications.notified.items[0].headings, ['Titre']);
  const plain = publishAgenda(createEmptyPublications(), dossierOf(listOf(1)), { notifiedAt: '2026-05-01', now: 'n' }).notified;
  assert.deepEqual(compareToNotified(dossierOf(listOf(1)), plain).items.map((i) => i.status), ['unchanged']);
  assert.deepEqual(compareToNotified(dossierOf(withSection(listOf(1), 0, 'Neuf')), plain).items.map((i) => i.status), ['modified']);
});

test('standard models create the four headings, without duplicates', () => {
  const g = generateMissingModels(emptyResolutionList());
  const titles = displaySequence(g.list).filter((e) => e.type === 'section').map((e) => e.section.title);
  assert.deepEqual(titles, MODEL_SECTIONS.map((m) => m.title));
  const seq = displaySequence(g.list);
  const before = (title) => seq[seq.findIndex((e) => e.type === 'section' && e.section.title === title) + 1];
  assert.equal(before('ÉLECTION DU BUREAU').item.templateId, 'president');
  assert.equal(before('BILAN COMPTABLE ET FINANCIER DE LA COPROPRIÉTÉ').item.templateId, 'rapport-cs');
  assert.equal(before('ORGANISATION DE LA COPROPRIÉTÉ').item.templateId, 'marches');
  assert.equal(seq.at(-1).section.title, 'DIVERS');
  // Regenerating adds nothing; an existing heading with the same title is not duplicated.
  assert.equal(generateMissingModels(g.list).list.sections.length, 4);
  let custom = insertSection(emptyResolutionList(), 0, ' divers ').list;
  custom = generateMissingModels(custom).list;
  assert.equal(custom.sections.filter((s) => s.title.trim().toLowerCase() === 'divers').length, 1);
  // A deleted heading is not resurrected when its block already exists.
  const dropped = deleteSection(g.list, 's1');
  assert.equal(generateMissingModels(dropped).list.sections.length, 3);
});
