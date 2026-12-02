// Pure wording of a vote result, shared by the resolution card and (later) the PV. No DOM, no storage.
// Input: the frozen ballot summary built by summarize() in pv.js (recorded snapshot, never current attendance).

// Same grouping as the PV: narrow no-break space between thousands.
export const nf = (n) => new Intl.NumberFormat('fr-FR').format(n).replace(/[\u00a0\u202f]/g, '\u202f');

// 0 and 1 are singular in French.
const plural = (n) => n > 1;

const LABELS = {
  pour: (n) => (plural(n) ? 'Votent POUR' : 'Vote POUR'),
  abstention: (n) => (plural(n) ? 'S\'abstiennent' : 'S\'abstient'),
  contre: (n) => (plural(n) ? 'Votent CONTRE' : 'Vote CONTRE'),
  notParticipating: (n) => (plural(n) ? 'Ne participent pas au vote' : 'Ne participe pas au vote'),
};
const ORDER = ['pour', 'abstention', 'contre', 'notParticipating'];

// voteLines(summary, { named }) returns [{ key, text }] in the order POUR, abstention, CONTRE, non-participation.
// POUR is always present; the other lines are omitted when their count is 0.
// `named` is the list of keys ('pour' | 'abstention' | 'contre') whose line ends with the holder names
// (": NOM (584), NOM2 (300)"). The caller decides; default is none.
export function voteLines(summary, { named = [] } = {}) {
  const lines = [];
  for (const key of ORDER) {
    const part = summary[key];
    if (key !== 'pour' && !part.count) continue;
    let text = `${LABELS[key](part.count)} : ${part.count} copropriétaire${plural(part.count) ? 's' : ''} sur ${summary.collegeCount}, représentant ${nf(part.weight)}/${nf(summary.collegeWeight)} tantièmes`;
    const holders = named.includes(key) ? (summary.holders?.[key] ?? []) : [];
    if (holders.length) text += ` : ${holders.map((h) => `${h.name} (${nf(h.weight)})`).join(', ')}`;
    lines.push({ key, text: `${text}.` });
  }
  return lines;
}

// Rule of the resolution card: names after CONTRE only.
export const cardVoteLines = (summary) => voteLines(summary, { named: ['contre'] });

// Rule of the PV (décret art. 17): names of the opponents to the decision (CONTRE when adopted, POUR when rejected)
// and of the abstainers. `namedOpposition.kind` is set by summarize() from the outcome, so both stay in step.
export const pvVoteLines = (summary) => voteLines(summary, { named: ['abstention', summary.namedOpposition.kind === 'contre' ? 'contre' : 'pour'] });
