import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meetingPhase } from '../../src/phase.js';
import { parseRegisterCsv, exportRegisterCsv, validateRegister, createEmptyRegister, applyRegister, replacementEffects } from '../../src/register.js';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';

const HEAD = 'Nom du copropriétaire;Numéro des lots;Tantièmes Généraux';

test('parses a simple register with stable holder IDs and text lots', () => {
  const r = parseRegisterCsv(`${HEAD}\nDupont;001,002;150\nMartin;3;250\n`);
  assert.equal(r.ok, true);
  assert.deepEqual(r.register.keys, ['Tantièmes Généraux']);
  assert.deepEqual(r.register.holders.map((h) => h.id), ['h1', 'h2']);
  assert.deepEqual(r.register.holders[0].lots, ['001', '002']);
  assert.equal(r.register.holders[0].weights['Tantièmes Généraux'], 150);
  assert.equal(r.summary.ownerCount, 2);
  assert.deepEqual(r.summary.totals, { 'Tantièmes Généraux': 400 });
});

test('accepts BOM, CRLF, quoted cells with doubled quotes, separators and newlines', () => {
  const csv = '﻿' + `${HEAD};Tantièmes Ascenseur\r\n"Dupont ""Jo""; fils";"1,2";10;5\r\n"Mar\ntin";3;20;0\r\n`;
  const r = parseRegisterCsv(csv);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.register.holders[0].name, 'Dupont "Jo"; fils');
  assert.deepEqual(r.register.holders[0].lots, ['1', '2']);
  assert.equal(r.register.holders[1].name, 'Mar\ntin');
  assert.deepEqual(r.summary.totals, { 'Tantièmes Généraux': 30, 'Tantièmes Ascenseur': 5 });
});

test('equal names are different holders', () => {
  const r = parseRegisterCsv(`${HEAD}\nDupont;1;10\nDupont;2;10\n`);
  assert.equal(r.ok, true);
  assert.notEqual(r.register.holders[0].id, r.register.holders[1].id);
});

function errs(csv) { const r = parseRegisterCsv(csv); assert.equal(r.ok, false); return r.errors; }

test('reports errors with row and column context', () => {
  let e = errs(`${HEAD}\n;1;10\n`);
  assert.deepEqual([e[0].row, e[0].column, e[0].code], [2, 'Nom du copropriétaire', 'missing-name']);
  e = errs(`${HEAD}\nA;;10\n`);
  assert.deepEqual([e[0].row, e[0].column, e[0].code], [2, 'Numéro des lots', 'missing-lots']);
  e = errs(`${HEAD}\nA;1;\n`);
  assert.deepEqual([e[0].row, e[0].column, e[0].code], [2, 'Tantièmes Généraux', 'blank-weight']);
  for (const bad of ['-5', '1.5', 'abc', '99999999999']) {
    e = errs(`${HEAD}\nA;1;${bad}\n`);
    assert.equal(e[0].column, 'Tantièmes Généraux', bad);
    assert.match(e[0].code, /invalid-weight|weight-out-of-range/, bad);
  }
  e = errs(`${HEAD}\nA;1;5\nB;1;6\n`);
  assert.equal(e[0].code, 'lot-conflict');
  assert.equal(e[0].row, 3);
  assert.match(e[0].message, /lot 1/i);
  e = errs(`${HEAD}\nA;1;5\nA;1;5\n`);
  assert.equal(e[0].code, 'duplicate-row');
  assert.equal(e[0].row, 3);
});

test('header errors: duplicate, missing required, blank', () => {
  assert.equal(errs(`${HEAD};Tantièmes Généraux\nA;1;1;1\n`)[0].code, 'duplicate-header');
  assert.equal(errs('Nom;Numéro des lots;Tantièmes Généraux\nA;1;1\n')[0].code, 'bad-header');
  assert.equal(errs('Nom du copropriétaire;Numéro des lots\nA;1\n')[0].code, 'bad-header');
  assert.equal(errs(`${HEAD};\nA;1;1;1\n`)[0].code, 'blank-header');
});

test('wrong cell count, unterminated quote, empty file', () => {
  assert.equal(errs(`${HEAD}\nA;1\n`)[0].code, 'cell-count');
  assert.equal(errs(`${HEAD}\n"A;1;5\n`)[0].code, 'bad-csv');
  assert.equal(errs('')[0].code, 'empty');
  assert.equal(errs(`${HEAD}\n`)[0].code, 'no-holders');
});

test('general-key zero is flagged for review but valid; explicit zero required', () => {
  const r = parseRegisterCsv(`${HEAD}\nA;1;0\nB;2;10\n`);
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.warnings[0].row, 2);
  assert.equal(r.warnings[0].code, 'general-zero');
});

test('export is quoted CSV and round-trips identically; formulas stay text', () => {
  const csv = `${HEAD};Tantièmes Ascenseur\n"=1+1;x";"001,002";10;0\n"+cmd ""q""";"3";20;7\n`;
  const r = parseRegisterCsv(csv);
  assert.equal(r.ok, true);
  const out = exportRegisterCsv(r.register);
  assert.equal(out.charCodeAt(0), 0xfeff);
  assert.match(out, /"=1\+1;x"/);
  const r2 = parseRegisterCsv(out);
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.register, r.register);
  assert.equal(exportRegisterCsv(r2.register), out);
  assert.equal(r2.register.holders[0].name, '=1+1;x');
});

test('validateRegister rejects broken shapes', () => {
  assert.equal(validateRegister(createEmptyRegister()).ok, true);
  assert.equal(validateRegister({ keys: [], holders: [] }).ok, true);
  assert.equal(validateRegister({ keys: ['A'], holders: [] }).ok, false);
  assert.equal(validateRegister({ keys: ['Tantièmes Généraux'], holders: [{ id: 'h1', name: 'x', lots: ['1'], weights: {} }] }).ok, false);
});

test('dossier carries a register; older dossiers without one get an empty register', () => {
  const d = createEmptyDossier();
  assert.deepEqual(d.register, createEmptyRegister());
  const { register, ...old } = d;
  const v = validateDossier(old);
  assert.equal(v.ok, true);
  assert.deepEqual(v.dossier.register, createEmptyRegister());
  const parsed = parseRegisterCsv(`${HEAD}\nA;1;10\n`);
  const withReg = { ...d, register: parsed.register };
  assert.deepEqual(validateDossier(withReg).dossier.register, parsed.register);
  assert.equal(validateDossier({ ...d, register: { keys: ['x'], holders: 3 } }).ok, false);
});

test('applyRegister keeps text, building and meeting details; replaces register only', () => {
  const d = createEmptyDossier();
  d.building.name = 'Rés';
  d.meeting.place = 'Salle';
  const parsed = parseRegisterCsv(`${HEAD}\nA;1;10\n`);
  const next = applyRegister(d, parsed.register);
  assert.equal(next.building.name, 'Rés');
  assert.equal(next.meeting.place, 'Salle');
  assert.deepEqual(next.register, parsed.register);
  assert.deepEqual(d.register, createEmptyRegister());
});

const CHEAD = 'Nom du copropriétaire;Numéro des lots;Commentaire;Tantièmes Généraux';
const AHEAD = 'Nom du copropriétaire;Numéro des lots;Adresse;Tantièmes Généraux';
const ACHEAD = 'Nom du copropriétaire;Numéro des lots;Adresse;Commentaire;Tantièmes Généraux';

test('comment column is optional on import and defaults to empty', () => {
  const r = parseRegisterCsv(`${HEAD}\nDupont;1;150\n`);
  assert.equal(r.ok, true);
  assert.equal(r.register.holders[0].comment, '');
});

test('comment column is read, with quoted separators and newlines', () => {
  const r = parseRegisterCsv(`${CHEAD}\nDupont;1;"a; b\nsecond line";150\nMartin;2;;250\n`);
  assert.equal(r.ok, true);
  assert.equal(r.register.holders[0].comment, 'a; b\nsecond line');
  assert.equal(r.register.holders[1].comment, '');
  assert.deepEqual(r.register.keys, ['Tantièmes Généraux']);
});

test('CSV round trip keeps comments, export always writes the column', () => {
  const first = parseRegisterCsv(`${CHEAD}\nDupont;1;"note; ""x""\nligne 2";150\n`);
  const csv = exportRegisterCsv(first.register);
  assert.ok(csv.includes('Commentaire'));
  const again = parseRegisterCsv(csv);
  assert.equal(again.ok, true);
  assert.deepEqual(again.register, first.register);
  const old = exportRegisterCsv(parseRegisterCsv(`${HEAD}\nDupont;1;150\n`).register);
  assert.ok(old.includes('Commentaire'));
});

test('validateRegister accepts holders without comment and rejects a non-text comment', () => {
  const base = { keys: ['Tantièmes Généraux'], holders: [{ id: 'h1', name: 'A', lots: ['1'], weights: { 'Tantièmes Généraux': 1 } }] };
  const v = validateRegister(base);
  assert.equal(v.ok, true);
  assert.equal(v.register.holders[0].comment, '');
  const bad = structuredClone(base); bad.holders[0].comment = 5;
  assert.equal(validateRegister(bad).ok, false);
});

test('validateDossier accepts old JSON without comment and keeps comments in a round trip', () => {
  const d = createEmptyDossier();
  d.register = parseRegisterCsv(`${CHEAD}\nDupont;1;remarque;150\n`).register;
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true);
  assert.equal(v.dossier.register.holders[0].comment, 'remarque');
  const old = JSON.parse(JSON.stringify(d));
  delete old.register.holders[0].comment;
  const vo = validateDossier(old);
  assert.equal(vo.ok, true);
  assert.equal(vo.dossier.register.holders[0].comment, '');
});

test('empty register exports a header-only template; importing it is refused as no-holders', () => {
  const out = exportRegisterCsv(createEmptyRegister()).replace(/^﻿/, '');
  assert.equal(out.trim().replaceAll('"', ''), 'Nom du copropriétaire;Pluriel;Numéro des lots;Nom pour courrier;Adresse;Courriel;Mode de notification;Date du choix;Commentaire;Tantièmes Généraux');
  const r = parseRegisterCsv(out);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'no-holders');
});

test('empty register with extra keys keeps them in the template header', () => {
  const out = exportRegisterCsv({ keys: ['Tantièmes Généraux', 'Ascenseur'], holders: [] });
  assert.match(out.replaceAll('"', ''), /Commentaire;Tantièmes Généraux;Ascenseur/);
});

test('address column: optional, $ separates lines, empty lines dropped and trimmed', () => {
  const r = parseRegisterCsv(`${AHEAD}\nDupont;1;12 rue X$ Bât. B $$75001 Paris;150\nMartin;2;;250\n`);
  assert.equal(r.ok, true);
  assert.equal(r.register.holders[0].address, '12 rue X\nBât. B\n75001 Paris');
  assert.equal(r.register.holders[0].comment, '');
  assert.equal(r.register.holders[1].address, '');
  const none = parseRegisterCsv(`${HEAD}\nDupont;1;150\n`);
  assert.equal(none.register.holders[0].address, '');
});

test('address and comment together, with comment alone still accepted', () => {
  const r = parseRegisterCsv(`${ACHEAD}\nDupont;1;1 rue A$Paris;note;150\n`);
  assert.equal(r.ok, true);
  assert.equal(r.register.holders[0].address, '1 rue A\nParis');
  assert.equal(r.register.holders[0].comment, 'note');
  const c = parseRegisterCsv(`${CHEAD}\nDupont;1;note;150\n`);
  assert.equal(c.register.holders[0].comment, 'note');
  assert.equal(c.register.holders[0].address, '');
});

test('wrong column order is rejected with a French error naming the column', () => {
  const r = parseRegisterCsv('Nom du copropriétaire;Numéro des lots;Commentaire;Adresse;Tantièmes Généraux\nA;1;n;x;10\n');
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /Adresse/);
  assert.match(r.errors[0].message, /Commentaire/);
});

test('address $ round trip: import, export with $, re-import gives the same register', () => {
  const first = parseRegisterCsv(`${ACHEAD}\nDupont;1;12 rue X$Bât. B$75001 Paris;n;150\n`);
  const csv = exportRegisterCsv(first.register);
  assert.ok(csv.includes('12 rue X$Bât. B$75001 Paris'));
  assert.deepEqual(parseRegisterCsv(csv).register, first.register);
});

test('validateRegister and JSON: address kept, older data without address defaults to empty', () => {
  const d = createEmptyDossier();
  d.register = parseRegisterCsv(`${AHEAD}\nDupont;1;1 rue A$Paris;150\n`).register;
  const v = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.equal(v.ok, true);
  assert.equal(v.dossier.register.holders[0].address, '1 rue A\nParis');
  const old = JSON.parse(JSON.stringify(d));
  delete old.register.holders[0].address;
  assert.equal(validateDossier(old).dossier.register.holders[0].address, '');
  old.register.holders[0].address = 3;
  assert.equal(validateDossier(old).ok, false);
});

function notifiedDossier({ started = false } = {}) {
  const d = createEmptyDossier();
  d.building.name = 'Rés';
  d.meeting.place = 'Salle';
  d.minutes.president = 'Mme X';
  d.resolutions.items = [
    { id: 'r1', title: 'A', text: 'texte A', rule: 'art24', keyId: 'general', recurrent: true, completion: 'done', groupId: null, templateId: null, passerelle: false },
    { id: 'r2', title: 'B', text: 'texte B', rule: 'art24', keyId: 'general', recurrent: false, completion: 'dismissed', dismissReason: 'retirée', groupId: null, templateId: null, passerelle: false },
  ];
  d.publications.notified = { notifiedAt: '2026-02-01', createdAt: '2026-02-01', header: {}, items: [] };
  if (started) d.meeting.sessionOpenedAt = '19:30';
  return d;
}

for (const started of [false, true]) {
  test(`applyRegister after notification (${started ? 'started' : 'notified'}) resets to preparation, keeps texts and details`, () => {
    const d = notifiedDossier({ started });
    const parsed = parseRegisterCsv(`${HEAD}\nA;1;10\n`);
    const next = applyRegister(d, parsed.register);
    assert.equal(meetingPhase(next), 'preparation');
    assert.equal(next.publications.notified, null);
    assert.equal(next.meeting.sessionOpenedAt, '');
    assert.deepEqual(next.resolutions.items.map((r) => r.completion), ['draft', 'draft']);
    assert.equal('dismissReason' in next.resolutions.items[1], false);
    assert.deepEqual(next.resolutions.items.map((r) => r.text), ['texte A', 'texte B']);
    assert.equal(next.meeting.place, 'Salle');
    assert.equal(next.building.name, 'Rés');
    assert.equal(next.minutes.president, 'Mme X');
    assert.deepEqual(next.register, parsed.register);
    assert.equal(d.publications.notified !== null, true); // input untouched
    assert.equal(d.resolutions.items[0].completion, 'done');
  });
}

test('applyRegister in preparation leaves resolutions and publications as they are', () => {
  const d = notifiedDossier();
  d.publications.notified = null;
  const next = applyRegister(d, parseRegisterCsv(`${HEAD}\nA;1;10\n`).register);
  assert.deepEqual(next.resolutions.items.map((r) => r.completion), ['done', 'dismissed']);
});

test('replacementEffects mentions the notified agenda reset only after notification', () => {
  const msg = "L'ordre du jour notifié sera effacé et toutes les résolutions repassent en projet.";
  assert.equal(replacementEffects(notifiedDossier()).includes(msg), true);
  assert.equal(replacementEffects(notifiedDossier({ started: true })).includes(msg), true);
  assert.equal(replacementEffects(createEmptyDossier()).includes(msg), false);
});

// Ticket 99: « Pluriel » and « Nom pour courrier » columns.
const G99 = 'Tantièmes Généraux';
test('99: CSV without, with one of, or with both new columns imports', () => {
  const none = parseRegisterCsv(`Nom du copropriétaire;Numéro des lots;${G99}\nA;1;10\n`);
  assert.equal(none.ok, true);
  assert.equal(none.register.holders[0].grammaticalForm, 'singular');
  assert.equal(none.register.holders[0].mailName, '');
  const plural = parseRegisterCsv(`Nom du copropriétaire;Pluriel;Numéro des lots;${G99}\nA;T;1;10\nB;f;2;10\nC;;3;10\n`);
  assert.equal(plural.ok, true, JSON.stringify(plural.errors));
  assert.deepEqual(plural.register.holders.map((h) => h.grammaticalForm), ['plural', 'singular', 'singular']);
  const mail = parseRegisterCsv(`Nom du copropriétaire;Numéro des lots;Nom pour courrier;Adresse;${G99}\nA;1;M. et Mme A;1 rue X$75000 Ville;10\n`);
  assert.equal(mail.ok, true, JSON.stringify(mail.errors));
  assert.equal(mail.register.holders[0].mailName, 'M. et Mme A');
  assert.equal(mail.register.holders[0].address, '1 rue X\n75000 Ville');
  const both = parseRegisterCsv(`Nom du copropriétaire;Pluriel;Numéro des lots;Nom pour courrier;Adresse;Commentaire;${G99}\nA;t;1;SCI A;;note;10\n`);
  assert.equal(both.ok, true, JSON.stringify(both.errors));
  assert.deepEqual(both.register.holders[0], { id: 'h1', name: 'A', grammaticalForm: 'plural', lots: ['1'], mailName: 'SCI A', address: '', email: '', notificationChannel: 'lre', choiceDate: '', comment: 'note', weights: { [G99]: 10 } });
});

test('99: bad Pluriel value names row and column; misplaced columns name the column letter', () => {
  const bad = parseRegisterCsv(`Nom du copropriétaire;Pluriel;Numéro des lots;${G99}\nA;t;1;10\nB;oui;2;10\n`);
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].row, 3);
  assert.equal(bad.errors[0].column, 'Pluriel');
  assert.match(bad.errors[0].message, /« oui »/);
  const wrong = parseRegisterCsv(`Nom du copropriétaire;Numéro des lots;Pluriel;${G99}\nA;1;t;10\n`);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.errors[0].column, 'C');
  const wrong2 = parseRegisterCsv(`Nom du copropriétaire;Numéro des lots;Adresse;Nom pour courrier;${G99}\nA;1;;;10\n`);
  assert.equal(wrong2.ok, false);
  assert.equal(wrong2.errors[0].column, 'D');
  // Lots missing at column C when Pluriel is present.
  const noLots = parseRegisterCsv(`Nom du copropriétaire;Pluriel;${G99}\nA;t;10\n`);
  assert.equal(noLots.errors[0].column, 'C');
});

test('99: export writes both columns and round-trips; old data gets defaults; unknown form rejected', () => {
  const csv = `Nom du copropriétaire;Pluriel;Numéro des lots;Nom pour courrier;${G99}\nA;t;1;M. et Mme A;10\nB;;2;;5\n`;
  const first = parseRegisterCsv(csv);
  const out = exportRegisterCsv(first.register);
  const plain = out.replaceAll('"', '');
  assert.match(plain, /Nom du copropriétaire;Pluriel;Numéro des lots;Nom pour courrier;Adresse;Courriel;Mode de notification;Date du choix;Commentaire/);
  assert.match(plain, /\r?\nA;t;1;M\. et Mme A;/);
  const again = parseRegisterCsv(out);
  assert.equal(again.ok, true, JSON.stringify(again.errors));
  assert.deepEqual(again.register, first.register);
  const old = validateRegister({ keys: [G99], holders: [{ id: 'h1', name: 'A', lots: ['1'], weights: { [G99]: 1 } }] });
  assert.equal(old.register.holders[0].grammaticalForm, 'singular');
  assert.equal(old.register.holders[0].mailName, '');
  const base = { id: 'h1', name: 'A', lots: ['1'], weights: { [G99]: 1 } };
  assert.equal(validateRegister({ keys: [G99], holders: [{ ...base, grammaticalForm: 'legal' }] }).ok, false);
  assert.equal(validateRegister({ keys: [G99], holders: [{ ...base, grammaticalForm: true }] }).ok, false);
  assert.equal(validateRegister({ keys: [G99], holders: [{ ...base, mailName: 3 }] }).ok, false);
  // JSON round trip keeps both fields.
  const j = validateRegister(JSON.parse(JSON.stringify(first.register)));
  assert.deepEqual(j.register, first.register);
});

// Ticket 113: « Courriel », « Mode de notification », « Date du choix ».
test('113: CSV notification columns are optional, parsed and exported', () => {
  const plain = parseRegisterCsv(`Nom du copropriétaire;Numéro des lots;${G99}\nA;1;10\n`);
  assert.deepEqual([plain.register.holders[0].email, plain.register.holders[0].notificationChannel, plain.register.holders[0].choiceDate], ['', 'lre', '']);
  const head = `Nom du copropriétaire;Numéro des lots;Adresse;Courriel;Mode de notification;Date du choix;Commentaire;${G99}`;
  const r = parseRegisterCsv(`${head}\nA;1;;a@example.org;lrar;05/03/2026;n;10\nB;2;;;LRE;;;5\nC;3;;;;;;5\n`);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const [a, b, c] = r.register.holders;
  assert.deepEqual([a.email, a.notificationChannel, a.choiceDate], ['a@example.org', 'lrar', '2026-03-05']);
  assert.deepEqual([b.notificationChannel, b.choiceDate], ['lre', '']);
  assert.equal(c.notificationChannel, 'lre');
  const out = exportRegisterCsv(r.register);
  assert.match(out, /Adresse";?"?Courriel";?"?Mode de notification";?"?Date du choix";?"?Commentaire|Adresse;Courriel;Mode de notification;Date du choix;Commentaire/);
  const again = parseRegisterCsv(out);
  assert.equal(again.ok, true, JSON.stringify(again.errors));
  assert.deepEqual(again.register.holders, r.register.holders.map((h, i) => ({ ...h, id: again.register.holders[i].id })));
  assert.match(out, /05\/03\/2026/);
  assert.match(out, /LRAR/);
});

test('113: CSV notification columns report bad values and misplaced headers', () => {
  const head = `Nom du copropriétaire;Numéro des lots;Mode de notification;Date du choix;${G99}`;
  const bad = parseRegisterCsv(`${head}\nA;1;fax;;10\nB;2;;31/02/2026;5\n`);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.row === 2 && e.column === 'Mode de notification'));
  assert.ok(bad.errors.some((e) => e.row === 3 && e.column === 'Date du choix'));
  const mis = parseRegisterCsv(`Nom du copropriétaire;Numéro des lots;Commentaire;Courriel;${G99}\nA;1;;;10\n`);
  assert.equal(mis.ok, false);
  assert.ok(mis.errors.some((e) => e.code === 'bad-header'));
});

test('113: validateRegister defaults old data and rejects wrong types', () => {
  const base = { id: 'h1', name: 'A', lots: ['1'], weights: { [G99]: 1 } };
  const ok = validateRegister({ keys: [G99], holders: [base] });
  assert.deepEqual([ok.register.holders[0].email, ok.register.holders[0].notificationChannel, ok.register.holders[0].choiceDate], ['', 'lre', '']);
  for (const bad of [{ email: 3 }, { notificationChannel: 'fax' }, { choiceDate: '05/03/2026' }, { choiceDate: 5 }]) {
    const r = validateRegister({ keys: [G99], holders: [{ ...base, ...bad }] });
    assert.equal(r.ok, false);
    assert.match(r.errors[0], /Copropriétaire h1/);
  }
});

test('113: dossier validation accepts old holders and rejects a bad channel', () => {
  const d = createEmptyDossier();
  d.register = { keys: [G99], holders: [{ id: 'h1', name: 'A', lots: ['1'], weights: { [G99]: 1 } }] };
  assert.equal(validateDossier(d).ok, true);
  d.register.holders[0].notificationChannel = 'fax';
  assert.equal(validateDossier(d).ok, false);
});
