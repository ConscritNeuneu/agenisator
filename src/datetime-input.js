// Turns a text input into a French date ("JJ/MM/AAAA") or 24 h time ("HH:MM") field.
// Native date/time inputs follow the browser locale, so they are not used.
// The element's `value` property keeps reading and writing ISO ("YYYY-MM-DD", "HH:MM"),
// so the rest of the UI is unchanged. An invalid entry is never saved: the last valid
// value stays, and a message explains the problem.
import { parseFrDate, formatFrDate, parseFrTime, formatFrTime } from './util.js';

const KINDS = {
  date: { parse: parseFrDate, format: formatFrDate, placeholder: 'JJ/MM/AAAA', label: 'Date invalide', hint: 'JJ/MM/AAAA', maxLength: 10 },
  time: { parse: parseFrTime, format: formatFrTime, placeholder: 'HH:MM', label: 'Heure invalide', hint: 'HH:MM, par exemple 19:42 ou 19h42', maxLength: 5 },
};

export function bindFrDateTime(input, kind) {
  const k = KINDS[kind];
  if (!k || input.dataset.frBound) return input;
  input.dataset.frBound = kind;
  input.type = 'text';
  input.placeholder = k.placeholder;
  input.setAttribute('inputmode', 'numeric');
  input.autocomplete = 'off';
  input.size = 11;
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  let iso = '';
  let message = null;
  const setText = (t) => nativeValue.set.call(input, t);
  const showError = (text) => {
    if (!message) {
      message = document.createElement('span');
      message.className = 'dt-error tool-error';
      message.setAttribute('role', 'alert');
      input.after(message);
    }
    message.textContent = text;
    message.hidden = text === '';
  };
  Object.defineProperty(input, 'value', {
    configurable: true,
    get: () => iso,
    set: (v) => {
      const shownText = k.format(v);
      iso = shownText === '' ? '' : String(v);
      setText(shownText);
      if (message) showError('');
      input.removeAttribute('aria-invalid');
    },
  });
  input.addEventListener('input', () => {
    const r = k.parse(nativeValue.get.call(input));
    if (r.ok) { iso = r.iso; showError(''); input.removeAttribute('aria-invalid'); }
  });
  input.addEventListener('blur', () => {
    const text = nativeValue.get.call(input);
    const r = k.parse(text);
    if (r.ok) {
      iso = r.iso;
      setText(k.format(iso));
      showError('');
      input.removeAttribute('aria-invalid');
    } else {
      showError(`${k.label} : « ${text.trim()} ». Format attendu : ${k.hint}. La valeur précédente est conservée.`);
      input.setAttribute('aria-invalid', 'true');
      setText(k.format(iso));
    }
  });
  return input;
}
