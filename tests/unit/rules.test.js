import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RULE_TABLE, RULE_IDS, votingRuleOf, articleOf, passerelleOf, proceduresOf, votingArticleOf, VOTING_RULES,
} from '../../src/rules.js';
import { RULES as RESOLUTION_RULES } from '../../src/resolutions.js';
import { RULES as VOTING } from '../../src/voting.js';
import { passerelleAllowedFor } from '../../src/passerelle.js';
import { procedureFor } from '../../src/agenda.js';

test('one table drives resolution rule ids, voting rule ids, articles, labels and passerelles', () => {
  assert.deepEqual(RESOLUTION_RULES.map((r) => r.id), RULE_IDS);
  assert.equal(VOTING, VOTING_RULES);
  assert.equal(votingRuleOf('unanimite'), 'unanimity');
  assert.equal(votingRuleOf('art26'), 'art26');
  assert.equal(votingRuleOf('nope'), undefined);
  assert.equal(articleOf('art25'), '25');
  assert.deepEqual(passerelleOf('art25'), { article: '25-1', voting: 'art24' });
  assert.deepEqual(passerelleOf('art26'), { article: '26-1', voting: 'art26-1' });
  assert.equal(passerelleOf('art24'), null);
  assert.equal(proceduresOf('information'), 'Point d\'information, sans vote.');
  assert.equal(votingArticleOf('art26-1'), '26-1');
  assert.equal(votingArticleOf('unanimity'), null);
  // consumers agree with the table
  for (const r of RULE_TABLE) {
    assert.equal(passerelleAllowedFor({ rule: r.id }), r.second !== null);
    assert.ok(procedureFor({ rule: r.id, keyId: null }, null).length > 0 || r.article === null);
  }
});
