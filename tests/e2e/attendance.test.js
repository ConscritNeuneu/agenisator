import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agenisator-e2e-att-'));
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const wait = () => ff.run('return new Promise(r => setTimeout(r, 300))');
const stored = async () => JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
const CSV = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nAlpha;1;100\nBeta;2;200\nGamma;3;300\n';
async function importRegister() {
  const p = path.join(tmp, 'r.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
}
// Set a native select by value and fire change.
const choose = (sel, value) => ff.run(
  'const s = document.querySelector(arguments[0]); s.value = arguments[1]; s.dispatchEvent(new Event("change", {bubbles:true}));', [sel, value]);

test('record attendance, proxy and totals; survives reload; register replacement clears it', async () => {
  await importRegister();
  await choose('tr[data-holder="h1"] .att-status', 'present');
  await choose('tr[data-holder="h2"] .att-status', 'represented');
  await choose('tr[data-holder="h2"] .att-proxy', 'h1');
  const d = await stored();
  assert.equal(d.attendance.entries.h2.proxy.holderId, 'h1');
  assert.match(await ff.text('#attendance-totals'), /Participants à l'ouverture : 2 copropriétaire\(s\) ; Tantièmes Généraux 300/);
  await ff.reload();
  assert.match(await ff.text('#attendance-totals'), /Représentés : 1/);
  // replacing the register clears attendance
  const p = path.join(tmp, 'r2.csv'); fs.writeFileSync(p, CSV);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  assert.deepEqual((await stored()).attendance.entries, {});
});

test('unusual mandate prompts and is acknowledged with an explanation', async () => {
  await importRegister();
  await choose('tr[data-holder="h2"] .att-status', 'represented');
  await choose('tr[data-holder="h2"] .att-proxy', 'external');
  await ff.type(".att-external", "Tiers");
  await ff.click("#attendance-allocator");
  await ff.run('const c = document.querySelector("tr[data-holder=h2] .att-flag-unusual"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true}));');
  assert.match(await ff.text('#attendance-warnings'), /mandat inhabituel/);
  await ff.type('.att-explanation', 'Mandat manuscrit vérifié');
  await ff.click('.att-ack');
  const d = await stored();
  assert.equal(d.attendance.acknowledgments['unusual-mandate:h2'].explanation, 'Mandat manuscrit vérifié');
});

test('record an arrival event in the interface, with proposal, confirmation and persistence', async () => {
  await importRegister();
  await choose('tr[data-holder="h2"] .att-status', 'represented');
  await choose('tr[data-holder="h2"] .att-proxy', 'external');
  await ff.type('.att-external', 'Tiers');
  await ff.click('#attendance-allocator');
  await ff.click('.res-insert-end .res-insert-event');
  assert.match(await ff.text('#event-dialog .app-dialog-title'), /à la fin/);
  await choose('.ev-kind', 'arrival');
  await choose('.ev-subject', 'holder:h2');
  await ff.run('const t = document.querySelector(".ev-time"); t.value = "09:30";');
  await ff.click('.ev-propose');
  assert.match(await ff.text('.ev-proposal'), /Beta/);
  await ff.click('.ev-confirm');
  const d = await stored();
  assert.equal(d.attendance.entries.h2.status, 'present');
  assert.equal(d.attendance.events.length, 1);
  assert.equal(d.attendance.events[0].time, '09:30');
  assert.equal(d.attendance.events[0].beforeResolutionId, null);
  assert.equal(await ff.run('return document.querySelector("#event-dialog").open'), false);
  assert.match(await ff.text('.ev-item'), /Arrivée de Beta à 09 h 30/);
  await ff.reload();
  assert.match(await ff.text('.ev-item'), /Arrivée de Beta/);

  // Edit: cancel keeps, save changes time and note only.
  await ff.click('.ev-item .ev-edit');
  await ff.run('document.querySelector("#event-dialog .ev-time").value = "09:45"');
  await ff.click('#event-dialog .ev-cancel');
  assert.equal((await stored()).attendance.events[0].time, '09:30');
  await ff.click('.ev-item .ev-edit');
  await ff.run('document.querySelector("#event-dialog .ev-time").value = "09:45"');
  await ff.type('#event-dialog .ev-note', 'Arrivé en retard');
  await ff.click('#event-dialog .ev-save');
  const edited = (await stored()).attendance.events[0];
  assert.deepEqual([edited.time, edited.note, edited.beforeResolutionId], ['09:45', 'Arrivé en retard', null]);

  // Delete: cancel keeps, confirm restores the previous attendance.
  await ff.click('.ev-item .ev-delete');
  await ff.click('.ev-item .ev-delete-cancel');
  assert.equal((await stored()).attendance.events.length, 1);
  await ff.click('.ev-item .ev-delete');
  await ff.click('.ev-item .ev-delete-confirm');
  const after = await stored();
  assert.equal(after.attendance.events.length, 0);
  assert.equal(after.attendance.entries.h2.status, 'represented');
});

test('event subject list follows the event type and the current attendance', async () => {
  await importRegister();
  await choose('tr[data-holder="h1"] .att-status', 'present');
  await choose('tr[data-holder="h2"] .att-status', 'represented');
  await choose('tr[data-holder="h2"] .att-proxy', 'external');
  await ff.type('.att-external', 'Tiers');
  await ff.click('#attendance-allocator');
  await ff.click('.res-insert-end .res-insert-event');
  const subjects = () => ff.run('return [...document.querySelectorAll(".ev-subject option")].map((o) => o.value)');
  await choose('.ev-kind', 'arrival');
  assert.deepEqual(await subjects(), ['holder:h2', 'holder:h3']);
  await choose('.ev-kind', 'departure');
  assert.deepEqual(await subjects(), ['holder:h1', 'external:Tiers']);
  await choose('.ev-kind', 'proxy-change');
  assert.deepEqual(await subjects(), ['holder:h2']);
  await choose('.ev-kind', 'arrival');
  await choose('.ev-subject', 'holder:h2');
  await ff.run('document.querySelector(".ev-time").value = "09:30"');
  await ff.click('.ev-propose');
  await ff.click('.ev-confirm');
  await ff.click('.res-insert-end .res-insert-event');
  assert.deepEqual(await subjects(), ['holder:h3']);
  await choose('.ev-kind', 'proxy-change');
  assert.deepEqual(await subjects(), []);
  assert.equal(await ff.run('return !document.querySelector(".ev-empty").hidden'), true);
});

test('mandate flags have accessible help and a legend stating they change no count', async () => {
  await importRegister();
  await choose('tr[data-holder="h2"] .att-status', 'represented');
  await choose('tr[data-holder="h2"] .att-proxy', 'external');
  for (const f of ['ineligible', 'subdelegated', 'unusual']) {
    const title = await ff.run('return document.querySelector("tr[data-holder=h2] .att-flag-" + arguments[0]).closest("label").title', [f]);
    assert.ok(title.length > 10, `title for ${f}`);
    const legend = await ff.text(`[data-flag-help="${f}"]`);
    assert.ok(legend.length > 10, `legend for ${f}`);
  }
  assert.ok((await ff.text('#attendance-flags-note')).length > 10);
  // the note is outside the collapsed details, so always visible
  assert.equal(await ff.run('return !!document.querySelector("#attendance-flags-note").closest("details")'), false);
});

test('attendance summary and weights are grouped by thousands and right-aligned with tabular figures', async () => {
  const csv = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux\nAlpha;1;1500\nBeta;2;4200\nGamma;3;300\n';
  const p = path.join(tmp, 'big.csv'); fs.writeFileSync(p, csv);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  await choose('tr[data-holder="h1"] .att-status', 'present');
  await choose('tr[data-holder="h2"] .att-status', 'present');
  const totals = await ff.text('#attendance-totals');
  assert.match(totals, /Participants à l'ouverture : 2 copropriétaire\(s\) ; Tantièmes Généraux 5 700/);
  assert.match(totals, /Total : 3 copropriétaire\(s\) ; Tantièmes Généraux 6 000/);
  assert.doesNotMatch(totals, /\d{4}/);
  assert.match(await ff.text('tr[data-holder="h2"] td.num'), /^4 200$/);
  const style = await ff.run('const s = getComputedStyle(document.querySelector("#attendance-table td.num")); return [s.textAlign, s.fontVariantNumeric];');
  assert.equal(style[0], 'right');
  assert.match(style[1], /tabular-nums/);
  assert.match(await ff.text('#register-table'), /4 200/);
});

test('attendance table stays inside its card with 4 tantième keys and a represented external proxy (ticket 101)', async () => {
  await ff.send('WebDriver:SetWindowRect', { width: 1280, height: 900 });
  const csv = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux;Tantièmes Ascenseur;Tantièmes Boîte aux lettres;Tantièmes Parking\n'
    + 'Alpha;1;100;50;20;10\nBeta;2;200;60;30;20\nGamma;3;300;70;40;30\n';
  const p = path.join(tmp, 'r4.csv'); fs.writeFileSync(p, csv);
  await ff.sendKeys('#register-file', p);
  await wait();
  await ff.click('#register-confirm');
  await choose('tr[data-holder="h2"] .att-status', 'represented');
  await choose('tr[data-holder="h2"] .att-proxy', 'external');
  await ff.type('.att-external', 'Tiers');
  await ff.click('#attendance-allocator');
  await ff.run('document.querySelector("#attendance-table").scrollIntoView()');
  const overflow = await ff.run(`
    const sec = document.getElementById('attendance-section');
    const right = sec.getBoundingClientRect().right;
    const wrap = document.querySelector('#attendance-table').parentElement;
    const scrolls = wrap.classList.contains('table-scroll') && wrap.getBoundingClientRect().right <= right + 0.5;
    const out = [];
    for (const e of sec.querySelectorAll('*')) {
      if (scrolls && wrap.contains(e) && e !== wrap) continue;
      if (e.getBoundingClientRect().width && e.getBoundingClientRect().right > right + 0.5) out.push(e.tagName + '.' + e.className);
    }
    return { out, tableRight: document.querySelector('#attendance-table').getBoundingClientRect().right, right, scrolls };`);
  assert.deepEqual(overflow.out, [], JSON.stringify(overflow));
  // At 4 keys the table should fit without relying on the scroll safety net, so Mandataire stays on screen.
  assert.ok(overflow.tableRight <= overflow.right + 0.5, JSON.stringify(overflow));
  assert.ok(await ff.isVisible('tr[data-holder="h2"] .att-flag-unusual'));
});
