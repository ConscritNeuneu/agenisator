// Minimal Marionette client (no dependencies). Starts headless Firefox with a throwaway profile.
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { onCleanup, tempDir } from './tmp.js';

const keepFiles = Boolean(process.env.KEEP_TEST_FILES) && process.env.KEEP_TEST_FILES !== '0';

const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf';

// With marionette.port set to 0, Firefox picks a free port itself and writes it to this file of the
// profile, so parallel test files never race for the same port.
const PORT_FILE = 'MarionetteActivePort';

// Firefox processes still running. If the test process ends without quit() (crash, timeout,
// Ctrl-C, killed run), kill them, and wait for them to be gone, so no headless Firefox is left
// behind and none writes into a profile being removed (tmp.js removes the root afterwards).
// SIGKILL cannot be caught.
const live = new Set();
let cleanupInstalled = false;

function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return false; }
}

function killAll() {
  const pids = [];
  for (const proc of live) {
    try { proc.kill('SIGKILL'); pids.push(proc.pid); } catch (e) { /* already gone */ }
  }
  live.clear();
  for (let i = 0; i < 50 && pids.some(isAlive); i++) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}

function installCleanup() {
  if (cleanupInstalled) return;
  cleanupInstalled = true;
  onCleanup(killAll);
}

async function connect(profile, proc) {
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error('Firefox exited early');
    try {
      const port = Number(fs.readFileSync(path.join(profile, PORT_FILE), 'utf8').trim());
      if (!port) throw new Error('no port yet');
      return await new Promise((resolve, reject) => {
        const sock = net.connect(port, '127.0.0.1');
        sock.once('connect', () => resolve(sock));
        sock.once('error', reject);
      });
    } catch (e) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error('Could not connect to Marionette');
}

export class Firefox {
  // Options: { profile } reuses a profile directory (kept after quit, owned by the caller) to test a full restart;
  // { locale: 'en-US' } sets the browser and regional locale (date/time widgets follow it).
  static async launch({ profile: given, locale } = {}) {
    const profile = given ?? tempDir('ff');
    fs.rmSync(path.join(profile, PORT_FILE), { force: true }); // stale after a restart with the same profile
    const localePrefs = locale
      ? `user_pref("intl.locale.requested", "${locale}");\nuser_pref("intl.regional_prefs.use_os_locales", false);\nuser_pref("intl.accept_languages", "${locale}");\n`
      : '';
    fs.writeFileSync(
      path.join(profile, 'user.js'),
      `user_pref("marionette.port", 0);\nuser_pref("browser.shell.checkDefaultBrowser", false);\nuser_pref("datareporting.policy.dataSubmissionEnabled", false);\n${localePrefs}`,
    );
    const proc = spawn(
      process.env.FIREFOX_BIN || 'firefox',
      ['--headless', '--marionette', '--no-remote', '--profile', profile, 'about:blank'],
      // Firefox keeps a lock directory in TMPDIR; it goes under the test root too, so a killed Firefox
      // does not leave it in the shared temporary directory.
      { stdio: 'ignore', env: { ...process.env, TMPDIR: tempDir('ff-tmp') } },
    );
    installCleanup();
    live.add(proc);
    proc.once('exit', () => live.delete(proc));
    const ff = new Firefox(proc, profile);
    ff.keepProfile = Boolean(given);
    ff.sock = await connect(profile, proc);
    ff.sock.on('data', (d) => ff.onData(d));
    await ff.readHello();
    await ff.send('WebDriver:NewSession', { capabilities: {} });
    return ff;
  }

  constructor(proc, profile) {
    this.proc = proc;
    this.profile = profile;
    this.buf = Buffer.alloc(0);
    this.nextId = 1;
    this.waiting = new Map();
    this.helloResolve = null;
  }

  onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const colon = this.buf.indexOf(':');
      if (colon < 0) return;
      const len = Number(this.buf.subarray(0, colon).toString());
      if (this.buf.length < colon + 1 + len) return;
      const body = this.buf.subarray(colon + 1, colon + 1 + len).toString('utf8');
      this.buf = this.buf.subarray(colon + 1 + len);
      const msg = JSON.parse(body);
      if (Array.isArray(msg)) {
        const [, id, err, result] = msg;
        const w = this.waiting.get(id);
        this.waiting.delete(id);
        if (w) err ? w.reject(new Error(`${err.error}: ${err.message}`)) : w.resolve(result);
      } else if (this.helloResolve) {
        this.helloResolve(msg);
      }
    }
  }

  readHello() {
    return new Promise((resolve) => { this.helloResolve = resolve; });
  }

  send(name, params = {}) {
    const id = this.nextId++;
    const body = JSON.stringify([0, id, name, params]);
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.sock.write(`${Buffer.byteLength(body)}:${body}`);
    });
  }

  // Navigating to the same document with another (or no) fragment would never complete, so a page
  // left on a #view is first replaced by a blank page.
  async goto(url) {
    const cur = (await this.send('WebDriver:GetCurrentURL')).value;
    if (typeof cur === 'string' && cur.includes('#') && cur.split('#')[0] === url.split('#')[0]) {
      await this.send('WebDriver:Navigate', { url: 'about:blank' });
    }
    await this.send('WebDriver:Navigate', { url });
  }
  // Switch the top-menu view through the URL hash; resolves once the view is applied.
  async view(id) {
    await this.run('location.hash = arguments[0]', [id]);
    for (let i = 0; i < 100; i++) {
      if (await this.run('return document.body.dataset.view') === id) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('view not applied: ' + id);
  }
  async reload() { await this.send('WebDriver:Refresh'); }

  async run(script, args = []) {
    const r = await this.send('WebDriver:ExecuteScript', { script, args });
    return r.value;
  }

  // Before an element is used, the top-menu view that shows it is opened when the current one does not
  // (first listed view of its panel). Tests that care about a specific view call view() themselves.
  async ensureView(selector) {
    const list = await this.run(`const e = document.querySelector(arguments[0]);
      const p = e && e.closest('[data-views]');
      return p ? p.dataset.views.split(/\\s+/) : null;`, [selector]);
    if (!list) return;
    const visible = () => this.run('const e = document.querySelector(arguments[0]); return !!e && e.getClientRects().length > 0', [selector]);
    const current = await this.run('return document.body.dataset.view');
    if (list.includes(current) && await visible()) return;
    // Prefer a view where the element is actually displayed (a card part can be trimmed in one view).
    const order = list.includes(current) ? [...list.filter((v) => v !== current), current] : list;
    for (const v of order) {
      await this.view(v);
      if (await visible()) return;
    }
    await this.view(list[0]);
  }

  async find(selector) {
    await this.ensureView(selector);
    const r = await this.send('WebDriver:FindElement', { using: 'css selector', value: selector });
    return r.value[ELEMENT_KEY];
  }

  // The sticky top menu (ticket 93) can sit over an element Marionette considers in view, so the element
  // is centred first.
  async click(selector) {
    const id = await this.find(selector);
    await this.run('document.querySelector(arguments[0])?.scrollIntoView({ block: "center" })', [selector]);
    await this.send('WebDriver:ElementClick', { id });
  }

  // Replace an input's value by typing; fires real input events.
  async type(selector, text) {
    const id = await this.find(selector);
    await this.send('WebDriver:ElementClear', { id });
    if (text !== '') await this.send('WebDriver:ElementSendKeys', { id, text });
  }

  // Also used to choose a file in an <input type=file> (text is the absolute path).
  async sendKeys(selector, text) {
    await this.send('WebDriver:ElementSendKeys', { id: await this.find(selector), text });
  }

  async value(selector) {
    return this.run('return document.querySelector(arguments[0]).value', [selector]);
  }

  async text(selector) {
    return this.run('return document.querySelector(arguments[0]).textContent', [selector]);
  }

  async isVisible(selector) {
    return this.run('const e=document.querySelector(arguments[0]); return !!e && !e.hidden', [selector]);
  }

  // Prints the current page to A4 and returns the PDF bytes.
  async printPdf() {
    const r = await this.send('WebDriver:Print', {
      orientation: 'portrait', page: { width: 21, height: 29.7 }, background: false, shrinkToFit: false,
    });
    return Buffer.from(r.value ?? r, 'base64');
  }

  async quit() {
    try { await this.send('Marionette:Quit'); } catch (e) { /* connection closes on quit */ }
    await new Promise((resolve) => {
      if (this.proc.exitCode !== null) return resolve();
      const t = setTimeout(() => { this.proc.kill('SIGKILL'); }, 5000);
      this.proc.once('exit', () => { clearTimeout(t); resolve(); });
    });
    if (!this.keepProfile && !keepFiles) {
      fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }
}
