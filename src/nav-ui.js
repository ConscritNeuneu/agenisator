// Top menu: shows the panels marked data-views="..." for the current view (kept in the URL hash).
// Panels are only hidden (class view-off), never rebuilt, so their state survives switching views.
import { VIEWS, viewFromHash, isShownIn } from './nav.js';

export function mountNav({ nav, onChange } = {}) {
  nav = nav ?? document.getElementById('main-nav');
  for (const v of VIEWS) {
    const a = document.createElement('a');
    a.href = '#' + v.id;
    a.dataset.view = v.id;
    a.textContent = v.label;
    nav.append(a);
  }
  function apply() {
    const view = viewFromHash(window.location.hash);
    for (const el of document.querySelectorAll('[data-views]')) {
      el.classList.toggle('view-off', !isShownIn(el.dataset.views, view));
    }
    for (const a of nav.querySelectorAll('a')) {
      if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    document.body.dataset.view = view;
    onChange?.(view);
  }
  window.addEventListener('hashchange', apply);
  apply();
  return { apply, current: () => viewFromHash(window.location.hash) };
}
