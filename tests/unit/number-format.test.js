import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nf } from '../../src/vote-wording.js';
import { replacementEffects } from '../../src/register.js';

test('nf groups thousands with a narrow no-break space and leaves small numbers alone', () => {
  assert.equal(nf(0), '0');
  assert.equal(nf(999), '999');
  assert.equal(nf(1000), '1 000');
  assert.equal(nf(5336), '5 336');
  assert.equal(nf(1234567), '1 234 567');
});

test('nf never emits a plain or no-break space', () => {
  assert.doesNotMatch(nf(10024), /[  ]/);
});

test('register replacement effects group the owner count', () => {
  const holders = Array.from({ length: 1200 }, (_, i) => ({ id: `h${i}` }));
  const lines = replacementEffects({ register: { holders }, ballots: { items: [] }, correspondence: { forms: [] }, council: { candidates: [] }, attendance: { events: [] } });
  assert.match(lines[0], /1 200 copropriétaire/);
});
