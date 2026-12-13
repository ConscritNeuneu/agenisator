import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ART42_AL2, notificationTitle, voteLabel, statusLabel, introParagraph, formalBlock,
} from '../../src/notification-wording.js';
import { CLOSING } from '../../src/liasse-convocation.js';

test('art. 42 al. 2 is pinned verbatim (loi 65-557, in force since 1 June 2020)', () => {
  assert.equal(ART42_AL2,
    'Les actions en contestation des décisions des assemblées générales doivent, à peine de déchéance, être introduites par les copropriétaires opposants ou défaillants dans un délai de deux mois à compter de la notification du procès-verbal d\'assemblée, sans ses annexes. Cette notification est réalisée par le syndic dans le délai d\'un mois à compter de la tenue de l\'assemblée générale.');
});

test('the title depends on the formal block', () => {
  assert.equal(notificationTitle(true, '13 avril 2026'), 'Notification du procès-verbal de l\'assemblée générale du 13 avril 2026');
  assert.equal(notificationTitle(false, '13 avril 2026'), 'Résultat des votes de l\'assemblée générale du 13 avril 2026');
});

test('vote and status labels, singular and plural', () => {
  assert.equal(voteLabel('pour'), 'Pour');
  assert.equal(voteLabel('contre'), 'Contre');
  assert.equal(voteLabel('abstention'), 'Abstention');
  assert.equal(voteLabel('absent'), 'Absent(e), non représenté(e)');
  assert.equal(voteLabel('absent', 'plural'), 'Absents, non représentés');
  assert.equal(voteLabel('not-participating'), 'N\'a pas pris part au vote');
  assert.equal(voteLabel('not-participating', 'plural'), 'N\'ont pas pris part au vote');
  assert.equal(voteLabel('correspondence-defaillant'), 'Vote par correspondance non pris en compte (résolution amendée)');
  assert.equal(voteLabel('not-concerned'), 'Non concerné(e)');
  assert.equal(voteLabel('not-registered'), 'Pas encore copropriétaire lors de ce vote');
  assert.equal(statusLabel('opposant'), 'Opposant(e)');
  assert.equal(statusLabel('defaillant'), 'Défaillant(e)');
  assert.equal(statusLabel('opposant', 'plural'), 'Opposants');
  assert.equal(statusLabel('defaillant', 'plural'), 'Défaillants');
  assert.equal(statusLabel(null), '');
});

test('formal block: states art. 42, the enclosed PV, and adapts to the holder form', () => {
  const one = formalBlock('singular');
  const many = formalBlock('plural');
  assert.ok(one.paragraphs.includes(ART42_AL2));
  assert.match(one.intro, /d'opposant\(e\) ou de défaillant\(e\)/);
  assert.match(many.intro, /d'opposants ou de défaillants/);
  assert.match(one.enclosure, /procès-verbal.*sans ses annexes.*copie certifiée conforme.*responsabilité du syndic/);
});

test('intro and closing are fixed', () => {
  assert.match(introParagraph({ kind: 'ordinaire', buildingName: 'Résidence Test', address: '1 rue A', date: '13 avril 2026' }), /assemblée générale ordinaire.*Résidence Test.*1 rue A.*13 avril 2026/);
  assert.equal(CLOSING, 'Nous vous prions de croire, Mesdames, Messieurs, en l\'assurance de nos sentiments dévoués.');
});

test('intro paragraph uses the holder grammatical form', () => {
  const args = { kind: 'ordinaire', buildingName: 'Les Tilleuls', address: '1 rue X', date: '5 décembre 2026' };
  assert.match(introParagraph(args), /qualité d'opposant\(e\) ou de défaillant\(e\)/);
  assert.match(introParagraph({ ...args, form: 'plural' }), /qualité d'opposants ou de défaillants\./);
});

test('neutral label for a correspondence vote assimilated to défaillant', () => {
  assert.equal(voteLabel('correspondence-assimilated'), 'Vote par correspondance assimilé à défaillant');
  assert.equal(voteLabel('correspondence-assimilated', 'plural'), 'Votes par correspondance assimilés à défaillants');
});
