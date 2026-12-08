import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier } from '../../src/dossier.js';
import { STORAGE_KEY, loadDossier } from '../../src/storage.js';
import { commitDossier } from '../../src/save.js';

function memoryStorage() {
  const data = new Map();
  return {
    data,
    fail: false,
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { if (this.fail) throw new Error('quota'); data.set(k, v); },
  };
}
const at = (rev, name = '') => {
  const d = createEmptyDossier();
  d.revision = rev;
  d.building.name = name;
  return d;
};

test('first save over empty storage from revision 0 succeeds', () => {
  const s = memoryStorage();
  assert.deepEqual(commitDossier(s, at(1, 'A'), 0), { ok: true });
  assert.equal(loadDossier(s).dossier.revision, 1);
});

test('save succeeds when stored revision equals the base revision', () => {
  const s = memoryStorage();
  commitDossier(s, at(1), 0);
  assert.equal(commitDossier(s, at(2, 'B'), 1).ok, true);
  assert.equal(loadDossier(s).dossier.building.name, 'B');
});

test('stale base revision is refused and storage is untouched', () => {
  const s = memoryStorage();
  commitDossier(s, at(1), 0);
  commitDossier(s, at(2, 'other tab'), 1);
  const before = s.data.get(STORAGE_KEY);
  const r = commitDossier(s, at(2, 'stale tab'), 1);
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'conflict');
  assert.match(r.error, /autre onglet/);
  assert.equal(s.data.get(STORAGE_KEY), before);
});

test('storage cleared by another tab counts as a conflict once a revision was saved', () => {
  const s = memoryStorage();
  assert.equal(commitDossier(s, at(3), 2).kind, 'conflict');
});

test('write failure is reported as failed, previous value kept', () => {
  const s = memoryStorage();
  commitDossier(s, at(1), 0);
  const before = s.data.get(STORAGE_KEY);
  s.fail = true;
  const r = commitDossier(s, at(2), 1);
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'failed');
  assert.equal(s.data.get(STORAGE_KEY), before);
});

test('unreadable stored data may be replaced', () => {
  const s = memoryStorage();
  s.data.set(STORAGE_KEY, '{oops');
  assert.equal(commitDossier(s, at(1), 0).ok, true);
});

test('unusable but parseable stored data (integer revision) is overwritten by the first commit', () => {
  const s = memoryStorage();
  const raw = JSON.stringify({ revision: 2, publications: { nextId: 1, editions: [] } });
  s.data.set(STORAGE_KEY, raw);
  assert.equal(loadDossier(s).status, 'corrupt');
  assert.deepEqual(commitDossier(s, at(1, 'Neuf'), { unusableRaw: raw }), { ok: true });
  assert.equal(loadDossier(s).dossier.building.name, 'Neuf');
});

test('a valid dossier written by another tab after loading unusable data is a conflict', () => {
  const s = memoryStorage();
  const raw = JSON.stringify({ revision: 2, publications: { nextId: 1, editions: [] } });
  s.data.set(STORAGE_KEY, raw);
  commitDossier(s, at(3, 'autre onglet'), { unusableRaw: raw });
  const before = s.data.get(STORAGE_KEY);
  const r = commitDossier(s, at(1, 'ici'), { unusableRaw: raw });
  assert.equal(r.kind, 'conflict');
  assert.equal(s.data.get(STORAGE_KEY), before);
});
