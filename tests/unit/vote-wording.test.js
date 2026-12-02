import { test } from 'node:test';
import assert from 'node:assert/strict';
import { voteLines, cardVoteLines } from '../../src/vote-wording.js';

const part = (...hs) => ({ count: hs.length, weight: hs.reduce((s, h) => s + h[1], 0), holders: hs.map(([name, weight]) => ({ name, weight })) });
const summary = (o = {}) => {
  const s = { collegeCount: 27, collegeWeight: 10024, pour: part(), contre: part(), abstention: part(), notParticipating: part(), ...o };
  return { ...s, holders: { pour: s.pour.holders ?? [], contre: s.contre.holders ?? [], abstention: s.abstention.holders ?? [] } };
};
const texts = (lines) => lines.map((l) => l.text);
const T = ' ';

test('everyone for: only the POUR line, thousands grouped with a narrow no-break space, no spaces around the slash', () => {
  const s = summary({ pour: { count: 18, weight: 6694, holders: [] } });
  assert.deepEqual(texts(cardVoteLines(s)), [`Votent POUR : 18 copropriétaires sur 27, représentant 6${T}694/10${T}024 tantièmes.`]);
});

test('abstention: singular for 1, plural for 2 and more; line sits between POUR and CONTRE', () => {
  const one = cardVoteLines(summary({ pour: part(['A', 100]), abstention: part(['B', 50]), contre: part(['C', 20]) }));
  assert.deepEqual(one.map((l) => l.key), ['pour', 'abstention', 'contre']);
  assert.equal(one[0].text, 'Vote POUR : 1 copropriétaire sur 27, représentant 100/10 024 tantièmes.');
  assert.equal(one[1].text, 'S\'abstient : 1 copropriétaire sur 27, représentant 50/10 024 tantièmes.');
  const two = cardVoteLines(summary({ pour: part(['A', 100], ['A2', 1]), abstention: part(['B', 50], ['D', 10]) }));
  assert.equal(two[0].text.startsWith('Votent POUR : 2 copropriétaires'), true);
  assert.equal(two[1].text, 'S\'abstiennent : 2 copropriétaires sur 27, représentant 60/10 024 tantièmes.');
});

test('card: contre lines carry names (1 and 2+); abstention and pour carry none', () => {
  const one = texts(cardVoteLines(summary({ pour: part(['A', 700]), abstention: part(['B', 5]), contre: part(['Dupont', 584]) })));
  assert.equal(one[1].includes('('), false);
  assert.equal(one[2], 'Vote CONTRE : 1 copropriétaire sur 27, représentant 584/10 024 tantièmes : Dupont (584).');
  const two = texts(cardVoteLines(summary({ pour: part(['A', 700]), contre: part(['Dupont', 584], ['Martin', 1300]) })));
  assert.equal(two[1], 'Votent CONTRE : 2 copropriétaires sur 27, représentant 1 884/10 024 tantièmes : Dupont (584), Martin (1 300).');
  assert.equal(two[0].includes('('), false);
});

test('the caller decides which lines carry names (PV decision A)', () => {
  const s = summary({ pour: part(['A', 100]), abstention: part(['B', 50]), contre: part(['C', 20]) });
  const l = voteLines(s, { named: ['pour', 'abstention'] });
  assert.equal(l[0].text.endsWith(': A (100).'), true);
  assert.equal(l[1].text.endsWith(': B (50).'), true);
  assert.equal(l[2].text.includes('('), false);
  assert.equal(voteLines(s).some((x) => x.text.includes('(')), false);
});

test('non-participation line appears last, singular and plural, only when non-zero', () => {
  const l1 = cardVoteLines(summary({ pour: part(['A', 100]), notParticipating: part(['Z', 10]) }));
  assert.equal(l1[1].text, 'Ne participe pas au vote : 1 copropriétaire sur 27, représentant 10/10 024 tantièmes.');
  const l2 = cardVoteLines(summary({ pour: part(['A', 100]), contre: part(['C', 1]), notParticipating: part(['Z', 10], ['Y', 5]) }));
  assert.deepEqual(l2.map((l) => l.key), ['pour', 'contre', 'notParticipating']);
  assert.equal(l2[2].text.startsWith('Ne participent pas au vote : 2 copropriétaires'), true);
  assert.equal(cardVoteLines(summary({ pour: part(['A', 1]) })).some((l) => l.key === 'notParticipating'), false);
});

test('zero POUR is still shown, in the singular', () => {
  const l = texts(cardVoteLines(summary({ contre: part(['C', 20], ['D', 30]) })));
  assert.equal(l[0], 'Vote POUR : 0 copropriétaire sur 27, représentant 0/10 024 tantièmes.');
  assert.equal(l.length, 2);
});

import { pvVoteLines } from '../../src/vote-wording.js';
const withKind = (kind, o) => ({ ...summary(o), namedOpposition: { kind } });

test('PV adopted: names after abstention and CONTRE, none after POUR', () => {
  const t = texts(pvVoteLines(withKind('contre', { pour: part(['A', 700]), abstention: part(['B', 5], ['D', 6]), contre: part(['Dupont', 584]) })));
  assert.equal(t[0].includes('('), false);
  assert.equal(t[1], `S'abstiennent : 2 copropriétaires sur 27, représentant 11/10${T}024 tantièmes : B (5), D (6).`);
  assert.equal(t[2], `Vote CONTRE : 1 copropriétaire sur 27, représentant 584/10${T}024 tantièmes : Dupont (584).`);
});

test('PV rejected: names after POUR and abstention, none after CONTRE', () => {
  const t = texts(pvVoteLines(withKind('favorable', { pour: part(['A', 100], ['A2', 20]), abstention: part(['B', 5]), contre: part(['Dupont', 584], ['Martin', 700]) })));
  assert.equal(t[0], `Votent POUR : 2 copropriétaires sur 27, représentant 120/10${T}024 tantièmes : A (100), A2 (20).`);
  assert.equal(t[1], `S'abstient : 1 copropriétaire sur 27, représentant 5/10${T}024 tantièmes : B (5).`);
  assert.equal(t[2].includes('('), false);
});

test('PV unanimous: single POUR line without names; no expressed vote: abstainers only', () => {
  assert.deepEqual(texts(pvVoteLines(withKind('contre', { pour: part(['A', 100], ['B', 50]) }))), [`Votent POUR : 2 copropriétaires sur 27, représentant 150/10${T}024 tantièmes.`]);
  const t = texts(pvVoteLines(withKind('favorable', { abstention: part(['B', 5]) })));
  assert.deepEqual(t, [`Vote POUR : 0 copropriétaire sur 27, représentant 0/10${T}024 tantièmes.`, `S'abstient : 1 copropriétaire sur 27, représentant 5/10${T}024 tantièmes : B (5).`]);
});
