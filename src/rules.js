// The one table of majority rules. Pure data and lookups: no DOM, no storage, no calculation.
//
// Two vocabularies meet here:
//   - the resolution rule id stored on resolutions, agenda editions and ballot snapshots ("rule"):
//     art24, art25, art26, unanimite, information;
//   - the voting rule id used by voting.js ("votingRule"), which adds art26-1 and calls unanimity "unanimity".
// Everything that needs to translate between them, print an article number, find the passerelle
// (second ballot) of a rule or label a rule reads this table.

// Voting rule ids (voting.js re-exports them as RULES).
export const VOTING_RULES = Object.freeze({
  ART24: 'art24',
  ART25: 'art25',
  ART26: 'art26',
  ART26_1: 'art26-1',
  UNANIMITY: 'unanimity',
  INFORMATION: 'information',
});

// One entry per resolution rule id.
//   voting:    voting rule applied in a first (or only) round
//   article:   article number printed on agendas and minutes (null: none)
//   second:    passerelle of the rule: article number and voting rule of the second round, or null
//   procedure: fixed agenda wording for rules that have no article
export const RULE_TABLE = Object.freeze([
  { id: 'art24', label: 'Article 24 (majorité simple)', voting: VOTING_RULES.ART24, article: '24', second: null, procedure: null },
  { id: 'art25', label: 'Article 25 (majorité absolue)', voting: VOTING_RULES.ART25, article: '25', second: { article: '25-1', voting: VOTING_RULES.ART24 }, procedure: null },
  { id: 'art26', label: 'Article 26 (double majorité)', voting: VOTING_RULES.ART26, article: '26', second: { article: '26-1', voting: VOTING_RULES.ART26_1 }, procedure: null },
  { id: 'unanimite', label: 'Unanimité', voting: VOTING_RULES.UNANIMITY, article: null, second: null, procedure: 'Vote à l\'unanimité de tous les copropriétaires.' },
  { id: 'information', label: 'Information (sans vote)', voting: VOTING_RULES.INFORMATION, article: null, second: null, procedure: 'Point d\'information, sans vote.' },
]);

export const RULE_IDS = RULE_TABLE.map((r) => r.id);

const byId = new Map(RULE_TABLE.map((r) => [r.id, r]));
// Voting rule ids that can occur in a snapshot, with the article they are printed under.
const VOTING_ARTICLES = { art24: '24', art25: '25', art26: '26', 'art26-1': '26-1' };

export const ruleEntry = (ruleId) => byId.get(ruleId) ?? null;
export const isRuleId = (ruleId) => byId.has(ruleId);
// Voting rule applied to a resolution rule id; undefined when the id is unknown.
export const votingRuleOf = (ruleId) => byId.get(ruleId)?.voting;
export const articleOf = (ruleId) => byId.get(ruleId)?.article ?? null;
// Passerelle of a resolution rule: { article, voting } or null.
export const passerelleOf = (ruleId) => byId.get(ruleId)?.second ?? null;
export const proceduresOf = (ruleId) => byId.get(ruleId)?.procedure ?? null;
// Article printed for a voting rule (art26-1 included); null for unanimity and information.
export const votingArticleOf = (votingRule) => VOTING_ARTICLES[votingRule] ?? null;
