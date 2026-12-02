// "Devis concurrents (passerelle)" control and badge for a resolution card.
// Stored value stays resolution.competitionId; the grouping logic here is pure, the DOM part is small.
import { updateResolution } from './resolutions.js';

export const NEW_GROUP = '__new';
export const MAX_COMPETITION_ID = 40;

// Verified against passerelle.js: no automatic ranking exists. The second vote of a competing resolution
// waits until every competitor has a first ballot; if several qualify, the secretary selects one with a reason.
export const COMPETITION_HELP = 'Les résolutions qui partagent un même groupe sont des devis concurrents pour un même '
  + 'ouvrage. Pour le second vote (passerelle, art. 25-1), seule une des résolutions concurrentes est soumise à '
  + 'un second vote : le secrétaire choisit laquelle, en indiquant son motif, une fois le premier vote de chacune '
  + 'enregistré. Sans lien avec le regroupement 5-A / 5-B, qui ne sert qu\'à la numérotation.';

// -> [{ id, members: [resolution...] }] for every competition id in use, in list order.
export function competitionGroups(list) {
  const map = new Map();
  for (const r of list.items) {
    if (!r.competitionId) continue;
    if (!map.has(r.competitionId)) map.set(r.competitionId, []);
    map.get(r.competitionId).push(r);
  }
  return [...map].map(([id, members]) => ({ id, members }));
}

// Other members of the resolution's group, as number labels ("5-B").
export function competitorLabels(list, r, labels) {
  if (!r.competitionId) return [];
  return list.items.filter((x) => x.id !== r.id && x.competitionId === r.competitionId).map((x) => labels.get(x.id) ?? x.id);
}

export function newCompetitionId(list) {
  const used = new Set(list.items.map((r) => r.competitionId));
  let n = 1;
  while (used.has(`devis-${n}`)) n++;
  return `devis-${n}`;
}

// labels: Map(resolutionId -> number label). change(list): validates and saves.
export function competitionControls(r, { getList, change, labels }) {
  const list = getList();
  const sel = document.createElement('select');
  sel.className = 'res-competition';
  sel.setAttribute('aria-label', 'Devis concurrents (passerelle)');
  const add = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; sel.append(o); };
  add('', '— aucun —');
  add(NEW_GROUP, 'Nouveau groupe');
  for (const g of competitionGroups(list)) {
    add(g.id, g.members.map((m) => `${labels.get(m.id) ?? m.id} ${m.title || '(sans titre)'}`.trim()).join(' / '));
  }
  sel.value = r.competitionId ?? '';
  sel.addEventListener('change', () => {
    const id = sel.value === NEW_GROUP ? newCompetitionId(getList()) : sel.value;
    change(updateResolution(getList(), r.id, { competitionId: id }));
  });

  const help = document.createElement('details');
  help.className = 'res-competition-help';
  const summary = document.createElement('summary');
  summary.textContent = 'ⓘ Aide';
  const p = document.createElement('p');
  p.textContent = COMPETITION_HELP;
  help.append(summary, p);

  const label = document.createElement('label');
  label.append('Devis concurrents (passerelle) ', sel);
  const advanced = document.createElement('details');
  advanced.className = 'res-advanced';
  advanced.open = !!r.competitionId;
  const s2 = document.createElement('summary');
  s2.textContent = 'Options avancées';
  advanced.append(s2, label, help);
  return advanced;
}

export function competitionBadge(r, { getList, labels }) {
  const others = competitorLabels(getList(), r, labels);
  if (!others.length) return [];
  const b = document.createElement('p');
  b.className = 'res-competition-badge';
  b.textContent = `En concurrence avec : ${others.join(', ')}`;
  return [b];
}
