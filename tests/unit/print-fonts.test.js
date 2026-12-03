import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../../src/print.css', import.meta.url), 'utf8');

test('print.css declares bundled EB Garamond with relative URLs and a fallback stack', () => {
  const urls = [...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(urls.length >= 2);
  for (const u of urls) {
    assert.match(u, /^fonts\/[\w-]+\.woff2$/, 'relative so file:// works');
    assert.ok(fs.existsSync(new URL(`../../src/${u}`, import.meta.url)), `${u} exists`);
  }
  assert.match(css, /"EB Garamond", Garamond, "Linux Libertine O", serif/);
});

test('the font licence is shipped beside the fonts', () => {
  assert.match(fs.readFileSync(new URL('../../src/fonts/OFL.txt', import.meta.url), 'utf8'), /SIL OPEN FONT LICENSE/);
});
