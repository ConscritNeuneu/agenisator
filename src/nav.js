// Top-menu views. Pure helpers (no DOM); the DOM wiring is in nav-ui.js.
export const VIEWS = [
  { id: 'immeuble', label: 'Immeuble' },
  { id: 'preparation', label: 'Préparation' },
  { id: 'avant-ag', label: "Avant l'AG" },
  { id: 'assemblee', label: 'Assemblée générale' },
  { id: 'apres-ag', label: "Après l'AG" },
  { id: 'sauvegarde', label: 'Sauvegarde' },
];

export const DEFAULT_VIEW = 'preparation';

export function viewFromHash(hash) {
  const id = String(hash ?? '').replace(/^#/, '');
  return VIEWS.some((v) => v.id === id) ? id : DEFAULT_VIEW;
}

// `list` is the value of a data-views attribute; a panel without one is always shown.
export function isShownIn(list, view) {
  if (!list || !list.trim()) return true;
  return list.split(/\s+/).includes(view);
}

export function viewLabel(id) {
  return VIEWS.find((v) => v.id === id)?.label ?? '';
}
