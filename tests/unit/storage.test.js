import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier } from '../../src/dossier.js';
import { loadDossier, saveDossier, STORAGE_KEY } from '../../src/storage.js';

function memoryStorage(opts = {}) {
  const data = new Map();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      if (opts.failWrites) throw new Error('quota');
      data.set(k, v);
    },
  };
}

test('empty storage gives status empty', () => {
  assert.equal(loadDossier(memoryStorage()).status, 'empty');
});

test('save then load round-trips', () => {
  const s = memoryStorage();
  const d = createEmptyDossier();
  d.building.name = 'Résidence Test';
  assert.equal(saveDossier(s, d).ok, true);
  const r = loadDossier(s);
  assert.equal(r.status, 'ok');
  assert.equal(r.dossier.building.name, 'Résidence Test');
});

test('corrupt stored JSON is reported, not thrown, and left in place', () => {
  const s = memoryStorage();
  s.data.set(STORAGE_KEY, '{oops');
  assert.equal(loadDossier(s).status, 'corrupt');
  assert.equal(s.data.get(STORAGE_KEY), '{oops');
});

test('failed write is reported and keeps previous value', () => {
  const s = memoryStorage();
  const d = createEmptyDossier();
  saveDossier(s, d);
  const before = s.data.get(STORAGE_KEY);
  const failing = { getItem: s.getItem, setItem: () => { throw new Error('quota'); } };
  const r = saveDossier(failing, { ...d, revision: 5 });
  assert.equal(r.ok, false);
  assert.equal(s.data.get(STORAGE_KEY), before);
});
