// DOM for generating the standard resolution models. Logic is in resolution-models.js.
import {
  FONDS_CHOICES, FONDS_NUDGE, generateMissingModels, isUntouchedFondsText, setFondsChoice,
} from './resolution-models.js';
import { FONDS_KIND } from './resolutions.js';

// getList(), commit(list) -> bool, getKeys(), onChange(): called after a successful commit.
export function mountResolutionModels({ container, getList, commit, getKeys = () => [], onChange = () => {} }) {
  container.replaceChildren();
  const button = document.createElement('button');
  button.id = 'generate-models';
  button.type = 'button';
  button.textContent = 'Générer les résolutions types manquantes';
  const message = document.createElement('p');
  message.id = 'models-message';
  message.setAttribute('role', 'status');
  container.append(button, message);

  button.addEventListener('click', () => {
    const res = generateMissingModels(getList(), { defaultKeyId: getKeys()[0]?.id ?? null });
    if (!res.ok) { message.textContent = res.error; return; }
    if (!res.added.length) { message.textContent = 'Toutes les résolutions types existent déjà.'; return; }
    if (commit(res.list)) {
      message.textContent = `${res.added.length} résolution(s) type ajoutée(s). Remplacez les [champs entre crochets].`;
      onChange();
    }
  });
}

// Selector for the « Cotisation au fonds de travaux » card; returns [] for other resolutions.
// getList(), change(list): commits and re-renders the card list.
export function fondsChoiceControls(r, { getList, change }) {
  if (r.kind !== FONDS_KIND) return [];
  const current = r.fondsChoice ?? null;
  const select = document.createElement('select');
  select.className = 'res-fonds-choice';
  select.setAttribute('aria-label', 'Nature de la cotisation au fonds de travaux');
  for (const [value, label] of [['', 'à choisir'], ...FONDS_CHOICES.map((c) => [c.id, c.label])]) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    select.append(o);
  }
  select.value = current ?? '';
  const holder = document.createElement('span');
  holder.className = 'res-fonds';
  const labelEl = document.createElement('label');
  labelEl.append('Cotisation au fonds de travaux ', select);
  holder.append(labelEl);
  if (current === null) {
    const nudge = document.createElement('p');
    nudge.className = 'res-fonds-nudge';
    nudge.textContent = FONDS_NUDGE;
    holder.append(nudge);
  }
  const btn = (cls, text, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.addEventListener('click', fn);
    return b;
  };
  select.addEventListener('change', () => {
    const next = select.value;
    const item = getList().items.find((x) => x.id === r.id);
    if (!item) return;
    if (isUntouchedFondsText(item.text)) { change(setFondsChoice(getList(), r.id, next, { replaceText: true })); return; }
    // Edited text: ask before replacing it. Cancel leaves everything as it was.
    select.disabled = true;
    const prompt = document.createElement('span');
    prompt.className = 'res-fonds-prompt';
    prompt.append('Le texte a été modifié. Le remplacer par le texte type correspondant ? ',
      btn('res-fonds-replace', 'Remplacer le texte', () => change(setFondsChoice(getList(), r.id, next, { replaceText: true }))),
      btn('res-fonds-keep', 'Garder mon texte', () => change(setFondsChoice(getList(), r.id, next))),
      btn('res-fonds-cancel', 'Annuler', () => { select.value = current ?? ''; select.disabled = false; prompt.remove(); }));
    holder.append(prompt);
  });
  return [holder];
}
