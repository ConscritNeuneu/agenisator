// Register import preview, view and CSV export. Logic lives in register.js.
import { parseRegisterCsv, exportRegisterCsv, applyRegister, replacementEffects, channelDisplay, notificationFields, NOTIFICATION_CHANNELS, channelLabel } from './register.js';
import { bindFrDateTime } from './datetime-input.js';
import { formatFrDate } from './util.js';
import { draftRows, emptyRow, editTotals, validateRegisterEdit, deletionEffects, applyRegisterEdit } from './register-edit.js';
import { restrictedDraft, applyRestrictedEdit, splitPreview } from './register-restricted.js';
import { createDialog } from './dialog.js';
import { meetingPhase } from './phase.js';
import { nf } from './vote-wording.js';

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
    for (const h of ['Nom du copropriétaire', 'Pluriel', 'Numéro des lots', 'Nom pour courrier', 'Adresse', 'Courriel', 'Mode de notification', 'Date du choix', 'Commentaire', ...reg.keys]) {
      const th = document.createElement('th'); th.textContent = h; if (reg.keys.includes(h)) th.className = 'num'; head.appendChild(th);
    }
    const body = table.createTBody();
    for (const h of reg.holders) {
      const tr = body.insertRow();
      tr.dataset.holderId = h.id;
      for (const v of [h.name, h.grammaticalForm === 'plural' ? 'oui' : '', h.lots.join(','), h.mailName ?? '', h.address ?? '', h.email ?? '', channelDisplay(h), formatFrDate(h.choiceDate), h.comment ?? '']) {
        tr.insertCell().textContent = v; // textContent: formula-like text stays literal
      }
      for (const k of reg.keys) {
        const cell = tr.insertCell();
        cell.className = 'num';
        cell.textContent = nf(h.weights[k]);
      }
    }
  }

  // Hand editing of the register, before notification only (tantièmes keys stay CSV-only).
  const dialog = createDialog({ id: 'register-edit-dialog', className: 'register-edit-dialog' });
  const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  // Notification controls shared by the three editors (ticket 113).
  const channelSelect = (value, onChange) => {
    const sel = make('select', { className: 're-channel' }, ...NOTIFICATION_CHANNELS.map((c) => make('option', { value: c, textContent: channelLabel(c) })));
    sel.value = value;
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  };
  const dateInput = (value, onChange) => {
    const inp = make('input', { type: 'text', className: 're-choicedate' });
    bindFrDateTime(inp, 'date');
    inp.value = value;
    inp.addEventListener('input', () => onChange(inp.value));
    inp.addEventListener('blur', () => onChange(inp.value));
    return inp;
  };
  const NOTIF_HEADS = ['Courriel', 'Mode de notification', 'Date du choix'];

  const EDIT_NOTES = {
    notified: 'L\'ordre du jour est notifié : seuls le nom, l\'adresse et la scission d\'un copropriétaire (vente de lots) sont possibles ici ; pour le reste, importez un CSV (la préparation sera réinitialisée).',
    started: 'La séance est ouverte : le registre est en lecture seule. Seul un import CSV, qui réinitialise la préparation, peut le modifier.',
  };
  function refreshEditButton() {
    const d = ctx.getDossier();
    const phase = meetingPhase(d);
    const button = $('register-edit');
    const note = $('register-edit-note');
    button.disabled = d.register.keys.length === 0;
    button.textContent = phase === 'started' ? 'Consulter le registre…' : 'Modifier le registre…';
    button.title = button.disabled ? 'Importez d\'abord un registre CSV : les clés de tantièmes se définissent dans le fichier CSV.' : '';
    note.hidden = phase === 'preparation' && !button.disabled;
    note.textContent = EDIT_NOTES[phase] ?? 'Importez d\'abord un registre CSV : les clés de tantièmes se définissent dans le fichier CSV.';
  }

  // After notification: rename, address and split only; read-only once the session is open.
  function openRestricted(phase) {
    const d0 = ctx.getDossier();
    const reg = d0.register;
    const keys = reg.keys;
    const editable = phase === 'notified';
    const rows = restrictedDraft(reg);
    let split = null; // { holderId, lots:Set, name, address, weights }
    const totals = make('p', { className: 're-totals' });
    const errors = make('div', { className: 're-errors tool-error', role: 'alert' });
    const splitBox = make('div', { className: 're-split', hidden: true });
    const tbody = make('tbody');
    const save = make('button', { type: 'button', className: 're-save btn-primary', textContent: 'Enregistrer' });
    const cancel = make('button', { type: 'button', className: 're-cancel', textContent: editable ? 'Annuler' : 'Fermer' });

    const sum = (k) => reg.holders.reduce((s, h) => s + h.weights[k], 0);
    totals.textContent = `${nf(reg.holders.length)} copropriétaire(s). Totaux : ${keys.map((k) => `${k} = ${nf(sum(k))}`).join(' ; ')}.`;

    function renderSplit() {
      splitBox.replaceChildren();
      splitBox.hidden = !split;
      if (!split) return;
      const holder = reg.holders.find((h) => h.id === split.holderId);
      const preview = make('p', { className: 're-split-check' });
      const updatePreview = () => {
        const left = splitPreview(reg, holder.id, split.weights);
        preview.textContent = `Après scission, ${holder.name} garde : ` + keys.map((k) => `${k} = ${left[k] == null ? '?' : nf(left[k])}`).join(' ; ') +
          '. Les totaux du registre restent inchangés.';
      };
      const field = (label, control) => make('label', { className: 're-split-field' }, label + ' ', control);
      const lotBoxes = holder.lots.map((lot) => {
        const cb = make('input', { type: 'checkbox', className: 're-split-lot', value: lot, checked: split.lots.has(lot) });
        cb.addEventListener('change', () => { if (cb.checked) split.lots.add(lot); else split.lots.delete(lot); });
        return make('label', {}, cb, ` lot ${lot} `);
      });
      const name = make('input', { type: 'text', className: 're-split-name', value: split.name });
      name.addEventListener('input', () => { split.name = name.value; });
      const plural = make('input', { type: 'checkbox', className: 're-split-plural', checked: split.grammaticalForm === 'plural' });
      plural.addEventListener('change', () => { split.grammaticalForm = plural.checked ? 'plural' : 'singular'; });
      const mailName = make('input', { type: 'text', className: 're-split-mailname', value: split.mailName });
      mailName.addEventListener('input', () => { split.mailName = mailName.value; });
      const email = make('input', { type: 'text', className: 're-split-email', value: split.email });
      email.addEventListener('input', () => { split.email = email.value; });
      const channel = channelSelect(split.notificationChannel, (v) => { split.notificationChannel = v; });
      channel.classList.add('re-split-channel');
      const choice = dateInput(split.choiceDate, (v) => { split.choiceDate = v; });
      choice.classList.add('re-split-choicedate');
      const address = make('textarea', { className: 're-split-address', rows: 2, value: split.address });
      address.addEventListener('input', () => { split.address = address.value; });
      const weightFields = keys.map((k) => {
        const w = make('input', { type: 'text', inputMode: 'numeric', className: 're-split-weight', value: split.weights[k] });
        w.addEventListener('input', () => { split.weights[k] = w.value; updatePreview(); });
        return field(`${k} cédés (0 à ${nf(holder.weights[k])})`, w);
      });
      const drop = make('button', { type: 'button', className: 're-split-cancel', textContent: 'Annuler la scission' });
      drop.addEventListener('click', () => { split = null; renderSplit(); });
      splitBox.append(
        make('h3', { textContent: `Scinder ${holder.name} (vente de lots)` }),
        make('p', { textContent: 'Lots cédés au nouveau copropriétaire (pas tous) :' }),
        make('div', {}, ...lotBoxes),
        field('Nom du nouveau copropriétaire', name), field('Pluriel', plural), field('Nom pour courrier', mailName), field('Adresse', address), field('Courriel', email), field('Mode de notification', channel), field('Date du choix', choice),
        make('p', { textContent: 'Tantièmes cédés par clé : le copropriétaire d\'origine garde le reste. Les formulaires, présences, mandats et le lien conseil syndical restent au copropriétaire d\'origine.' }),
        ...weightFields, preview, drop,
      );
      updatePreview();
    }

    reg.holders.forEach((h, i) => {
      const tr = make('tr', { className: 're-row' });
      tr.dataset.holderId = h.id;
      const text = (t) => make('td', { textContent: t });
      if (editable) {
        const name = make('input', { type: 'text', className: 're-name', value: rows[i].name });
        name.setAttribute('aria-label', `Nom du copropriétaire (ligne ${i + 1})`);
        name.addEventListener('input', () => { rows[i].name = name.value; });
        const addr = make('textarea', { className: 're-address', rows: 2, value: rows[i].address });
        addr.setAttribute('aria-label', `Adresse (ligne ${i + 1})`);
        addr.addEventListener('input', () => { rows[i].address = addr.value; });
        const plural = make('input', { type: 'checkbox', className: 're-plural', checked: rows[i].grammaticalForm === 'plural' });
        plural.setAttribute('aria-label', `Pluriel (ligne ${i + 1})`);
        plural.addEventListener('change', () => { rows[i].grammaticalForm = plural.checked ? 'plural' : 'singular'; });
        const mail = make('input', { type: 'text', className: 're-mailname', value: rows[i].mailName });
        mail.setAttribute('aria-label', `Nom pour courrier (ligne ${i + 1})`);
        mail.addEventListener('input', () => { rows[i].mailName = mail.value; });
        const em = make('input', { type: 'text', className: 're-email', value: rows[i].email });
        em.setAttribute('aria-label', `Courriel (ligne ${i + 1})`);
        em.addEventListener('input', () => { rows[i].email = em.value; });
        const ch = channelSelect(rows[i].notificationChannel, (v) => { rows[i].notificationChannel = v; });
        ch.setAttribute('aria-label', `Mode de notification (ligne ${i + 1})`);
        const cd = dateInput(rows[i].choiceDate, (v) => { rows[i].choiceDate = v; });
        cd.setAttribute('aria-label', `Date du choix (ligne ${i + 1})`);
        tr.append(make('td', {}, name), make('td', {}, plural), text(h.lots.join(',')), make('td', {}, mail), make('td', {}, addr), make('td', {}, em), make('td', {}, ch), make('td', {}, cd));
      } else {
        tr.append(text(h.name), text(h.grammaticalForm === 'plural' ? 'oui' : ''), text(h.lots.join(',')), text(h.mailName ?? ''), text(h.address ?? ''), text(h.email ?? ''), text(channelDisplay(h)), text(formatFrDate(h.choiceDate)));
      }
      tr.append(text(h.comment ?? ''), ...keys.map((k) => { const td = text(nf(h.weights[k])); td.className = 'num'; return td; }));
      if (editable) {
        const b = make('button', { type: 'button', className: 're-split-open', textContent: 'Scinder…' });
        b.setAttribute('aria-label', `Scinder la ligne ${i + 1}`);
        b.disabled = h.lots.length < 2;
        b.title = b.disabled ? 'Un seul lot : rien à scinder.' : '';
        b.addEventListener('click', () => {
          split = { holderId: h.id, lots: new Set(), name: '', grammaticalForm: 'singular', mailName: '', address: '', ...notificationFields({}), weights: Object.fromEntries(keys.map((k) => [k, '0'])) };
          renderSplit();
          splitBox.querySelector('.re-split-name')?.focus();
        });
        tr.append(make('td', {}, b));
      }
      tbody.append(tr);
    });

    save.addEventListener('click', () => {
      errors.replaceChildren();
      const payload = split ? { holderId: split.holderId, lots: [...split.lots], name: split.name, grammaticalForm: split.grammaticalForm, mailName: split.mailName, address: split.address, email: split.email, notificationChannel: split.notificationChannel, choiceDate: split.choiceDate, weights: split.weights } : null;
      const result = applyRestrictedEdit(ctx.getDossier(), rows, payload);
      if (!result.ok) { errors.replaceChildren(...result.errors.map((m) => make('p', { textContent: m }))); return; }
      if (!ctx.commit(result.dossier)) { errors.textContent = 'L\'enregistrement a échoué : le registre n\'a pas été modifié.'; return; }
      dialog.close();
      refresh();
      ctx.notify(split ? 'Registre modifié : copropriétaire scindé.' : 'Registre modifié.', 'info');
    });
    cancel.addEventListener('click', () => dialog.close());

    const head = make('thead');
    head.append(make('tr', {}, ...['Nom du copropriétaire', 'Pluriel', 'Numéro des lots', 'Nom pour courrier', 'Adresse', ...NOTIF_HEADS, 'Commentaire', ...keys, ...(editable ? [''] : [])].map((t) => make('th', { textContent: t, className: keys.includes(t) ? 'num' : '' }))));
    dialog.body.replaceChildren(
      make('p', { className: 're-restricted-note', textContent: EDIT_NOTES[phase] }),
      make('div', { className: 're-scroll' }, make('table', { className: 're-table' }, head, tbody)),
      totals, splitBox, errors, make('div', { className: 're-actions' }, ...(editable ? [save, ' '] : []), cancel),
    );
    dialog.open(editable ? 'Modifier le registre' : 'Registre (lecture seule)');
    (tbody.querySelector('.re-name') ?? cancel).focus();
  }

  function openEdit() {
    const d0 = ctx.getDossier();
    const phase = meetingPhase(d0);
    if (d0.register.keys.length === 0) return;
    if (phase !== 'preparation') { openRestricted(phase); return; }
    const keys = d0.register.keys;
    const rows = draftRows(d0.register);
    const tbody = make('tbody');
    const totals = make('p', { className: 're-totals' });
    const errors = make('div', { className: 're-errors tool-error', role: 'alert' });
    const confirmBox = make('div', { className: 're-confirm', hidden: true });
    const save = make('button', { type: 'button', className: 're-save btn-primary', textContent: 'Enregistrer' });
    const cancel = make('button', { type: 'button', className: 're-cancel', textContent: 'Annuler' });
    const add = make('button', { type: 'button', className: 're-add', textContent: 'Ajouter un copropriétaire' });

    const updateTotals = () => {
      const t = editTotals(keys, rows);
      totals.textContent = `${nf(rows.length)} copropriétaire(s). Totaux : ${keys.map((k) => `${k} = ${nf(t[k])}`).join(' ; ')}.`;
    };
    const cell = (control) => make('td', {}, control);
    function renderRows(focusLast = false) {
      tbody.replaceChildren();
      rows.forEach((row, i) => {
        const bind = (control, set, label) => {
          control.setAttribute('aria-label', `${label} (ligne ${i + 1})`);
          control.addEventListener('input', () => { set(control.value); confirmBox.hidden = true; updateTotals(); });
          return control;
        };
        const tr = make('tr', { className: 're-row' });
        tr.append(
          cell(bind(make('input', { type: 'text', className: 're-name', value: row.name }), (v) => { row.name = v; }, 'Nom du copropriétaire')),
          cell((() => {
            const cb = make('input', { type: 'checkbox', className: 're-plural', checked: row.grammaticalForm === 'plural' });
            cb.setAttribute('aria-label', `Pluriel (ligne ${i + 1})`);
            cb.addEventListener('change', () => { row.grammaticalForm = cb.checked ? 'plural' : 'singular'; confirmBox.hidden = true; });
            return cb;
          })()),
          cell(bind(make('input', { type: 'text', className: 're-lots', value: row.lots }), (v) => { row.lots = v; }, 'Numéro des lots')),
          cell(bind(make('input', { type: 'text', className: 're-mailname', value: row.mailName }), (v) => { row.mailName = v; }, 'Nom pour courrier')),
          cell(bind(make('textarea', { className: 're-address', rows: 2, value: row.address }), (v) => { row.address = v; }, 'Adresse')),
          cell(bind(make('input', { type: 'text', className: 're-email', value: row.email }), (v) => { row.email = v; }, 'Courriel')),
          cell((() => {
            const sel = channelSelect(row.notificationChannel, (v) => { row.notificationChannel = v; confirmBox.hidden = true; });
            sel.setAttribute('aria-label', `Mode de notification (ligne ${i + 1})`);
            return sel;
          })()),
          cell((() => {
            const inp = dateInput(row.choiceDate, (v) => { row.choiceDate = v; confirmBox.hidden = true; });
            inp.setAttribute('aria-label', `Date du choix (ligne ${i + 1})`);
            return inp;
          })()),
          cell(bind(make('input', { type: 'text', className: 're-comment', value: row.comment }), (v) => { row.comment = v; }, 'Commentaire')),
          ...keys.map((k, j) => cell(bind(make('input', { type: 'text', inputMode: 'numeric', className: 're-weight', value: row.weights[k] }), (v) => { row.weights[k] = v; }, k))),
        );
        const del = make('button', { type: 'button', className: 're-delete btn-danger', textContent: 'Supprimer' });
        del.setAttribute('aria-label', `Supprimer la ligne ${i + 1}`);
        del.addEventListener('click', () => { rows.splice(i, 1); confirmBox.hidden = true; renderRows(); updateTotals(); });
        tr.append(cell(del));
        tbody.append(tr);
      });
      updateTotals();
      if (focusLast) tbody.lastElementChild?.querySelector('.re-name').focus();
    }

    function commitEdit(result) {
      const cur = ctx.getDossier();
      if (!ctx.commit(applyRegisterEdit(cur, result.register, result.removedIds))) {
        errors.textContent = 'L\'enregistrement a échoué : le registre n\'a pas été modifié.';
        return;
      }
      dialog.close();
      refresh();
      ctx.notify('Registre modifié.', 'info');
    }
    save.addEventListener('click', () => {
      errors.replaceChildren();
      confirmBox.hidden = true;
      const cur = ctx.getDossier();
      const result = validateRegisterEdit(cur, rows);
      if (!result.ok) { errors.replaceChildren(...result.errors.map((m) => make('p', { textContent: m }))); return; }
      const effects = deletionEffects(cur, result.removedIds);
      if (!result.removedIds.length) { commitEdit(result); return; }
      const ok = make('button', { type: 'button', className: 're-confirm-ok btn-danger', textContent: 'Confirmer la suppression' });
      const back = make('button', { type: 'button', className: 're-confirm-back', textContent: 'Revenir à la saisie' });
      ok.addEventListener('click', () => commitEdit(result));
      back.addEventListener('click', () => { confirmBox.hidden = true; save.focus(); });
      const names = cur.register.holders.filter((h) => result.removedIds.includes(h.id)).map((h) => h.name);
      confirmBox.replaceChildren(
        make('p', { textContent: effects.length ? effects[0] : `Suppression de : ${names.join(', ')}.` }),
        ...(effects.length ? [make('ul', {}, ...effects.slice(1).map((t) => make('li', { textContent: t })))] : []),
        ok, ' ', back,
      );
      confirmBox.hidden = false;
      ok.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    add.addEventListener('click', () => { rows.push(emptyRow(keys)); confirmBox.hidden = true; renderRows(true); });

    const head = make('thead');
    head.append(make('tr', {}, ...['Nom du copropriétaire', 'Pluriel', 'Numéro des lots', 'Nom pour courrier', 'Adresse', ...NOTIF_HEADS, 'Commentaire', ...keys, ''].map((t) => make('th', { textContent: t }))));
    dialog.body.replaceChildren(
      make('p', { textContent: 'Lots séparés par des virgules. Les clés de tantièmes ne se modifient que par l\'import CSV.' }),
      make('div', { className: 're-scroll' }, make('table', { className: 're-table' }, head, tbody)),
      add, totals, errors, confirmBox, make('div', { className: 're-actions' }, save, ' ', cancel),
    );
    renderRows();
    dialog.open('Modifier le registre');
    (tbody.querySelector('.re-name') ?? add).focus();
  }
  $('register-edit').addEventListener('click', openEdit);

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
      $('register-summary').textContent = `${nf(result.summary.ownerCount)} copropriétaire(s). Totaux : ` +
        result.register.keys.map((k) => `${k} = ${nf(result.summary.totals[k])}`).join(' ; ') + '.';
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
      refresh();
      ctx.notify('Registre remplacé.', 'info');
    }
  });
  $('register-cancel').addEventListener('click', closePreview);
  $('register-export').addEventListener('click', () => {
    const d = ctx.getDossier();
    download(exportRegisterCsv(d.register), 'registre-de-vote.csv');
  });

  const refresh = () => { renderTable(); refreshEditButton(); };
  refresh();
  return { refresh };
}
