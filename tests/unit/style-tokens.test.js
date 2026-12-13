import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../../src/style.css', import.meta.url), 'utf8');

test('style.css has no literal colour outside the token declarations', () => {
  const offenders = css.split('\n')
    .map((line, i) => ({ line, n: i + 1 }))
    .filter(({ line }) => !/^\s*--[a-z-]+:/.test(line))
    .filter(({ line }) => /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(line));
  assert.deepEqual(offenders, []);
});

test('everything new for the screen sits inside @media screen (the previews are printed from the same page)', () => {
  const marker = css.indexOf('/* ===== Visual foundation');
  assert.ok(marker > 0);
  assert.match(css.slice(marker), /^[^{]*\n@media screen \{/);
  // The block is the last thing in the file: no rule after its closing brace.
  const screenBlock = css.slice(css.indexOf('@media screen {', marker));
  let depth = 0; let end = -1;
  for (let i = 0; i < screenBlock.length; i++) {
    if (screenBlock[i] === '{') depth++;
    if (screenBlock[i] === '}' && --depth === 0) { end = i; break; }
  }
  assert.equal(screenBlock.slice(end + 1).trim(), '');
});
