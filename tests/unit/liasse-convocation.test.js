// Convocation content (ticket 80). Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier } from '../../src/dossier.js';
import { holderDocuments } from '../../src/liasse.js';
import { RULE_TABLE } from '../../src/rules.js';
import { convocationContent, majorityRecap, weekdayLongDate, ART10_TEXT } from '../../src/liasse-convocation.js';

function dossier() {
  const d = createEmptyDossier();
  d.building = { ...d.building, name: 'Résidence Test', defaultAddress: '1 rue Test\n75000 Ville' };
  d.syndic = { ...d.syndic, name: 'Syndic Exemple', volunteer: true, sentFrom: 'Ville' };
  d.meeting = { ...d.meeting, date: '2026-04-13', openingTime: '18:45', place: 'Salle des fêtes', host: 'Hôte', type: 'ordinaire', annexes: 'Comptes\n- Bilan', consultationText: 'Consultation possible.' };
  d.register = { keys: ['G'], holders: [{ id: 'h1', name: 'Alpha', lots: ['1'], address: '5 rue A', comment: '', weights: { G: 10 } }] };
  return d;
}
const content = (d) => convocationContent(holderDocuments(d, 'h1'));

test('model exposes the building name and address', () => {
  assert.deepEqual(holderDocuments(dossier(), 'h1').building, { name: 'Résidence Test', address: ['1 rue Test', '75000 Ville'] });
});

test('weekdayLongDate', () => {
  assert.equal(weekdayLongDate('2026-04-13'), 'lundi 13 avril 2026');
  assert.equal(weekdayLongDate('2026-02-01'), 'dimanche 1er février 2026');
  assert.equal(weekdayLongDate(''), '');
});

test('majority recap rows are generated from the rule table and pinned', () => {
  const rows = majorityRecap();
  assert.deepEqual(rows.map((r) => r.id), ['art24', 'art25', 'art26', 'unanimite']);
  // Every rule of the table except information has a row; nothing else.
  assert.deepEqual(rows.map((r) => r.id), RULE_TABLE.filter((r) => r.id !== 'information').map((r) => r.id));
  assert.deepEqual(rows.map((r) => r.heading), [
    'Majorité simple (article 24 de la loi)',
    'Majorité absolue (article 25 de la loi)',
    'Double majorité (article 26 de la loi)',
    'Unanimité',
  ]);
  assert.deepEqual(rows.map((r) => r.paragraphs.length), [1, 3, 2, 1]);
  // Second ballots come from the table: art. 25-1 and art. 26-1, never a stricte row.
  assert.match(rows[1].paragraphs[1], /article 25-1/);
  assert.match(rows[2].paragraphs[1], /article 26-1/);
  assert.match(rows[1].paragraphs[2], /article 25 f/);
  assert.match(rows[3].paragraphs[0], /tous les copropriétaires/);
  assert.doesNotMatch(rows.map((r) => r.heading).join(), /stricte/i);
  assert.match(rows[0].paragraphs[0], /abstentions ne sont pas comptées/);
});

test('every variable field is rendered into the content', () => {
  const c = content(dossier());
  assert.deepEqual(c.sender, ['Syndicat des copropriétaires', 'Résidence Test', '1 rue Test', '75000 Ville']);
  assert.deepEqual(c.recipient, ['Alpha', '5 rue A']);
  assert.match(c.invitation[0], /Résidence Test, sis 1 rue Test - 75000 Ville/);
  assert.match(c.invitation[1], /assemblée générale ordinaire/);
  assert.equal(c.when, 'lundi 13 avril 2026 à 18 h 45');
  assert.equal(c.host, 'Chez Hôte');
  assert.equal(c.place, 'Salle des fêtes');
  assert.match(c.paragraphs.join('\n'), /trois jours francs avant la date de l'assemblée générale \(soit au plus tard le 9 avril 2026\)/);
  assert.match(c.paragraphs.join('\n'), /article 22 de la loi du 10 juillet 1965/);
  assert.deepEqual(c.annexes.items, [{ text: 'Comptes', children: ['Bilan'] }]);
  assert.equal(c.consultation.text, 'Consultation possible.');
  assert.equal(c.signature, 'Syndic Exemple, syndic bénévole');
  assert.equal(content({ ...dossier(), meeting: { ...dossier().meeting, type: 'extraordinaire' } }).invitation[1].includes('extraordinaire'), true);
});

test('letter date: placeholder before notification, long date after; city omitted when empty', () => {
  const d = dossier();
  assert.equal(content(d).dateLine, 'Ville, le ………');
  d.syndic.sentFrom = '';
  assert.equal(content(d).dateLine, 'Le ………');
  const docs = holderDocuments(d, 'h1');
  assert.equal(convocationContent({ ...docs, letterDate: '2026-03-13' }).dateLine, 'Le 13 mars 2026');
  assert.equal(convocationContent({ ...docs, letterDate: '2026-03-13', syndic: { ...docs.syndic, sentFrom: 'Paris' } }).dateLine, 'Paris, le 13 mars 2026');
});

test('empty annexes, consultation text, host and place are omitted cleanly', () => {
  const d = dossier();
  d.meeting.annexes = ''; d.meeting.consultationText = ''; d.meeting.host = ''; d.meeting.place = ''; d.meeting.date = '';
  const c = content(d);
  assert.equal(c.annexes, null);
  assert.equal(c.consultation, null);
  assert.equal(c.host, null);
  assert.equal(c.place, null);
  assert.equal(c.when, '……… à 18 h 45');
  assert.doesNotMatch(c.paragraphs.join('\n'), /soit au plus tard/);
});

test('article 10 is the verified current text: paragraphs 1 and 3 verbatim, 2 and 4 omitted, no placeholder', () => {
  const c = content(dossier());
  assert.equal(c.art10.paragraphs, ART10_TEXT);
  assert.equal(ART10_TEXT.length, 4);
  assert.match(ART10_TEXT[0], /^A tout moment, un ou plusieurs copropriétaires, ou le conseil syndical, peuvent notifier au syndic/);
  assert.match(ART10_TEXT[0], /elles le sont à l'assemblée suivante\.$/);
  assert.equal(ART10_TEXT[1], '[…]');
  assert.match(ART10_TEXT[2], /des 7° et 8° du I de l'article 11\. Lorsque le projet de résolution porte sur l'application du b de l'article 25 de la loi du 10 juillet 1965, il est accompagné/);
  assert.doesNotMatch(ART10_TEXT[2], /troisième alinéa de l'article 24/);
  assert.equal(ART10_TEXT[3], '[…]');
  assert.doesNotMatch(JSON.stringify(c.art10), /à insérer|placeholder|17-1 AA/);
});
