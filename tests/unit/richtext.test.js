import test from 'node:test';
import assert from 'node:assert/strict';
import { parseText } from '../../src/richtext.js';

test('plain text keeps intentional line breaks inside a paragraph', () => {
  assert.deepEqual(parseText('Ligne un\nLigne deux'), [{ type: 'paragraph', lines: ['Ligne un', 'Ligne deux'] }]);
});

test('blank lines separate paragraphs', () => {
  assert.deepEqual(parseText('A\n\n\nB'), [
    { type: 'paragraph', lines: ['A'] },
    { type: 'paragraph', lines: ['B'] },
  ]);
});

test('empty text gives no blocks', () => {
  assert.deepEqual(parseText(''), []);
});

test('pipe table with header and separator row is a table', () => {
  const text = '| Poste | Montant |\n|---|---:|\n| Toiture | 1200 |\n| Cave | 300 |';
  assert.deepEqual(parseText(text), [
    { type: 'table', header: ['Poste', 'Montant'], rows: [['Toiture', '1200'], ['Cave', '300']] },
  ]);
});

test('table directly after a paragraph line is split into two blocks', () => {
  const blocks = parseText('Voici :\n| a | b |\n| - | - |\n| 1 | 2 |');
  assert.equal(blocks[0].type, 'paragraph');
  assert.equal(blocks[1].type, 'table');
});

test('pipe lines without separator row stay plain text', () => {
  assert.deepEqual(parseText('| a | b |\n| 1 | 2 |'), [{ type: 'paragraph', lines: ['| a | b |', '| 1 | 2 |'] }]);
});

test('table with a row of different width is shown as text', () => {
  const blocks = parseText('| a | b |\n|---|---|\n| 1 |');
  assert.deepEqual(blocks, [{ type: 'paragraph', lines: ['| a | b |', '|---|---|', '| 1 |'] }]);
});

test('HTML-like input is kept as literal text', () => {
  assert.deepEqual(parseText('<script>alert(1)</script>'), [{ type: 'paragraph', lines: ['<script>alert(1)</script>'] }]);
});

test('CRLF line endings are normalised', () => {
  assert.deepEqual(parseText('A\r\nB'), [{ type: 'paragraph', lines: ['A', 'B'] }]);
});
