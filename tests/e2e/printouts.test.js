// Ticket 55: closing verification of epic #42. One long synthetic dossier (never real data) is
// loaded in Firefox over file://, then the agenda, a frozen edition and the minutes are printed to
// A4 PDF and checked with poppler (pdftotext -layout / -bbox, pdffonts, pdftoppm).
// The dossier and helpers are in printouts-fixture.js; the slow "pagination varied" tests are in
// the printouts-pagination-*.test.js files so that they run in parallel.
// Set PRINTOUTS_DIR=some/dir to keep the three PDFs and their text for visual review.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, URL_APP, tmp, openApp, TITLE, dossier, flatten, orderOf, pages, checkFrame, pdfText, save, checkThousands, pageCount } from './printouts-fixture.js';

let ff;
before(async () => { ff = await openApp(); });
after(async () => { await ff.quit(); });

const out = {};

test('load the synthetic dossier and print the agenda, a frozen edition and the minutes', async () => {
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify({ ...dossier(), revision: 1 })]);
  await ff.reload();
  await ff.click('#agenda-open');
  out.agenda = save('agenda.pdf', await ff.printPdf());
  await ff.click('#agenda-close');
  await ff.run('document.querySelector(".pub-print").click()');
  assert.equal(await ff.run('return document.title'), TITLE);
  out.frozen = save('frozen.pdf', await ff.printPdf());
  await ff.click('#agenda-close');
  await ff.click('#pv-open');
  out.pv = save('pv.pdf', await ff.printPdf());
  await ff.click('#pv-close');
  for (const k of ['agenda', 'frozen', 'pv']) fs.writeFileSync(path.join(tmp, `${k}.txt`), pdfText(out[k]));
});

test('agenda structure: title, sections, numbering without the draft, procedure lines, preambles, group', () => {
  const raw = pdfText(out.agenda);
  const flat = flatten(raw);
  assert.match(raw, /^\s*ORDRE DU JOUR\s*$/m);
  orderOf(flat, [
    /ORDRE DU JOUR/, /BILAN DE LA COPROPRIÉTÉ/i, /01 – Rapport du conseil syndical/, /Point d'information sans vote/,
    /ORGANISATION/i, /02 – Désignation du président de séance/, /Condition de majorité de l'article 24/,
    /CONTEXTE-PRESIDENT/, /Projet de résolution :/, /Texte Désignation du président de séance\./,
    /03 – Désignation du secrétaire/, /04 – Approbation des comptes/, /Poste 40/, /Fin du tableau\./,
    /06 – Travaux de la cour intérieure/, /Projets de résolution :/, /06-A – Travaux de la cour : devis/, /06-B –/, /07 –/,
    /Vote aux tantièmes Tantièmes Ascenseur/, /CONTEXTE-ASCENSEUR/,
  ]);
  assert.match(flat, /DIVERS/i);
  // The draft is omitted and numbering has no gap: 23 items, one draft, one group of two members => numbers 01..20 with 06 shared.
  const numbers = [...new Set([...flat.matchAll(/(?:^| )(\d{2})(?:-[A-Z])? – /g)].map((m) => m[1]))];
  assert.deepEqual(numbers, Array.from({ length: numbers.length }, (_, i) => String(i + 1).padStart(2, '0')));
  assert.equal(numbers.length, 20);
  assert.doesNotMatch(flat, /Brouillon jamais imprimé|TEXTE-BROUILLON/);
  // No vote or internals in the agenda.
  assert.doesNotMatch(flat, /Adoptée|Rejetée|Votent POUR|MOTIF-INTERNE|forcé/);
  checkThousands(flat, 'agenda', false);
});

test('frozen edition prints the notified text, not later working edits', () => {
  const flat = flatten(pdfText(out.frozen));
  assert.match(flat, /Texte Local à vélos\./);
  assert.doesNotMatch(flat, /MODIFIE-APRES-NOTIFICATION|Brouillon jamais imprimé/);
  assert.match(flatten(pdfText(out.agenda)), /MODIFIE-APRES-NOTIFICATION/);
  assert.match(flat, /01 – Rapport du conseil syndical/);
});

test('every page of the agenda, the frozen edition and the PV has the footer and a free paraphe band', () => {
  const nAgenda = checkFrame(out.agenda, 'agenda');
  const nFrozen = checkFrame(out.frozen, 'frozen edition');
  const nPv = checkFrame(out.pv, 'PV');
  assert.ok(nAgenda >= 4 && nFrozen >= 4 && nPv >= 6, `pages: ${nAgenda} / ${nFrozen} / ${nPv}`);
  for (const f of [out.agenda, out.frozen, out.pv]) assert.match(execFileSync('pdfinfo', [f], { encoding: 'utf8' }), /Page size:\s+59[56] x 84[12] pts \(A4\)/);
});

test('no agenda or PV page ends on a lone heading, procedure line or "Projet de résolution :" label', () => {
  for (const [name, f] of [['agenda', out.agenda], ['frozen edition', out.frozen], ['PV', out.pv]]) {
    for (let p = 1, n = pageCount(f); p <= n; p++) {
      const lines = execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', f, '-'], { encoding: 'utf8' }).split('\n').map((l) => l.trim()).filter(Boolean);
      const last = lines.filter((l) => l !== TITLE).at(-1);
      assert.doesNotMatch(last, /^(Projets? de résolution :|\d{2}(-[A-Z])? –.*|RÉSOLUTION N°\d+|Condition de majorité.*|Point d'information sans vote|[A-ZÉÈ' ]{6,})$/, `${name} page ${p} ends with "${last}"`);
    }
  }
});

test('PV structure: title block, opening, attendance groups, bands in agenda order, closing, signatures', () => {
  const raw = pdfText(out.pv);
  const flat = flatten(raw);
  orderOf(flat, [
    /PROCÈS-VERBAL DE SÉANCE DE L'ASSEMBLÉE GÉNÉRALE ORDINAIRE DES COPROPRIÉTAIRES DU 12 RUE DES TESTS, 75000 VILLE AU TITRE DE L'ANNÉE 2025/,
    /Le 10 mars 2026 à 18 h 30, sur convocation/, /chez Mme Hôte – la salle commune/,
    /Après vérification de la feuille de présence signée en entrant en séance, il est constaté que :/,
    /Copropriétaires présents : 5\/12 copropriétaires représentant 5 030\/10 024 tantièmes :/,
    /Copropriétaires représentés : 1\/12 copropriétaires représentant 811\/10 024 tantièmes : COPRO6 \(811\) \(représenté par COPRO1\)/,
    /Copropriétaires ayant voté par correspondance : 2\/12 copropriétaires représentant 1 907\/10 024 tantièmes :/,
    /Sont présents ou représentés : 6\/12 copropriétaires représentant 5 841\/10 024 tantièmes\./,
    /Copropriétaires absents et non représentés : 4\/12 copropriétaires représentant 2 276\/10 024 tantièmes/,
    /se trouvant régulièrement constituée avec 5 841\/10 024 tantièmes généraux et 6\/12 copropriétaires présents ou représentés, peut valablement délibérer\./,
    /Copropriétaires arrivés en cours d'assemblée : Arrivée au vote 11 : COPRO12 \(306\)/,
  ]);
  assert.match(raw, /^\s*PROCÈS-VERBAL DE SÉANCE DE L'ASSEMBLÉE GÉNÉRALE\s*$/m);
  assert.doesNotMatch(flat, /Président de séance :|Présences|Délibérations|Clôture/);
  // Bands once per agenda number, in agenda order, no gap, draft omitted although the ballots were recorded out of order.
  const bands = [...flat.matchAll(/RÉSOLUTION N°(\d+)/g)].map((m) => m[1]);
  assert.deepEqual(bands, Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0')));
  orderOf(flat, [/RÉSOLUTION N°03/, /RÉSOLUTION N°04/, /RÉSOLUTION N°05/, /RÉSOLUTION N°06/, /06-A – TRAVAUX DE LA COUR : DEVIS/, /06-B –/, /RÉSOLUTION N°07/, /RÉSOLUTION N°10/, /Arrivée de COPRO12/, /RÉSOLUTION N°11/]);
  // Arrival event prose sits between resolutions 10 and 11 (the vote it precedes).
  assert.match(flat, /Arrivée de COPRO12\. La feuille de présence fait désormais état de 6 147\/10 024 tantièmes généraux et 7\/12 copropriétaires présents ou représentés\./);
  assert.doesNotMatch(flat, /Brouillon jamais imprimé|TEXTE-BROUILLON|CONTEXTE-PRESIDENT|CONTEXTE-ASCENSEUR|BILAN DE LA COPROPRIÉTÉ|Travaux de la cour intérieure/i);
  // Information points, requirement boxes, key named, second ballot, council, closing, signatures, Important.
  assert.match(flat, /Résolution n'ayant pas fait l'objet d'un vote/);
  assert.match(flat, /Majorité requise : \d[\d ]* tantièmes \(article 24\) Résolution adoptée/);
  assert.match(flat, /Majorité requise : [\d ]+ tantièmes ascenseur \(article 25\)/);
  assert.match(flat, /Second vote \(article 25-1\)/);
  orderOf(flat, [/RÉSOLUTION N°18/, /Sont élus :/, /Alice/, /Bob/, /Ne sont pas élus :/, /Chloé/, /Dan/, /La durée du mandat est de trois ans\./,
    /Sur interpellation du Président, personne ne demandant la parole, la séance est levée à 21 h 15\./, /Le président Les Scrutateurs Le secrétaire/, /Important :/]);
  assert.match(raw, /Mme Présidente/);
  // Override flag, internal reason and screen-only wording never print.
  assert.doesNotMatch(flat, /MOTIF-INTERNE-SECRET|forcé|Résultat forcé|vérifiés par le secrétaire|Candidat :|Second vote immédiat/);
  assert.doesNotMatch(flat, /À \d+ h \d+|19 h 05/);
});

test('numbers use thin grouping: 3 250 style and n/N tantièmes everywhere in the PV', () => {
  const flat = flatten(pdfText(out.pv));
  checkThousands(flat, 'PV');
  assert.doesNotMatch(flat.replace(/\d{2}\/\d{2}\/\d{4}/g, ''), /\d{1,3}\/\d{4,}\b/);
  assert.match(flat, /Majorité requise : 5 013 tantièmes \(article 25\)/);
  assert.match(flat, /Majorité requise : 4 001 tantièmes ascenseur \(article 25\)/);
  assert.match(flat, /représentant 3 000\/8 000 tantièmes/, 'the lift key has its own denominator');
});

test('attendance change after a ballot leaves that ballot as printed; items follow agenda order', () => {
  const flat = flatten(pdfText(out.pv));
  const block = (n) => flat.slice(flat.search(new RegExp(`RÉSOLUTION N°${String(n).padStart(2, '0')}\\b`)), flat.search(new RegExp(`RÉSOLUTION N°${String(n + 1).padStart(2, '0')}\\b`)));
  // r4 (N°04) was recorded after r14 and r5: still in agenda position, with the opening attendance plus correspondence.
  assert.match(block(4), /Votent POUR : 8 copropriétaires sur 12, représentant 7 748\/10 024 tantièmes/);
  // r14 (N°12) was recorded BEFORE COPRO12's arrival (placed before N°11): its counts stay at 6 participants.
  assert.match(block(12), /Ne participent pas au vote : 6 copropriétaires sur 12, représentant 4 183\/10 024 tantièmes/);
  assert.doesNotMatch(block(12), /COPRO12/);
  // N°11 and N°13 were recorded after the arrival: COPRO12 votes.
  assert.match(block(11), /Vote CONTRE : 1 copropriétaire sur 12, représentant 306\/10 024 tantièmes : COPRO12 \(306\)/);
  assert.match(block(13), /COPRO12 \(306\)/);
});

test('fonts are embedded and the band, small caps and boxes print without backgrounds', () => {
  for (const f of [out.agenda, out.frozen, out.pv]) {
    const fonts = execFileSync('pdffonts', [f], { encoding: 'utf8' });
    assert.match(fonts, /EBGaramond\S*\s+\S+.*\syes\s+yes\s+yes/);
    assert.doesNotMatch(fonts, /Type 3/);
  }
  // Printed with background:false (Firefox.printPdf): the band is still grey. Sample a pixel left of the band text.
  const all = pages(out.pv);
  const pageNo = all.findIndex((ws) => ws.some((w) => w.text === 'RÉSOLUTION'));
  const band = all[pageNo].find((w) => w.text === 'RÉSOLUTION');
  const pgm = path.join(tmp, 'band');
  execFileSync('pdftoppm', ['-r', '72', '-gray', '-f', String(pageNo + 1), '-l', String(pageNo + 1), out.pv, pgm]);
  const file = fs.readdirSync(tmp).find((n) => n.startsWith('band') && n.endsWith('.pgm'));
  const buf = fs.readFileSync(path.join(tmp, file));
  const header = buf.toString('latin1', 0, 20).match(/^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/);
  const width = Number(header[1]);
  const data = buf.subarray(header[0].length);
  const y = Math.round((band.y0 + band.y1) / 2);
  const pixel = data[y * width + Math.round(band.x0) - 6];
  assert.ok(pixel > 120 && pixel < 245, `band pixel is ${pixel}, expected a grey`);
  const white = data[y * width + 5];
  assert.ok(white > 250, 'margin stays white');
  // Small caps are emulated with uppercase text, so they are extractable.
  assert.match(flatten(pdfText(out.pv)), /06-A – TRAVAUX DE LA COUR/);
});

test('JSON backup round-trips the new fields and an old backup without them imports unchanged', async () => {
  await ff.run('window.__blob = null; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };');
  await ff.click('#export-button');
  await ff.run('return new Promise(r => setTimeout(r, 200))');
  const json = await ff.run('return window.__blob.text()');
  const exported = JSON.parse(json);
  assert.equal(Object.keys(exported.resolutions.groupTitles).length, 1);
  assert.equal(exported.resolutions.sections.length, 3);
  assert.equal(exported.resolutions.items.filter((r) => r.preamble).length, 2);
  // Import into an empty state: same dossier, same printed PV text.
  const pvBefore = await ff.run('document.getElementById("pv-open").click(); const t = document.getElementById("pv-preview").textContent; document.getElementById("pv-close").click(); return t;');
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  const f = save('backup.json', json);
  await ff.sendKeys('#import-file', f);
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  await ff.click('#import-confirm');
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  const back = JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
  assert.deepEqual({ ...back, revision: 0 }, { ...exported, revision: 0 });
  assert.equal(await ff.run('document.getElementById("pv-open").click(); const t = document.getElementById("pv-preview").textContent; document.getElementById("pv-close").click(); return t;'), pvBefore);
  // Old backup: strip the new fields.
  const old = structuredClone(exported);
  delete old.resolutions.groupTitles; delete old.resolutions.sections;
  old.resolutions.items.forEach((r) => { delete r.preamble; });
  delete old.meeting.runningTitle; delete old.minutes.openingText;
  await ff.run('localStorage.clear()');
  await ff.goto(URL_APP);
  await ff.sendKeys('#import-file', save('old.json', JSON.stringify(old)));
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  await ff.click('#import-confirm');
  await ff.run('return new Promise(r => setTimeout(r, 300))');
  const imported = JSON.parse(await ff.run('return localStorage.getItem("agenisator.dossier")'));
  // Only the defaults of the missing fields are filled in; everything else (including the resolutions) is unchanged.
  assert.deepEqual(imported.resolutions, old.resolutions);
  assert.equal(imported.meeting.runningTitle || '', '');
  assert.match(imported.minutes.openingText, /^Le \{date\} à \{heure\}/);
  const { openingText: _o, ...minutesRest } = imported.minutes;
  assert.deepEqual({ ...imported, revision: 0, meeting: { ...imported.meeting, runningTitle: old.meeting.runningTitle }, minutes: minutesRest },
    { ...old, revision: 0, meeting: { ...old.meeting, runningTitle: old.meeting.runningTitle } });
  assert.equal('groupTitles' in imported.resolutions || 'sections' in imported.resolutions, false);
});

test('the README documents the page-number setting, the font and the test commands', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /Imprimer les en-têtes et pieds de page/);
  assert.match(readme, /print\.print_headerright/);
  assert.match(readme, /EB Garamond/);
  assert.match(readme, /npm run test:e2e/);
  assert.match(readme, /npm run test:all/);
});
