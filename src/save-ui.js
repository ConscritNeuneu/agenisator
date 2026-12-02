// Panel shown when a save fails or the tab is stale. Buttons are wired by the caller.
const $ = (id) => document.getElementById(id);

export function showSaveProblem(result) {
  $('save-problem-text').textContent = result.error;
  const conflict = result.kind === 'conflict';
  $('save-retry').hidden = conflict;
  $('save-reload').hidden = !conflict;
  $('save-problem').hidden = false;
}

export function hideSaveProblem() {
  $('save-problem').hidden = true;
}

export function wireSaveProblem({ onRetry, onExport, onReload }) {
  $('save-retry').addEventListener('click', onRetry);
  $('save-export').addEventListener('click', onExport);
  $('save-reload').addEventListener('click', onReload);
}
