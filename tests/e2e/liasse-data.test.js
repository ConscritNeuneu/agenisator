import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Firefox } from './firefox.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_APP = pathToFileURL(path.join(root, 'index.html')).href;
let ff;

before(async () => { ff = await Firefox.launch(); });
after(async () => { await ff.quit(); });
beforeEach(async () => {
  await ff.goto(URL_APP);
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
});

const stored = () => ff.run('return JSON.parse(localStorage.getItem("agenisator.dossier"))');
const setField = (sel, v) => ff.run(`const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', {bubbles: true}));`);
const setCheck = (sel, v) => ff.run(`const e = document.querySelector(${JSON.stringify(sel)}); e.checked = ${v}; e.dispatchEvent(new Event('input', {bubbles: true}));`);

test('syndic fieldset and default address are saved and survive a reload', async () => {
  await ff.view('immeuble');
  assert.equal(await ff.run('return document.getElementById("syndic-consultation") === null'), true);
  await setField('#building-default-address', '1 rue Test\n75000 Ville');
  await setField('#syndic-name', 'Syndic Exemple');
  await setField('#syndic-email', 'syndic@example.org');
  await setField('#syndic-address', '2 rue Autre');
  await setCheck('#syndic-volunteer', true);
  await setField('#syndic-sent-from', 'Paris');
  const d = await stored();
  assert.equal(d.building.defaultAddress, '1 rue Test\n75000 Ville');
  assert.deepEqual(d.syndic, { name: 'Syndic Exemple', email: 'syndic@example.org', address: '2 rue Autre', volunteer: true, sentFrom: 'Paris' });
  await ff.reload();
  await ff.view('immeuble');
  assert.equal(await ff.value('#building-default-address'), '1 rue Test\n75000 Ville');
  assert.equal(await ff.value('#syndic-name'), 'Syndic Exemple');
  assert.equal(await ff.run('return document.getElementById("syndic-volunteer").checked'), true);
  assert.equal(await ff.value('#syndic-sent-from'), 'Paris');
  // The default address is the placeholder of the syndic address field.
  await setField('#syndic-address', '');
  assert.equal(await ff.run('return document.getElementById("syndic-address").placeholder'), '1 rue Test\n75000 Ville');
});

test('meeting type and annexes are saved, survive a reload and are read-only in Assemblée générale and the consultation text is hidden there', async () => {
  await ff.view('preparation');
  assert.equal(await ff.value('#meeting-type'), 'ordinaire');
  await setField('#meeting-type', 'extraordinaire');
  await setField('#meeting-annexes', 'Comptes\n- Bilan');
  assert.equal(await ff.value('#meeting-consultation').then((v) => /6e jour ouvré/.test(v)), true);
  assert.equal(await ff.run('return getComputedStyle(document.getElementById("meeting-consultation").closest("label")).display !== "none"'), true);
  assert.equal(await ff.run('return document.getElementById("meeting-consultation").readOnly'), false);
  await setField('#meeting-consultation', 'Sur rendez-vous.');
  const d = await stored();
  assert.equal(d.meeting.type, 'extraordinaire');
  assert.equal(d.meeting.annexes, 'Comptes\n- Bilan');
  assert.equal(d.meeting.consultationText, 'Sur rendez-vous.');
  await ff.reload();
  await ff.view('preparation');
  assert.equal(await ff.value('#meeting-type'), 'extraordinaire');
  assert.equal(await ff.value('#meeting-annexes'), 'Comptes\n- Bilan');
  assert.equal(await ff.run('return getComputedStyle(document.getElementById("meeting-annexes").closest("label")).display !== "none" && !document.getElementById("meeting-annexes").readOnly'), true);
  assert.equal(await ff.value('#meeting-consultation'), 'Sur rendez-vous.');
  await ff.view('assemblee');
  assert.equal(await ff.run('return document.getElementById("meeting-type").disabled'), true);
  assert.equal(await ff.run('return getComputedStyle(document.getElementById("meeting-annexes").closest("label")).display === "none"'), true);
  assert.equal(await ff.run('return getComputedStyle(document.getElementById("meeting-consultation").closest("label")).display === "none"'), true);
  await ff.view('preparation');
  assert.equal(await ff.run('return document.getElementById("meeting-type").disabled'), false);
});

test('the syndic fieldset is only in Immeuble; the annual reset keeps it and clears annexes and type', async () => {
  await ff.view('preparation');
  assert.equal(await ff.run('return document.getElementById("syndic-name").getClientRects().length'), 0);
  await setField('#meeting-type', 'extraordinaire');
  await setField('#meeting-annexes', 'Comptes');
  await ff.view('immeuble');
  await setField('#syndic-name', 'Syndic Exemple');
  await setField('#building-default-address', 'Adresse');
  await ff.click('#reset-open');
  assert.match(await ff.text('#reset-retained'), /Syndic/);
  await ff.click('#reset-confirm');
  const d = await stored();
  assert.equal(d.syndic.name, 'Syndic Exemple');
  assert.equal(d.building.defaultAddress, 'Adresse');
  assert.equal(d.meeting.type, 'ordinaire');
  assert.equal(d.meeting.annexes, '');
});
