// Pure voting calculations for copropriété general meetings.
// No dependency on UI, storage or print code. All comparisons use integers.

import { VOTING_RULES } from './rules.js';
import { CHOICES } from './util.js';

export const RULES = VOTING_RULES;

export const RULE_BASELINE = '2026-12-01';

// Date from which each provision's applied text is in force (see docs/research/voting-rules.md).
const PROVISION_DATES = Object.freeze({
  'art17-1A': '2020-06-01',
  art22: '2020-06-01',
  art24: '2025-06-18',
  art25: '2025-06-18',
  'art25-1': '2024-04-11',
  art26: '2024-11-21',
  'art26-1': '2020-06-01',
});

const PROVISIONS_BY_RULE = {
  [RULES.ART24]: ['art22', 'art24'],
  [RULES.ART25]: ['art22', 'art25', 'art25-1'],
  [RULES.ART26]: ['art22', 'art26', 'art26-1'],
  [RULES.ART26_1]: ['art22', 'art26-1'],
  [RULES.UNANIMITY]: ['art22'],
  [RULES.INFORMATION]: [],
};


function ruleVersion(rule) {
  const provisions = {};
  for (const p of PROVISIONS_BY_RULE[rule]) provisions[p] = PROVISION_DATES[p];
  return { baseline: RULE_BASELINE, provisions };
}

// `required` is the smallest integer that meets the condition, so reports never recompute it.
function check(test, lhs, op, rhs, required) {
  const met = op === '>' ? lhs > rhs : lhs >= rhs;
  return { test, lhs, op, rhs, met, ...(required === undefined ? {} : { required }) };
}

// Integer figures only: "more than half of n" and "at least two thirds of n".
const moreThanHalf = (n) => Math.floor(n / 2) + 1;
const twoThirdsUp = (n) => Math.floor((2 * n + 2) / 3);

function isWeight(n) {
  return Number.isSafeInteger(n) && n >= 0;
}

function validate(input) {
  const errors = [];
  const entries = input.entries;
  if (!Array.isArray(entries)) return [{ code: 'invalid-entries' }];
  if (!input.key || typeof input.key.name !== 'string') errors.push({ code: 'missing-key' });
  const seen = new Set();
  for (const e of entries) {
    if (e.holderId === undefined || e.holderId === null || e.holderId === '') {
      errors.push({ code: 'missing-holder-id' });
    } else if (seen.has(e.holderId)) {
      errors.push({ code: 'duplicate-holder', holderId: e.holderId });
    } else seen.add(e.holderId);
    if (!isWeight(e.weight)) errors.push({ code: 'invalid-weight', holderId: e.holderId });
    if (e.choice !== null && e.choice !== undefined && !CHOICES.includes(e.choice)) {
      errors.push({ code: 'invalid-choice', holderId: e.holderId });
    } else if (!e.participating && e.choice !== null && e.choice !== undefined) {
      errors.push({ code: 'choice-without-participation', holderId: e.holderId });
    }
  }
  if (errors.length) return errors;
  if (!entries.some((e) => e.inCollege !== false && e.weight > 0)) errors.push({ code: 'empty-college' });
  return errors;
}

// Art. 22: when one holder's raw weight exceeds half of the total, it is reduced
// to the sum of all the others. Returns {effective: Map, info}.
function applyArt22(inCollege) {
  const total = inCollege.reduce((s, e) => s + e.weight, 0);
  const big = inCollege.find((e) => 2 * e.weight > total);
  if (!big) return { holderId: null, applied: false };
  return { holderId: big.holderId, applied: true, effectiveWeight: total - big.weight };
}

/**
 * calculateBallot(input) -> result
 *
 * input: {
 *   rule: one of RULES,
 *   key: { name, general },          // general: true applies the art. 22 reduction
 *   entries: [{
 *     holderId, weight (raw non-negative integer),
 *     inCollege (default true; false = confirmed out of the college),
 *     participating (present, represented or valid correspondence in this round),
 *     choice: 'pour' | 'contre' | 'abstention' | null   // null = not yet entered
 *   }],
 *   passerelleAllowed (default true)  // regime allows art. 25-1 / 26-1
 * }
 * Never throws on bad data: returns { valid: false, errors: [{code, holderId?}] }.
 */
export function calculateBallot(input) {
  const rule = input && input.rule;
  if (!Object.values(RULES).includes(rule)) {
    return { valid: false, errors: [{ code: 'unknown-rule' }] };
  }
  if (rule === RULES.INFORMATION) {
    return { valid: true, rule, ballot: false, ruleVersion: ruleVersion(rule) };
  }
  const errors = validate(input);
  if (errors.length) return { valid: false, rule, errors };

  const passerelleAllowed = input.passerelleAllowed !== false;
  const college = input.entries.filter((e) => e.inCollege !== false && e.weight > 0);
  const art22 = input.key.general ? applyArt22(college) : { holderId: null, applied: false };

  let P = 0, C = 0, Abst = 0, T = 0, p = 0, V = 0;
  const unentered = [];
  const holders = input.entries.map((e) => {
    const counted = e.inCollege !== false && e.weight > 0;
    const effectiveWeight = !counted ? 0
      : art22.applied && e.holderId === art22.holderId ? art22.effectiveWeight : e.weight;
    const choice = e.choice === undefined ? null : e.choice;
    if (counted) {
      T += effectiveWeight;
      if (e.participating) {
        V += 1;
        if (choice === 'pour') { P += effectiveWeight; p += 1; }
        else if (choice === 'contre') C += effectiveWeight;
        else if (choice === 'abstention') Abst += effectiveWeight;
        else unentered.push(e.holderId);
      }
    }
    return {
      holderId: e.holderId, rawWeight: e.weight, effectiveWeight, counted,
      participating: !!e.participating, choice,
    };
  });
  const N = college.length;
  if (T === 0) return { valid: false, rule, errors: [{ code: 'empty-college' }] };

  const result = {
    valid: true, rule, ballot: true, key: { ...input.key },
    ruleVersion: ruleVersion(rule),
    status: unentered.length ? 'incomplete' : 'complete',
    unentered,
    holders, art22,
    T, N, P, C, abstentionWeight: Abst, p, V, expressed: P + C,
    thresholds: {},
    adopted: false,
    outcome: 'rejected',
    passerelle: { eligible: false, nextRule: null },
    newAssemblyPossible: false,
  };

  const th = result.thresholds;
  switch (rule) {
    case RULES.ART24:
      th.adoption = check('P > C', P, '>', C, moreThanHalf(P + C));
      result.adopted = P + C > 0 && th.adoption.met;
      if (P + C === 0) result.outcome = 'no-expressed-votes';
      break;
    case RULES.ART25:
      th.adoption = check('2P > T', 2 * P, '>', T, moreThanHalf(T));
      result.adopted = th.adoption.met;
      th.passerelle = check('3P >= T', 3 * P, '>=', T);
      if (!result.adopted && passerelleAllowed && th.passerelle.met) {
        result.passerelle = { eligible: true, nextRule: RULES.ART24 };
      }
      result.newAssemblyPossible = !result.adopted && !th.passerelle.met;
      break;
    case RULES.ART26: {
      th.adoptionHeadcount = check('2p > N', 2 * p, '>', N, moreThanHalf(N));
      th.adoptionWeight = check('3P >= 2T', 3 * P, '>=', 2 * T, twoThirdsUp(T));
      th.adoption = { test: '2p > N et 3P >= 2T', met: th.adoptionHeadcount.met && th.adoptionWeight.met };
      result.adopted = th.adoption.met;
      th.passerelleHeadcount = check('2p >= V', 2 * p, '>=', V);
      th.passerelleWeight = check('3P >= T', 3 * P, '>=', T);
      if (!result.adopted && passerelleAllowed && th.passerelleHeadcount.met && th.passerelleWeight.met) {
        result.passerelle = { eligible: true, nextRule: RULES.ART26_1 };
      }
      break;
    }
    case RULES.ART26_1:
      th.adoption = check('2P > T', 2 * P, '>', T, moreThanHalf(T));
      result.adopted = th.adoption.met;
      break;
    case RULES.UNANIMITY:
      th.adoption = { test: 'P = T et p = N', lhs: P, rhs: T, met: P === T && p === N, required: T };
      result.adopted = th.adoption.met;
      break;
  }
  if (result.adopted) result.outcome = 'adopted';
  return result;
}

// Snapshots recorded before thresholds carried their `required` figures: fills them from the frozen totals
// with the same integer helpers. A calculation that already has them is returned as is.
export function withRequiredFigures(calculation) {
  const th = calculation.thresholds;
  if (!th || Object.values(th).some((t) => t.required !== undefined)) return calculation;
  const { P, C, T, N } = calculation;
  const required = {
    [RULES.ART24]: { adoption: moreThanHalf(P + C) },
    [RULES.ART25]: { adoption: moreThanHalf(T) },
    [RULES.ART26]: { adoptionWeight: twoThirdsUp(T), adoptionHeadcount: moreThanHalf(N) },
    [RULES.ART26_1]: { adoption: moreThanHalf(T) },
    [RULES.UNANIMITY]: { adoption: T },
  }[calculation.rule] ?? {};
  const next = structuredClone(calculation);
  for (const [k, v] of Object.entries(required)) if (next.thresholds[k]) next.thresholds[k].required = v;
  return next;
}
