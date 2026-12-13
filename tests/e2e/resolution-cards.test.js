// Resolution card header, status badges and « Aperçu » (ticket 95). Synthetic data from the printouts fixture.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, dossier, URL_APP } from './printouts-fixture.js';
import { correctBallot, recordNoDecision, clearOverride, overrideOutcome } from '../../src/corrections.js';
import { updateResolution } from '../../src/resolutions.js';

let ff;
before(async () => {
  ff = await openApp();
  let d = dossier('Texte synthétique. ');
  d.resolutions = updateResolution(d.resolutions, 'r19', { completion: 'dismissed' });
  const ballotOf = (id) => d.ballots.items.find((b) => b.resolutionId === id && b.kind === 'ballot');
  const fixed = correctBallot(d, ballotOf('r2').id, { choices: { h1: 'contre' }, reason: 'Erreur de saisie' });
  assert.equal(fixed.ok, true, fixed.error);
  d = fixed.dossier;
  const cleared = clearOverride(d, ballotOf('r8').id); // the fixture forces r8: drop it so r8 shows its calculated result
  assert.equal(cleared.ok, true, cleared.error);
  // r6: every participant votes against (a correction), so the calculated outcome is a rejection
  const against = Object.fromEntries(ballotOf('r6').entries.filter((e) => e.participating).map((e) => [e.holderId, 'contre']));
  const rejected = correctBallot(cleared.dossier, ballotOf('r6').id, { choices: against, reason: 'Erreur de saisie' });
  assert.equal(rejected.ok, true, rejected.error);
  const forced = overrideOutcome(rejected.dossier, ballotOf('r5').id, { adopted: false, reason: 'Décision de séance' });
  assert.equal(forced.ok, true, forced.error);
  d = forced.dossier;
  const none = recordNoDecision(d, 'r21', { reason: 'Reporté' });
  assert.equal(none.ok, true, none.error);
  d = none.dossier;
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(d)]);
  await ff.goto(URL_APP);
});
after(async () => { await ff.quit(); });

const badges = (id) => ff.run('return [...document.querySelectorAll(`.resolution[data-id="${arguments[0]}"] .res-header .badge`)].map((e) => e.textContent)', [id]);

test('AG view: header with number, title and outcome badges for every status', async () => {
  await ff.view('assemblee');
  assert.deepEqual(await badges('r1'), ['Information (sans vote)']);
  assert.deepEqual(await badges('r3'), ['Adoptée']);
  assert.deepEqual(await badges('r8'), ['Adoptée']);
  assert.deepEqual(await badges('r6'), ['Rejetée', 'Corrigée']);
  assert.deepEqual(await badges('r10'), ['Adoptée']); // second vote decides
  assert.deepEqual(await badges('r5'), ['Rejetée', 'Forcée']); // adopted by the vote, forced to rejected
  assert.deepEqual(await badges('r2'), ['Adoptée', 'Corrigée']);
  assert.deepEqual(await badges('r19'), ['Écartée']);
  assert.deepEqual(await badges('r21'), ['Sans décision']);
  const head = await ff.run('const h = document.querySelector(".resolution[data-id=\\"r3\\"] .res-header"); return [h.querySelector(".res-number").textContent, h.querySelector(".res-head-title").textContent]');
  assert.deepEqual(head, ['Résolution 3 (numéro provisoire)', 'Désignation du secrétaire']);
  assert.equal(await ff.run('return getComputedStyle(document.querySelector(".res-provisional")).fontSize'), '12.48px');
});

test('Préparation: draft / ready state and information badge, no outcome', async () => {
  await ff.view('preparation');
  assert.deepEqual(await badges('r21'), ['Brouillon']);
  assert.deepEqual(await badges('r3'), ['Terminée']);
  assert.deepEqual(await badges('r1'), ['Terminée', 'Information (sans vote)']);
  assert.equal(await ff.run('return document.querySelector(".ballot-badge") === null'), true);
});

test('vote result: outcome badge then figures in label / figures cells with unchanged wording', async () => {
  await ff.view('assemblee');
  const r = await ff.run(`const row = document.querySelector('.ballot-row[data-resolution="r3"]');
    return { badge: row.querySelector('.ballot-recorded .badge').textContent,
      line: row.querySelector('.ballot-result-pour').textContent,
      label: row.querySelector('.ballot-result-pour .ballot-result-label').textContent,
      sameX: new Set([...row.querySelectorAll('.ballot-result-figures')].map((e) => Math.round(e.getBoundingClientRect().left))).size };`);
  assert.equal(r.badge, 'Adoptée');
  assert.match(r.line, /^Votent POUR : \d+ copropriétaires sur 12, représentant [\d ]+\/10 024 tantièmes\.$/);
  assert.equal(r.label, 'Votent POUR :');
  assert.equal(r.sameX, 1);
});

test('« Aperçu » is collapsed by default and stays open across re-renders', async () => {
  await ff.view('assemblee');
  const open = (id) => ff.run('return document.querySelector(`.resolution[data-id="${arguments[0]}"] details.res-preview`).open', [id]);
  assert.equal(await open('r3'), false);
  await ff.click('.resolution[data-id="r3"] details.res-preview > summary');
  assert.equal(await open('r3'), true);
  // a re-render: a change of the card title commits and then the view is rebuilt by the « Avancement » change
  await ff.run('const s = document.querySelector(\'.resolution[data-id="r5"] .res-completion\'); s.value = "ready"; s.dispatchEvent(new Event("change", { bubbles: true }));');
  assert.equal(await open('r3'), true);
  assert.equal(await open('r4'), false);
  assert.deepEqual(await badges('r5'), ['Rejetée', 'Forcée']);
  await ff.click('.resolution[data-id="r3"] details.res-preview > summary');
  await ff.run('const s = document.querySelector(\'.resolution[data-id="r5"] .res-completion\'); s.value = "done"; s.dispatchEvent(new Event("change", { bubbles: true }));');
  assert.equal(await open('r3'), false);
});
