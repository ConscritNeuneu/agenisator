// Pure resolution working list. No DOM, no storage, no voting maths.
// List shape: { nextId, items: [{ id, title, text, rule, keyId, recurrent, completion }] }
// IDs are "r<number>" from a counter that never goes back, so they stay stable.

export const RULES = [
  { id: 'art24', label: 'Article 24 (majorité simple)' },
  { id: 'art25', label: 'Article 25 (majorité absolue)' },
  { id: 'art26', label: 'Article 26 (double majorité)' },
  { id: 'unanimite', label: 'Unanimité' },
  { id: 'information', label: 'Information (sans vote)' },
];

// Completion is the secretary's own progress marker, independent of publication.
export const COMPLETIONS = [
  { id: 'draft', label: 'Brouillon' },
  { id: 'ready', label: 'Prête' },
  { id: 'done', label: 'Terminée' },
];

const RULE_IDS = RULES.map((r) => r.id);
const COMPLETION_IDS = COMPLETIONS.map((c) => c.id);

export function emptyResolutionList() {
  return { nextId: 1, items: [] };
}

function make(id, fields, defaultKeyId) {
  return {
    id,
    title: fields.title ?? '',
    text: fields.text ?? '',
    rule: fields.rule ?? 'art24',
    // null means "the register's first key", resolved when the register is known.
    keyId: fields.keyId ?? defaultKeyId ?? null,
    recurrent: fields.recurrent ?? false,
    completion: fields.completion ?? 'draft',
  };
}

export function insertResolution(list, index, fields = {}, defaultKeyId = null) {
  const id = `r${list.nextId}`;
  const at = Math.max(0, Math.min(list.items.length, index));
  const items = [...list.items];
  items.splice(at, 0, make(id, fields, defaultKeyId));
  return { list: { nextId: list.nextId + 1, items }, id };
}

export function moveResolution(list, id, newIndex) {
  const from = list.items.findIndex((r) => r.id === id);
  if (from < 0) return list;
  const items = [...list.items];
  const [item] = items.splice(from, 1);
  items.splice(Math.max(0, Math.min(items.length, newIndex)), 0, item);
  return { ...list, items };
}

export function updateResolution(list, id, patch) {
  const { id: _ignored, ...rest } = patch;
  return { ...list, items: list.items.map((r) => (r.id === id ? { ...r, ...rest } : r)) };
}

export function deleteResolution(list, id) {
  return { ...list, items: list.items.filter((r) => r.id !== id) };
}

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

// Returns { ok, errors (French), list } with a clean copy of known fields.
export function validateResolutionList(input) {
  if (!isObj(input) || !Array.isArray(input.items) || !Number.isInteger(input.nextId) || input.nextId < 1) {
    return { ok: false, errors: ['Résolutions : la liste est absente ou invalide.'] };
  }
  const errors = [];
  const seen = new Set();
  let maxNum = 0;
  const items = [];
  input.items.forEach((r, i) => {
    const where = `Résolution ${i + 1}`;
    if (!isObj(r)) { errors.push(`${where} : élément invalide.`); return; }
    const m = typeof r.id === 'string' ? /^r([1-9]\d*)$/.exec(r.id) : null;
    if (!m) errors.push(`${where} : identifiant invalide.`);
    else {
      if (seen.has(r.id)) errors.push(`${where} : identifiant en double (${r.id}).`);
      seen.add(r.id);
      maxNum = Math.max(maxNum, Number(m[1]));
    }
    for (const f of ['title', 'text']) {
      if (typeof r[f] !== 'string') errors.push(`${where} : « ${f} » doit être du texte.`);
    }
    if (!RULE_IDS.includes(r.rule)) errors.push(`${where} : règle inconnue.`);
    if (r.keyId !== null && typeof r.keyId !== 'string') errors.push(`${where} : clé invalide.`);
    if (typeof r.recurrent !== 'boolean') errors.push(`${where} : l'indicateur récurrent doit être vrai ou faux.`);
    if (!COMPLETION_IDS.includes(r.completion)) errors.push(`${where} : état d'avancement inconnu.`);
    items.push({
      id: r.id, title: r.title, text: r.text, rule: r.rule, keyId: r.keyId,
      recurrent: r.recurrent, completion: r.completion,
    });
  });
  if (!errors.length && input.nextId <= maxNum) errors.push('Résolutions : le compteur d\'identifiants est incohérent.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], list: { nextId: input.nextId, items } };
}
