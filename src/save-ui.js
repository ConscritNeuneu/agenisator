// Panel shown when a save fails or the tab is stale. Buttons are wired by the caller.
const $ = (id) => document.getElementById(id);

export function showSaveProblem(result) {
  $('save-problem-text').textContent = result.error;
  const conflict = result.kind === 'conflict';
  $('save-retry').hidden = conflict;
  $('save-reload').hidden = !conflict;
  const panel = $('save-problem');
  panel.hidden = false;
  // The panel is at the top of the page: bring it into view so a failed click is never silent.
  panel.scrollIntoView({ block: 'nearest' });
  // Do not steal focus from a text field being typed in: the next keystroke would be lost.
  const a = document.activeElement;
  const typing = a && (a.isContentEditable || (a.matches && a.matches('textarea, input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit])')));
  if (!typing) panel.focus();
}

export function hideSaveProblem() {
  $('save-problem').hidden = true;
}

export function wireSaveProblem({ onRetry, onExport, onReload }) {
  $('save-retry').addEventListener('click', onRetry);
  $('save-export').addEventListener('click', onExport);
  $('save-reload').addEventListener('click', onReload);
}
