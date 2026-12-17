// Temporary files of a test process. Every test gets its directories and paths from here, never from
// os.tmpdir() or fs.mkdtempSync directly. All of them live under one root, `agenisator-<random>`,
// created lazily under os.tmpdir() (so TMPDIR is respected) and removed when the process ends: after
// a pass, a failure, an uncaught error, and on SIGINT, SIGTERM and SIGHUP.
// Set KEEP_TEST_FILES=1 to keep everything (Firefox profiles included); the root path is printed.
// Files that a person asked for (PRINTOUTS_DIR, PV_SAMPLE_PDF, FINAL_PDF_DIR) are outside this root
// and never deleted. SIGKILL or a hard crash can still leave the root behind.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const keep = Boolean(process.env.KEEP_TEST_FILES) && process.env.KEEP_TEST_FILES !== '0';

let root = null;
let counter = 0;
let installed = false;
const stoppers = []; // functions that stop processes writing under the root; run before removal

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Registers a function that stops (and, when it can, waits for) processes using the root.
export function onCleanup(stop) {
  install();
  stoppers.push(stop);
}

function cleanup() {
  while (stoppers.length) {
    try { stoppers.pop()(); } catch (e) { /* already gone */ }
  }
  if (!root) return;
  const dir = root;
  root = null;
  if (keep) {
    process.stderr.write(`KEEP_TEST_FILES: test files kept in ${dir}\n`);
    return;
  }
  // A just-killed Firefox may still write into its profile: retry on ENOTEMPTY and friends.
  for (let i = 0; i < 50; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); return; } catch (e) { sleepSync(100); }
  }
}

function install() {
  if (installed) return;
  installed = true;
  process.on('exit', cleanup);
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
    // `on`, not `once`: Ctrl-C signals the whole process group, so a second signal can arrive (from
    // the test runner) while cleaning up, and must not kill the process half way.
    process.on(signal, () => { cleanup(); process.exit(code); });
  }
}

export function tempRoot() {
  install();
  if (!root) root = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-'));
  return root;
}

// A new empty directory under the root. The prefix only helps to recognise it when kept.
export function tempDir(prefix = 'tmp') {
  return fs.mkdtempSync(path.join(tempRoot(), `${prefix.replace(/-+$/, '')}-${++counter}-`));
}

// A path for a file (not created) in its own new directory.
export function tempFile(name) {
  return path.join(tempDir('f'), name);
}
