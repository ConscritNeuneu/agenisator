// DOM for generating the standard resolution models. Logic is in resolution-models.js.
import { FONDS_CHOICES, generateMissingModels } from './resolution-models.js';

// getList(), commit(list) -> bool, getKeys(), onChange(): called after a successful commit.
export function mountResolutionModels({ container, getList, commit, getKeys = () => [], onChange = () => {} }) {
  container.replaceChildren();
  const label = document.createElement('label');
  label.append('Cotisation au fonds de travaux ');
  const choice = document.createElement('select');
  choice.id = 'fonds-choice';
  const blank = document.createElement('option');
  blank.value = '';
  blank.textContent = '— choisir —';
  choice.append(blank);
  for (const c of FONDS_CHOICES) {
    const o = document.createElement('option');
    o.value = c.id;
    o.textContent = c.label;
    choice.append(o);
  }
  label.append(choice);
  const button = document.createElement('button');
  button.id = 'generate-models';
  button.type = 'button';
  button.textContent = 'Générer les résolutions types manquantes';
  const message = document.createElement('p');
  message.id = 'models-message';
  message.setAttribute('role', 'status');
  container.append(label, ' ', button, message);

  button.addEventListener('click', () => {
    const res = generateMissingModels(getList(), { fondsChoice: choice.value, defaultKeyId: getKeys()[0]?.id ?? null });
    if (!res.ok) { message.textContent = res.error; return; }
    if (!res.added.length) { message.textContent = 'Toutes les résolutions types existent déjà.'; return; }
    if (commit(res.list)) {
      message.textContent = `${res.added.length} résolution(s) type ajoutée(s). Remplacez les [champs entre crochets].`;
      onChange();
    }
  });
}
