import test from 'node:test';
import assert from 'node:assert/strict';
import { selectDocuments, LIASSE_DOCUMENTS, LIASSE_LABELS } from '../../src/liasse-ui.js';

const ids = (docs) => docs.map((d) => d.id);

test('without a selection every document is printed', () => {
  assert.deepEqual(ids(selectDocuments()), ids(LIASSE_DOCUMENTS));
});

test('selection keeps LIASSE_DOCUMENTS order whatever the input order', () => {
  assert.deepEqual(ids(selectDocuments(['mailin', 'pouvoir'])), ['pouvoir', 'mailin']);
});

test('empty and unknown selections', () => {
  assert.deepEqual(selectDocuments([]), []);
  assert.deepEqual(ids(selectDocuments(['nope', 'agenda'])), ['agenda']);
});

test('every document has a label', () => {
  for (const d of LIASSE_DOCUMENTS) assert.ok(LIASSE_LABELS[d.id]);
});
