// A dossier opened from file:// must survive a full Firefox restart with the same profile.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;

test('file:// dossier survives a full Firefox restart (same profile)', async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-restart-'));
  try {
    let ff = await Firefox.launch({ profile });
    await ff.goto(URL_APP);
    assert.equal(await ff.run('return location.protocol'), 'file:');
    await ff.type('#building-name', 'Résidence Redémarrage');
    await ff.type('#meeting-date', '2026-09-08');
    await ff.click('.res-insert-end .res-insert-resolution');
    await ff.run('const e = document.querySelector(".res-title"); e.value = "Point persistant"; e.dispatchEvent(new Event("input", {bubbles:true}));');
    await ff.quit();

    ff = await Firefox.launch({ profile });
    try {
      await ff.goto(URL_APP);
      assert.equal(await ff.value('#building-name'), 'Résidence Redémarrage');
      assert.equal(await ff.value('#meeting-date'), '2026-09-08');
      assert.equal(await ff.value('.res-title'), 'Point persistant');
    } finally {
      await ff.quit();
    }
  } finally {
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
