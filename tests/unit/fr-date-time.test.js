import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrDate, formatFrDate, parseFrTime, formatFrTime } from '../../src/util.js';

test('dates: JJ/MM/AAAA and J/M/AAAA parse to ISO', () => {
  assert.deepEqual(parseFrDate('05/12/2026'), { ok: true, iso: '2026-12-05' });
  assert.deepEqual(parseFrDate(' 5/1/2026 '), { ok: true, iso: '2026-01-05' });
  assert.deepEqual(parseFrDate('29/02/2028'), { ok: true, iso: '2028-02-29' });
  assert.deepEqual(parseFrDate(''), { ok: true, iso: '' });
});

test('dates: impossible or malformed entries are rejected', () => {
  for (const bad of ['31/02/2026', '29/02/2027', '00/01/2026', '12/13/2026', '1/1/26', '2026-12-05', '05-12-2026', 'abc', '12/05', '05/12/20266']) {
    assert.equal(parseFrDate(bad).ok, false, bad);
  }
});

test('dates: format is DD/MM/YYYY and round-trips', () => {
  assert.equal(formatFrDate('2026-12-05'), '05/12/2026');
  assert.equal(formatFrDate(''), '');
  assert.equal(formatFrDate('garbage'), '');
  assert.equal(formatFrDate('2026-02-31'), '');
  assert.equal(parseFrDate(formatFrDate('2026-03-10')).iso, '2026-03-10');
});

test('times: lenient forms normalise to HH:MM', () => {
  for (const [typed, iso] of [['19:42', '19:42'], ['19h42', '19:42'], ['19H42', '19:42'], ['19h', '19:00'], ['1942', '19:42'], ['9:05', '09:05'], ['9h05', '09:05'], ['00:00', '00:00'], ['23:59', '23:59']]) {
    assert.deepEqual(parseFrTime(typed), { ok: true, iso }, typed);
  }
  assert.deepEqual(parseFrTime(''), { ok: true, iso: '' });
});

test('times: out-of-range or malformed entries are rejected', () => {
  for (const bad of ['24:00', '19:60', '2542', '7pm', '7:5', '19h4', '12345', 'abc', '19:42:10']) {
    assert.equal(parseFrTime(bad).ok, false, bad);
  }
});

test('times: format keeps 24 h HH:MM', () => {
  assert.equal(formatFrTime('09:05'), '09:05');
  assert.equal(formatFrTime(''), '');
  assert.equal(formatFrTime('25:00'), '');
  assert.equal(formatFrTime('9:05'), '');
});

test('isRealDate accepts only real ISO calendar dates', async () => {
  const { isRealDate } = await import('../../src/util.js');
  assert.equal(isRealDate('2026-02-28'), true);
  assert.equal(isRealDate('2028-02-29'), true);
  assert.equal(isRealDate('2026-02-31'), false);
  assert.equal(isRealDate('26-02-01'), false);
  assert.equal(isRealDate(''), false);
});
