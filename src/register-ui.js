// Register import preview, view and CSV export. Logic lives in register.js.
import { parseRegisterCsv, exportRegisterCsv, applyRegister, replacementEffects } from './register.js';

const $ = (id) => document.getElementById(id);

function addItems(ul, items) {
  ul.replaceChildren();
  for (const t of items) { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); }
}

// ctx: { getDossier(), commit(nextDossier) -> bool, notify(msg, kind) }
export function initRegisterUi(ctx) {
  let pending = null;

  function renderTable() {
    const reg = ctx.getDossier().register;
    const table = $('register-table');
    table.replaceChildren();
    $('register-empty').hidden = reg.holders.length > 0;
    table.hidden = reg.holders.length === 0;
    if (!reg.holders.length) return;
    const head = table.createTHead().insertRow();
    for (const h of ['Nom du copropriétaire', 'Numéro des lots', 'Commentaire', ...reg.keys]) {
      const th = document.createElement('th'); th.textContent = h; head.appendChild(th);
    }
    const body = table.createTBody();
    for (const h of reg.holders) {
      const tr = body.insertRow();
      tr.dataset.holderId = h.id;
      for (const v of [h.name, h.lots.join(','), h.comment ?? '', ...reg.keys.map((k) => String(h.weights[k]))]) {
        tr.insertCell().textContent = v; // textContent: formula-like text stays literal
      }
    }
  }

  function closePreview() {
    pending = null;
    $('register-preview').hidden = true;
    $('register-file').value = '';
  }

  function download(text, filename) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  $('register-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    const result = parseRegisterCsv(await file.text());
    $('register-preview').hidden = false;
    $('register-confirm').disabled = !result.ok;
    const errorItems = result.errors.map((e) => `${e.row ? 'Ligne ' + e.row : 'Fichier'}${e.column ? ', colonne « ' + e.column + ' »' : ''} : ${e.message}`);
    $('register-errors').hidden = errorItems.length === 0;
    addItems($('register-error-list'), errorItems);
    addItems($('register-warning-list'), result.warnings.map((w) => `Ligne ${w.row} : ${w.message}`));
    if (result.ok) {
      pending = result.register;
      $('register-summary').textContent = `${result.summary.ownerCount} copropriétaire(s). Totaux : ` +
        result.register.keys.map((k) => `${k} = ${result.summary.totals[k]}`).join(' ; ') + '.';
      addItems($('register-effects'), replacementEffects(ctx.getDossier()));
      ctx.notify([]);
    } else {
      pending = null;
      $('register-summary').textContent = 'Fichier refusé : le registre actuel reste inchangé.';
      addItems($('register-effects'), []);
    }
  });

  $('register-confirm').addEventListener('click', () => {
    if (!pending) return;
    if (ctx.commit(applyRegister(ctx.getDossier(), pending))) {
      closePreview();
      renderTable();
      ctx.notify('Registre remplacé.', 'info');
    }
  });
  $('register-cancel').addEventListener('click', closePreview);
  $('register-export').addEventListener('click', () => {
    const d = ctx.getDossier();
    if (!d.register.holders.length) { ctx.notify('Le registre est vide : rien à exporter.'); return; }
    download(exportRegisterCsv(d.register), 'registre-de-vote.csv');
  });

  renderTable();
  return { refresh: renderTable };
}
