import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); });

async function fontsOf(openButton) {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  await ff.run(`const e = document.getElementById('building-name'); e.value = 'Résidence Test'; e.dispatchEvent(new Event('input', {bubbles: true}));`);
  await ff.click(openButton);
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fonts-')), 'p.pdf');
  fs.writeFileSync(out, await ff.printPdf());
  return execFileSync('pdffonts', [out], { encoding: 'utf8' });
}

test('agenda PDF printed from file:// embeds EB Garamond', async () => {
  assert.match(await fontsOf('#agenda-open'), /EBGaramond\S*\s+\S+.*\syes\s+yes\s+yes/);
});

test('PV PDF printed from file:// embeds EB Garamond', async () => {
  assert.match(await fontsOf('#pv-open'), /EBGaramond\S*\s+\S+.*\syes\s+yes\s+yes/);
});
