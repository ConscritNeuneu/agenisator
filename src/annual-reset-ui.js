// Annual reset panel: preview, optional backup, confirmation, review instructions. Logic lives in annual-reset.js.
import { applyAnnualReset, previewAnnualReset } from './annual-reset.js';

const $ = (id) => document.getElementById(id);
const KIND = { year: 'année', amount: 'montant', name: 'nom' };

function fill(ul, items) {
  ul.replaceChildren();
  for (const t of items) { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); }
}

// ctx: { getDossier(), commit(next) -> bool, exportCurrent(), afterReset() }
export function initAnnualResetUi(ctx) {
  let instructions = null; // flags shown after a reset, until dismissed

  function renderBanner() {
    $('register-review').hidden = !ctx.getDossier().registerReviewPending;
  }

  function renderInstructions() {
    $('reset-instructions').hidden = !instructions;
    if (!instructions) return;
    fill($('reset-flag-list'), instructions.map((f) => `${f.field === 'sectionTitle' ? 'Intertitre' : 'Résolution'} « ${f.title || f.resolutionId} » (${{ title: 'titre', groupTitle: 'nom du groupe', sectionTitle: 'intertitre', preamble: 'contexte' }[f.field] ?? 'texte'}) : ${KIND[f.kind]} « ${f.excerpt} » à vérifier.`));
    $('reset-no-flags').hidden = instructions.length > 0;
  }

  function closePreview() { $('reset-preview').hidden = true; }

  $('reset-open').addEventListener('click', () => {
    const p = previewAnnualReset(ctx.getDossier());
    fill($('reset-retained'), p.retained);
    fill($('reset-cleared'), p.cleared);
    fill($('reset-removed'), p.removedResolutions.map((t) => t || '(sans titre)'));
    $('reset-removed-box').hidden = p.removedResolutions.length === 0;
    fill($('reset-preview-flags'), p.flags.map((f) => `« ${f.title || f.resolutionId} » : ${KIND[f.kind]} « ${f.excerpt} »`));
    $('reset-preview-flags-box').hidden = p.flags.length === 0;
    $('reset-preview').hidden = false;
  });
  $('reset-cancel').addEventListener('click', closePreview);
  $('reset-export').addEventListener('click', () => ctx.exportCurrent());
  $('reset-confirm').addEventListener('click', () => {
    const dossier = ctx.getDossier();
    const { flags } = previewAnnualReset(dossier);
    if (!ctx.commit(applyAnnualReset(dossier))) return; // failed save: keep the current dossier
    instructions = flags;
    closePreview();
    ctx.afterReset();
    renderInstructions();
    renderBanner();
  });
  $('reset-dismiss').addEventListener('click', () => { instructions = null; renderInstructions(); });
  $('register-review-done').addEventListener('click', () => {
    ctx.commit({ ...ctx.getDossier(), registerReviewPending: false });
  });

  renderBanner();
  return { refresh: renderBanner };
}
