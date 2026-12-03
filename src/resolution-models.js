// Standard resolution models and their generation. Pure: no DOM, no storage.
// Each model item has a stable templateId stored on the generated resolution.
// Placeholders are written in square brackets and are meant to be replaced.
import { insertResolution, groupWithNext, updateResolution, setGroupTitle, groupTitleOf, insertSection, sectionsOf, FONDS_KIND } from './resolutions.js';

export const COMPTES_GROUP_TITLE = 'Approbation et répartition des comptes de l\'exercice [EXERCICE]';
const SECRETARY_NOTE = 'Le syndic assure le secrétariat de séance, sauf décision contraire de l\'assemblée.';

const bureau = (templateId, title, text) => ({ templateId, kind: 'bureau', title, text, rule: 'art24' });

export const FONDS_CHOICES = [
  { id: 'information', label: 'Information sur la cotisation minimale' },
  { id: 'increase', label: 'Décision d\'augmenter la cotisation' },
];

// Model text and rule of the « Cotisation au fonds de travaux » resolution, per choice.
// null = « à choisir » (nothing decided yet): the neutral text and no vote.
const FONDS_PENDING_TEXT = 'Cotisation annuelle au fonds de travaux pour l\'exercice [EXERCICE] : [PRÉCISER L\'INFORMATION OU LA DÉCISION ET LE TAUX OU MONTANT].';
const FONDS_VARIANTS = {
  null: { rule: 'information', text: FONDS_PENDING_TEXT },
  information: { rule: 'information',
    text: 'Le syndic informe l\'assemblée générale que la cotisation annuelle au fonds de travaux pour l\'exercice [EXERCICE] est fixée au minimum légal de [TAUX OU MONTANT]. Cette information n\'est pas soumise au vote.' },
  increase: { rule: 'art25',
    text: 'L\'assemblée générale décide de porter la cotisation annuelle au fonds de travaux pour l\'exercice [EXERCICE] à [TAUX OU MONTANT], en application de l\'article 14-2-1 de la loi du 10 juillet 1965.' },
};
const FONDS_TITLES = {
  null: 'Cotisation au fonds de travaux',
  information: 'Information sur la cotisation au fonds de travaux',
  increase: 'Augmentation de la cotisation au fonds de travaux',
};
const fondsTitle = (choice) => FONDS_TITLES[FONDS_CHOICES.some((c) => c.id === choice) ? choice : null];
export const isUntouchedFondsTitle = (title) => Object.values(FONDS_TITLES).includes(title);
const variant = (choice) => FONDS_VARIANTS[FONDS_CHOICES.some((c) => c.id === choice) ? choice : null];

export const isFondsChoice = (v) => v === null || FONDS_CHOICES.some((c) => c.id === v);
export const FONDS_NUDGE = 'Choisissez la nature de la cotisation au fonds de travaux (information ou décision d\'augmenter) : tant que ce choix manque, le point est traité comme une simple information.';

// True when the text is still one of the untouched model texts.
export const isUntouchedFondsText = (text) => Object.values(FONDS_VARIANTS).some((v) => v.text === text);

// The fonds resolution items whose choice is still « à choisir ».
export const pendingFondsChoices = (items) => items.filter((r) => r.kind === FONDS_KIND && (r.fondsChoice ?? null) === null);

// Sets the choice and the matching rule. The text is replaced only when
// replaceText is true; the caller decides after checking isUntouchedFondsText.
export function setFondsChoice(list, id, choice, { replaceText = false } = {}) {
  const c = choice === '' || choice === undefined ? null : choice;
  const v = variant(c);
  const item = list.items.find((r) => r.id === id);
  const title = item && isUntouchedFondsTitle(item.title) ? { title: fondsTitle(c) } : {};
  return updateResolution(list, id, { fondsChoice: c, rule: v.rule, ...title, ...(replaceText ? { text: v.text } : {}) });
}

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
    { templateId: 'fonds-travaux', kind: 'fonds-travaux', title: 'Cotisation au fonds de travaux', rule: 'information', text: FONDS_PENDING_TEXT },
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
    { templateId: 'conseil-syndical', kind: 'council', title: 'Désignation du conseil syndical', rule: 'art25',
      text: 'L\'assemblée générale désigne en qualité de membres du conseil syndical : [NOMS DES CANDIDATS], pour une durée de [DURÉE].' },
  ] },
];

// Sample section headings (intertitres), each created before the first model of its block.
// DIVERS closes the agenda and is created with the first generation.
export const MODEL_SECTIONS = [
  { title: 'ÉLECTION DU BUREAU', before: 'president' },
  { title: 'BILAN COMPTABLE ET FINANCIER DE LA COPROPRIÉTÉ', before: 'rapport-cs' },
  { title: 'ORGANISATION DE LA COPROPRIÉTÉ', before: 'marches' },
  { title: 'DIVERS', before: null },
];
const sameTitle = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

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
// The fonds resolution is created with fondsChoice null (« à choisir »); the choice is made on its card.
// options: { defaultKeyId }. Returns { ok, list, added: [ids] }.
export function generateMissingModels(list, { defaultKeyId = null } = {}) {
  const present = new Set(list.items.map((r) => r.templateId).filter(Boolean));
  let cur = list;
  const added = [];
  for (const m of FLAT) {
    if (present.has(m.templateId)) continue;
    const at = positionFor(cur.items, FLAT.indexOf(FLAT.find((x) => x.templateId === m.templateId)));
    const res = insertResolution(cur, at, { templateId: m.templateId, title: m.title, text: m.text, rule: m.rule, recurrent: true,
      ...(m.kind ? { kind: m.kind } : {}),
      ...(m.kind === FONDS_KIND ? { fondsChoice: null } : {}) }, defaultKeyId);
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
      // The group of comptes items gets its default name unless it already has one.
      const gid = cur.items.find((r) => r.id === res.id).groupId;
      if (gid && !groupTitleOf(cur, gid)) cur = setGroupTitle(cur, gid, COMPTES_GROUP_TITLE);
    }
  }
  // A heading is added with its block, never twice with the same title.
  for (const m of MODEL_SECTIONS) {
    if (sectionsOf(cur).some((x) => sameTitle(x.title, m.title))) continue;
    let index = cur.items.length;
    if (m.before) {
      const anchor = cur.items.findIndex((r) => r.templateId === m.before);
      if (anchor < 0 || !added.includes(cur.items[anchor].id)) continue;
      index = anchor;
    } else if (present.size > 0 || !added.length) continue;
    const res = insertSection(cur, index, m.title);
    if (res.ok) cur = res.list;
  }
  return { ok: true, list: cur, added };
}
