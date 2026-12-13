import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEWS, DEFAULT_VIEW, viewFromHash, isShownIn, viewLabel } from '../../src/nav.js';

test('menu entries in the agreed order with French labels', () => {
  assert.deepEqual(VIEWS.map((v) => v.label), ['Immeuble', 'Préparation', "Avant l'AG", 'Assemblée générale', "Après l'AG", 'Sauvegarde']);
  assert.deepEqual(VIEWS.map((v) => v.id), ['immeuble', 'preparation', 'avant-ag', 'assemblee', 'apres-ag', 'sauvegarde']);
});

test('default view is preparation, for an empty or unknown hash', () => {
  assert.equal(DEFAULT_VIEW, 'preparation');
  assert.equal(viewFromHash(''), 'preparation');
  assert.equal(viewFromHash('#'), 'preparation');
  assert.equal(viewFromHash('#nimporte-quoi'), 'preparation');
  assert.equal(viewFromHash(undefined), 'preparation');
});

test('known hashes select their view', () => {
  for (const v of VIEWS) assert.equal(viewFromHash('#' + v.id), v.id);
  assert.equal(viewFromHash('#assemblee'), 'assemblee');
});

test('isShownIn reads a space separated list of view ids', () => {
  assert.equal(isShownIn('avant-ag assemblee', 'assemblee'), true);
  assert.equal(isShownIn('avant-ag assemblee', 'preparation'), false);
  assert.equal(isShownIn('', 'preparation'), true, 'no list: always shown');
  assert.equal(isShownIn(undefined, 'preparation'), true);
  assert.equal(isShownIn('assemblee', 'assemblee-x'), false, 'whole words only');
});

test('viewLabel', () => {
  assert.equal(viewLabel('avant-ag'), "Avant l'AG");
});
