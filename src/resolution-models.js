// Standard resolution models and their generation. Pure: no DOM, no storage.
// Each model item has a stable templateId stored on the generated resolution.
// Placeholders are written in square brackets and are meant to be replaced.
import { insertResolution, groupWithNext } from './resolutions.js';

const SECRETARY_NOTE = 'Le syndic assure le secrétariat de séance, sauf décision contraire de l\'assemblée.';

const bureau = (templateId, title, text) => ({ templateId, title, text, rule: 'art24' });

export const FONDS_CHOICES = [
  { id: 'information', label: 'Information sur la cotisation minimale' },
  { id: 'increase', label: 'Décision d\'augmenter la cotisation' },
];

export const MODELS = [
  { id: 'bureau', items: [
    bureau('president', 'Élection du président de séance',
      'L\'assemblée générale désigne [NOM DU PRÉSIDENT] en qualité de président de séance.'),
    bureau('scrutateur-1', 'Élection du premier scrutateur',
      'L\'assemblée générale désigne [NOM DU PREMIER SCRUTATEUR] en qualité de premier scrutateur.'),
    bureau('scrutateur-2', 'Élection du deuxième scrutateur',
      'L\'assemblée générale désigne [NOM DU DEUXIÈME SCRUTATEUR] en qualité de deuxième scrutateur.'),
    bureau('secretaire', 'Élection du secrétaire de séance',
      `L'assemblée générale désigne [NOM DU SECRÉTAIRE] en qualité de secrétaire de séance. ${SECRETARY_NOTE}`),
  ] },
  { id: 'rapport', items: [
    { templateId: 'rapport-cs', title: 'Rapport du conseil syndical', rule: 'information',
      text: 'Le conseil syndical présente son rapport d\'activité pour [PÉRIODE]. Cette présentation n\'est pas soumise au vote.' },
  ] },
  { id: 'comptes', items: [
    { templateId: 'comptes', title: 'Approbation des comptes de l\'exercice', rule: 'art24', group: true,
      text: 'L\'assemblée générale approuve les comptes de l\'exercice clos le [DATE DE CLÔTURE], pour un montant de [MONTANT] euros.' },
    { templateId: 'comptes-fonds', title: 'Constatation comptable du fonds de travaux', rule: 'art24', group: true,
      text: 'L\'assemblée générale approuve la constatation comptable du fonds de travaux de l\'exercice [EXERCICE], pour un solde de [MONTANT] euros.' },
    { templateId: 'comptes-repartition', title: 'Répartition des comptes', rule: 'art24', group: true,
      text: 'L\'assemblée générale approuve la répartition des comptes de l\'exercice [EXERCICE] selon les clés de répartition existantes.' },
  ] },
  { id: 'fonds', items: [
    { templateId: 'fonds-travaux', title: 'Cotisation au fonds de travaux', rule: null,
      text: 'Cotisation annuelle au fonds de travaux pour l\'exercice [EXERCICE] : [PRÉCISER L\'INFORMATION OU LA DÉCISION ET LE TAUX OU MONTANT].' },
  ] },
  { id: 'budget', items: [
    { templateId: 'budget-revision', title: 'Révision du budget prévisionnel', rule: 'art24',
      text: 'L\'assemblée générale approuve la révision du budget prévisionnel de l\'exercice [ANNÉE DU BUDGET EN COURS], arrêté à [MONTANT] euros.' },
    { templateId: 'budget-suivant', title: 'Examen et approbation du budget prévisionnel suivant', rule: 'art24',
      text: 'L\'assemblée générale approuve le budget prévisionnel de l\'exercice [ANNÉE DU BUDGET SUIVANT], arrêté à [MONTANT] euros.' },
  ] },
  { id: 'marches', items: [
    { templateId: 'marches', title: 'Montant des marchés et contrats', rule: 'art25',
      text: 'L\'assemblée générale fixe à [MONTANT] euros le seuil de consultation du conseil syndical et à [MONTANT] euros le seuil de mise en concurrence. Si le point vise un contrat ou une délégation précis, qualifier la décision.' },
  ] },
  { id: 'syndic', items: [
    { templateId: 'syndic', title: 'Désignation du syndic', rule: 'art25',
      text: 'L\'assemblée générale désigne [NOM DU SYNDIC] en qualité de syndic, aux conditions du contrat joint à la convocation, pour une durée de [DURÉE] à compter du [DATE].' },
  ] },
  { id: 'conseil-syndical', items: [
    { templateId: 'conseil-syndical', title: 'Désignation du conseil syndical', rule: 'art25',
      text: 'L\'assemblée générale désigne en qualité de membres du conseil syndical : [NOMS DES CANDIDATS], pour une durée de [DURÉE].' },
  ] },
];

const FLAT = MODELS.flatMap((m) => m.items.map((item) => ({ ...item, model: m.id })));

function runBounds(items, i) {
  const g = items[i].groupId;
  let s = i;
  let e = i + 1;
  if (g) {
    while (s > 0 && items[s - 1].groupId === g) s--;
    while (e < items.length && items[e].groupId === g) e++;
  }
  return [s, e];
}

// Insert position for the model at canonical index c, given the current list.
function positionFor(items, c) {
  const have = (k) => items.findIndex((r) => r.templateId === FLAT[k].templateId);
  for (let k = c - 1; k >= 0; k--) {
    const i = have(k);
    // A comptes item follows its comptes predecessor directly (it may join the group).
    if (i >= 0) return FLAT[c].group && FLAT[k].group ? i + 1 : runBounds(items, i)[1];
  }
  for (let k = c + 1; k < FLAT.length; k++) {
    const i = have(k);
    if (i >= 0) return runBounds(items, i)[0];
  }
  return items.length;
}

// Adds the models missing from the list. Never edits or reorders existing items.
// options: { fondsChoice: 'information'|'increase', defaultKeyId }.
// Returns { ok, list, added: [ids] } or { ok:false, error, needsFondsChoice?, list }.
export function generateMissingModels(list, { fondsChoice, defaultKeyId = null } = {}) {
  const present = new Set(list.items.map((r) => r.templateId).filter(Boolean));
  const missing = FLAT.filter((m) => !present.has(m.templateId));
  if (missing.some((m) => m.templateId === 'fonds-travaux') && !FONDS_CHOICES.some((c) => c.id === fondsChoice)) {
    return { ok: false, needsFondsChoice: true, list,
      error: 'Choisissez d\'abord la nature du point sur le fonds de travaux : information ou augmentation de la cotisation.' };
  }
  let cur = list;
  const added = [];
  for (const m of FLAT) {
    if (present.has(m.templateId)) continue;
    const rule = m.templateId === 'fonds-travaux' ? (fondsChoice === 'increase' ? 'art25' : 'information') : m.rule;
    const title = m.templateId === 'fonds-travaux' && fondsChoice === 'increase' ? 'Augmentation de la cotisation au fonds de travaux' : m.title;
    const at = positionFor(cur.items, FLAT.indexOf(FLAT.find((x) => x.templateId === m.templateId)));
    const res = insertResolution(cur, at, { templateId: m.templateId, title, text: m.text, rule, recurrent: true }, defaultKeyId);
    cur = res.list;
    added.push(res.id);
    if (m.group) {
      // Join the neighbouring comptes item before it, if there is one.
      const i = cur.items.findIndex((r) => r.id === res.id);
      const prev = cur.items[i - 1];
      if (prev && FLAT.find((x) => x.templateId === prev.templateId)?.group) {
        const g = groupWithNext(cur, prev.id);
        if (g.ok) cur = g.list;
      }
      const j = cur.items.findIndex((r) => r.id === res.id);
      const next = cur.items[j + 1];
      if (next && FLAT.find((x) => x.templateId === next.templateId)?.group && next.groupId !== cur.items[j].groupId) {
        const g = groupWithNext(cur, res.id);
        if (g.ok) cur = g.list;
      }
    }
  }
  return { ok: true, list: cur, added };
}
