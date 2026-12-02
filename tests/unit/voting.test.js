import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBallot, RULES, RULE_BASELINE } from '../../src/voting.js';

// Helper: entries from [weight, choice] pairs. choice 'x' = non-participating.
function entries(spec) {
  return spec.map(([w, c], i) => ({
    holderId: `h${i + 1}`,
    weight: w,
    participating: c !== 'x',
    choice: c === 'x' ? null : c,
  }));
}
const P = 'pour', C = 'contre', A = 'abstention';
function run(rule, spec, extra = {}) {
  return calculateBallot({ rule, key: { name: 'Général', general: false }, entries: entries(spec), ...extra });
}
// n holders of weight w with the same choice
const rep = (n, w, c) => Array.from({ length: n }, () => [w, c]);

test('art24: 31 pour, 30 contre, 39 abstentions adopts on 61 expressed votes', () => {
  const r = run(RULES.ART24, [...rep(31, 1, P), ...rep(30, 1, C), ...rep(39, 1, A)]);
  assert.equal(r.valid, true);
  assert.equal(r.adopted, true);
  assert.equal(r.P, 31); assert.equal(r.C, 30);
  assert.equal(r.expressed, 61);
  assert.equal(r.passerelle.eligible, false);
});
test('art24: 30 against 30 fails; all abstaining gives no expressed votes', () => {
  assert.equal(run(RULES.ART24, [...rep(30, 1, P), ...rep(30, 1, C)]).adopted, false);
  const r = run(RULES.ART24, rep(5, 10, A));
  assert.equal(r.adopted, false);
  assert.equal(r.outcome, 'no-expressed-votes');
});
test('art25 T=300: 151 adopts, 150 fails with passerelle, 100 qualifies, 99 does not', () => {
  const t = (p) => run(RULES.ART25, [[p, P], [300 - p, C]]);
  assert.equal(t(151).adopted, true);
  assert.equal(t(150).adopted, false);
  assert.equal(t(150).passerelle.eligible, true);
  assert.equal(t(150).passerelle.nextRule, RULES.ART24);
  assert.equal(t(100).passerelle.eligible, true);
  assert.equal(t(99).passerelle.eligible, false);
  assert.equal(t(151).passerelle.eligible, false);
});
test('art25 T=1000: 333 misses passerelle, 334 qualifies; thresholds are exact', () => {
  const t = (p) => run(RULES.ART25, [[p, P], [1000 - p, C]]);
  assert.equal(t(333).passerelle.eligible, false);
  assert.equal(t(334).passerelle.eligible, true);
  assert.equal(t(333).newAssemblyPossible, true);
  assert.equal(t(334).newAssemblyPossible, false);
  assert.equal(t(500).adopted, false);
  assert.equal(t(501).adopted, true);
});
test('art25 passerelle can be disabled by regime', () => {
  const r = run(RULES.ART25, [[150, P], [150, C]], { passerelleAllowed: false });
  assert.equal(r.passerelle.eligible, false);
});
test('art25 second ballot at art24: 90 pour, 80 contre, 20 abstentions adopts', () => {
  const r = run(RULES.ART24, [[90, P], [80, C], [20, A]]);
  assert.equal(r.adopted, true);
});
test('art26 N=6 T=300', () => {
  const six = (fav, favW) => {
    // fav favorable holders sharing favW voices, rest against
    const base = Math.floor(favW / fav), extra = favW - base * fav;
    const f = Array.from({ length: fav }, (_, i) => [base + (i === 0 ? extra : 0), P]);
    const restW = 300 - favW, n = 6 - fav;
    const rb = Math.floor(restW / n), re = restW - rb * n;
    return [...f, ...Array.from({ length: n }, (_, i) => [rb + (i === 0 ? re : 0), C])];
  };
  assert.equal(run(RULES.ART26, six(4, 200)).adopted, true);
  assert.equal(run(RULES.ART26, six(4, 199)).adopted, false);
  assert.equal(run(RULES.ART26, six(3, 230)).adopted, false);
});
test('art26 T=1000: 666 fails weight test, 667 passes', () => {
  const t = (w) => run(RULES.ART26, [[w, P], [1, P], [1, P], [1000 - w - 2, C]]);
  // 3 of 4 favorable: 2*3 > 4
  assert.equal(t(666 - 2).adopted, false); // P = 666
  assert.equal(t(667 - 2).adopted, true);  // P = 667
});
test('art26-1 N=6 V=4 T=300: passerelle eligibility', () => {
  const spec = (favs, absentCount) => {
    const out = favs.map((w) => [w, P]);
    let remaining = 6 - favs.length;
    const nonPart = absentCount;
    const part = remaining - nonPart;
    const sumFav = favs.reduce((a, b) => a + b, 0);
    const restW = 300 - sumFav;
    const w = Math.floor(restW / remaining), extra = restW - w * remaining;
    for (let i = 0; i < remaining; i++) out.push([w + (i === 0 ? extra : 0), i < part ? C : 'x']);
    return out;
  };
  const q = (favs, abs) => run(RULES.ART26, spec(favs, abs));
  assert.equal(q([50, 50], 2).V, 4);
  assert.equal(q([50, 50], 2).passerelle.eligible, true);
  assert.equal(q([50, 49], 2).passerelle.eligible, false);
  assert.equal(q([100], 2).passerelle.eligible, false); // one holder: 2*1 < 4
  assert.equal(q([50, 50], 2).passerelle.nextRule, RULES.ART26_1);
  // V = 5: two favorable not enough, three are
  assert.equal(q([40, 30], 1).passerelle.eligible, false);
  assert.equal(q([40, 30, 30], 1).passerelle.eligible, true);
});
test('art26-1 second round: 151 adopts, 150 ends the process', () => {
  const t = (p) => run(RULES.ART26_1, [[p, P], [300 - p, C]]);
  assert.equal(t(151).adopted, true);
  const r = t(150);
  assert.equal(r.adopted, false);
  assert.equal(r.passerelle.eligible, false);
});
test('correspondence abstention vs defaillance changes V and the passerelle', () => {
  // four in-session holders, two favorable for 100 of T=300; fifth holder weight 100.
  const base = [[50, P], [50, P], [50, C], [50, C]];
  const withAbstention = run(RULES.ART26, [...base, [100, A]]);
  assert.equal(withAbstention.V, 5);
  assert.equal(withAbstention.N, 5);
  assert.equal(withAbstention.passerelle.eligible, false);
  const defaillant = run(RULES.ART26, [...base, [100, 'x']]);
  assert.equal(defaillant.V, 4);
  assert.equal(defaillant.N, 5);
  assert.equal(defaillant.T, 300);
  assert.equal(defaillant.passerelle.eligible, true);
});
test('art22 reduces a holder above half to the sum of the others, keeping raw weight', () => {
  const r = calculateBallot({
    rule: RULES.ART25, key: { name: 'Général', general: true },
    entries: entries([[600, P], [250, C], [150, C]]),
  });
  const h1 = r.holders.find((h) => h.holderId === 'h1');
  assert.equal(h1.rawWeight, 600);
  assert.equal(h1.effectiveWeight, 400);
  assert.equal(r.T, 800);
  assert.equal(r.P, 400);
  assert.equal(r.adopted, false); // 800 > 800 false
  assert.equal(r.art22.applied, true);
  assert.equal(r.art22.holderId, 'h1');
});
test('art22: exactly half stays; not applied to non-general keys', () => {
  const r = calculateBallot({
    rule: RULES.ART25, key: { name: 'Général', general: true },
    entries: entries([[500, P], [250, C], [250, C]]),
  });
  assert.equal(r.art22.applied, false);
  assert.equal(r.T, 1000);
  const s = run(RULES.ART25, [[600, P], [250, C], [150, C]]);
  assert.equal(s.T, 1000);
  assert.equal(s.art22.applied, false);
});
test('restricted college: excluded holders leave both bases', () => {
  const ents = [
    { holderId: 'a', weight: 50, participating: true, choice: P },
    { holderId: 'b', weight: 30, participating: true, choice: C },
    { holderId: 'c', weight: 20, participating: true, choice: P },
    { holderId: 'x', weight: 400, participating: true, choice: C, inCollege: false },
    { holderId: 'y', weight: 500, participating: true, choice: C, inCollege: false },
  ];
  const r = calculateBallot({ rule: RULES.ART26, key: { name: 'Escalier', general: false }, entries: ents });
  assert.equal(r.T, 100); assert.equal(r.N, 3);
  assert.equal(r.P, 70); assert.equal(r.p, 2); assert.equal(r.V, 3);
  assert.equal(r.adopted, true); // 4>3 and 210>=200
  assert.equal(r.holders.find((h) => h.holderId === 'x').counted, false);
});
test('zero-weight holders are excluded from N and V', () => {
  const r = run(RULES.ART26, [[0, P], [100, P], [100, C]]);
  assert.equal(r.N, 2); assert.equal(r.V, 2); assert.equal(r.p, 1);
});
test('unanimity: all pour adopts; a 10-voice absence defeats it', () => {
  assert.equal(run(RULES.UNANIMITY, [[100, P], [100, P], [100, P]]).adopted, true);
  const r = run(RULES.UNANIMITY, [[100, P], [100, P], [90, P], [10, 'x']]);
  assert.equal(r.adopted, false);
  assert.equal(r.passerelle.eligible, false);
  assert.equal(run(RULES.UNANIMITY, [[100, P], [100, A]]).adopted, false);
});
test('information has no ballot', () => {
  const r = calculateBallot({ rule: RULES.INFORMATION });
  assert.equal(r.valid, true);
  assert.equal(r.ballot, false);
  assert.equal(r.adopted, undefined);
  assert.ok(r.ruleVersion);
});
test('competing contracts: A 110 alone does not launch passerelle context; B 170 meets art25', () => {
  const a = run(RULES.ART25, [[110, P], [190, C]]);
  const b = run(RULES.ART25, [[170, P], [130, C]]);
  assert.equal(b.adopted, true);
  assert.equal(a.adopted, false);
  assert.equal(a.passerelle.eligible, true); // eligibility is per candidate; workflow defers it
});
test('unentered choice is distinguishable from a recorded abstention', () => {
  const ents = entries([[100, P], [100, A], [100, C]]);
  ents[2].choice = null;
  const r = calculateBallot({ rule: RULES.ART24, key: { name: 'G', general: false }, entries: ents });
  assert.equal(r.status, 'incomplete');
  assert.deepEqual(r.unentered, ['h3']);
  assert.equal(r.holders[1].choice, 'abstention');
  assert.equal(r.holders[2].choice, null);
  const ok = run(RULES.ART24, [[100, P], [100, A]]);
  assert.equal(ok.status, 'complete');
  assert.deepEqual(ok.unentered, []);
});
test('result carries rule version, raw/effective weights and exact thresholds', () => {
  const r = run(RULES.ART25, [[151, P], [149, C]]);
  assert.equal(r.ruleVersion.baseline, RULE_BASELINE);
  assert.equal(r.ruleVersion.provisions['art25'], '2025-06-18');
  assert.equal(r.ruleVersion.provisions['art25-1'], '2024-04-11');
  assert.equal(r.ruleVersion.provisions['art22'], '2020-06-01');
  assert.deepEqual(r.thresholds.adoption, { test: '2P > T', lhs: 302, op: '>', rhs: 300, met: true, required: 151 });
  assert.equal(r.holders[0].rawWeight, 151);
  assert.equal(r.holders[0].effectiveWeight, 151);
  assert.equal(run(RULES.ART26, [[1, P], [1, C]]).ruleVersion.provisions['art26'], '2024-11-21');
  assert.equal(run(RULES.ART26_1, [[1, P], [1, C]]).ruleVersion.provisions['art26-1'], '2020-06-01');
});
test('invalid input is reported, not thrown', () => {
  const codes = (input) => calculateBallot(input).errors?.map((e) => e.code);
  const key = { name: 'G', general: false };
  assert.deepEqual(codes({ rule: 'bogus', key, entries: [] }), ['unknown-rule']);
  assert.ok(codes({ rule: RULES.ART24, key, entries: [] }).includes('empty-college'));
  assert.ok(codes({ rule: RULES.ART24, key, entries: entries([[0, P], [0, C]]) }).includes('empty-college'));
  assert.ok(codes({ rule: RULES.ART24, key, entries: entries([[-1, P]]) }).includes('invalid-weight'));
  assert.ok(codes({ rule: RULES.ART24, key, entries: entries([[1.5, P]]) }).includes('invalid-weight'));
  assert.ok(codes({ rule: RULES.ART24, key, entries: [{ holderId: 'a', weight: 1, participating: true, choice: 'maybe' }] }).includes('invalid-choice'));
  const dup = entries([[1, P], [1, P]]); dup[1].holderId = 'h1';
  assert.ok(codes({ rule: RULES.ART24, key, entries: dup }).includes('duplicate-holder'));
  const nonPartChoice = entries([[1, P]]); nonPartChoice[0].participating = false;
  assert.ok(codes({ rule: RULES.ART24, key, entries: nonPartChoice }).includes('choice-without-participation'));
  assert.ok(codes({ rule: RULES.ART24, key, entries: [{ weight: 1, participating: true, choice: P }] }).includes('missing-holder-id'));
  assert.ok(codes({ rule: RULES.ART24, entries: entries([[1, P]]) }).includes('missing-key'));
});
test('no general quorum: a single participant can adopt art24 and art25', () => {
  assert.equal(run(RULES.ART24, [[10, P], [290, 'x']]).adopted, true);
  assert.equal(run(RULES.ART25, [[10, P], [290, 'x']]).adopted, false);
});
test('holder identity: equal display names are separate holders by id', () => {
  const ents = [
    { holderId: 'a', name: 'Dupont', weight: 100, participating: true, choice: P },
    { holderId: 'b', name: 'Dupont', weight: 100, participating: true, choice: C },
  ];
  const r = calculateBallot({ rule: RULES.ART24, key: { name: 'G', general: false }, entries: ents });
  assert.equal(r.N, 2);
  assert.deepEqual(r.holders.map((h) => h.holderId), ['a', 'b']);
});
test('inputs are not mutated', () => {
  const ents = entries([[600, P], [250, C], [150, C]]);
  const copy = JSON.parse(JSON.stringify(ents));
  calculateBallot({ rule: RULES.ART25, key: { name: 'G', general: true }, entries: ents });
  assert.deepEqual(ents, copy);
});

test('thresholds carry the smallest integer figures that meet each condition (no float division)', () => {
  const t = (rule, spec) => run(rule, spec).thresholds;
  // art24: more than half of the 70 expressed votes
  assert.equal(t(RULES.ART24, [...rep(40, 1, P), ...rep(30, 1, C), ...rep(5, 1, A)]).adoption.required, 36);
  // art25: more than half of T
  assert.equal(t(RULES.ART25, [[100, P], [101, C]]).adoption.required, 101);
  assert.equal(t(RULES.ART25, [[100, P], [100, C]]).adoption.required, 101);
  // art26: two thirds of T, rounded up, and more than half of N
  for (const [T, need] of [[299, 200], [300, 200], [301, 201]]) {
    const th = t(RULES.ART26, [[T - 1, P], [1, C]]);
    assert.equal(th.adoptionWeight.required, need, `T = ${T}`);
  }
  assert.equal(t(RULES.ART26, rep(4, 10, P)).adoptionHeadcount.required, 3);
  assert.equal(t(RULES.ART26, rep(5, 10, P)).adoptionHeadcount.required, 3);
  assert.equal(t(RULES.ART26_1, [[301, P], [1, C]]).adoption.required, 152);
  assert.equal(t(RULES.UNANIMITY, [[200, P], [100, C]]).adoption.required, 300);
});
