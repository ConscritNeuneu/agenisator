// DOM for the resolution working list. All logic is in resolutions.js and richtext.js.
// Entered content is only ever put into the page with textContent.
import {
  RULES, COMPLETIONS, KINDS, ORDINARY_KIND, insertResolution, tryMoveResolution, updateResolution, deleteResolution,
  groupWithNext, ungroup, numberResolutions, setGroupTitle, groupTitleOf,
  insertSection, updateSection, deleteSection, moveSection, displaySequence, sectionsOf,
} from './resolutions.js';
import { parseText } from './richtext.js';
import { passerelleAllowedFor } from './passerelle.js';
import { competitionControls, competitionBadge } from './competition-ui.js';
import { fondsChoiceControls } from './resolution-models-ui.js';
import { resolutionBadges } from './resolution-status.js';

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) e.append(c);
  return e;
}

function renderDisplay(target, text) {
  target.replaceChildren();
  for (const block of parseText(text)) {
    if (block.type === 'paragraph') {
      const p = el('p');
      block.lines.forEach((line, i) => {
        if (i) p.append(document.createElement('br'));
        p.append(document.createTextNode(line));
      });
      target.append(p);
    } else {
      const table = el('table', { class: 'res-table' });
      const head = el('tr');
      for (const c of block.header) head.append(el('th', { textContent: c }));
      table.append(el('thead', {}, head));
      const body = el('tbody');
      for (const row of block.rows) {
        const tr = el('tr');
        for (const c of row) tr.append(el('td', { textContent: c }));
        body.append(tr);
      }
      table.append(body);
      target.append(table);
    }
  }
}

function select(cls, options, value, label) {
  const s = el('select', { class: cls, ariaLabel: label });
  for (const o of options) s.append(el('option', { value: o.id, textContent: o.label }));
  s.value = value;
  return s;
}

// getList(): current list. commit(list): validates and saves, returns true on success.
// getKeys(): [{id, label}] from the voting register (may be empty before it exists).
export function mountResolutions({ container, getList, commit, getKeys = () => [], hasBallots = () => false, getBallots = () => [], renderVote = null, eventRows = () => [], openEvent = null, getView = () => document.body.dataset.view }) {
  let pendingDelete = null;
  let pendingDismiss = null;
  let message = '';
  // « Aperçu » panels the secretary opened: they stay open across re-renders.
  const openPreviews = new Set();

  const firstKeyId = () => getKeys()[0]?.id ?? null;

  function change(list, rerender = true) {
    if (commit(list) && rerender) render();
  }

  // Group and move refusals are explained, never silent.
  function attempt(result) {
    message = result.ok ? '' : result.error;
    if (result.ok) change(result.list);
    else render();
  }

  // Préparation shows the working card only: no voting tools, events or outcomes (ticket 73).
  const preparing = () => getView() === 'preparation';

  function itemView(r, index, label) {
    const list = getList();
    const keys = getKeys();
    const keyOptions = keys.length ? keys : [{ id: '', label: 'Première clé du registre' }];
    const display = el('div', { class: 'res-display' });
    renderDisplay(display, r.text);

    const title = el('input', { class: 'res-title', type: 'text', value: r.title, ariaLabel: 'Titre' });
    title.addEventListener('input', () => change(updateResolution(getList(), r.id, { title: title.value }), false));
    const text = el('textarea', { class: 'res-text', rows: 6, wrap: 'soft', value: r.text, ariaLabel: 'Texte' });
    text.addEventListener('input', () => {
      change(updateResolution(getList(), r.id, { text: text.value }), false);
      renderDisplay(display, text.value);
    });

    // Optional context: collapsed while empty, opened by the field's own details control.
    const preamble = el('textarea', { class: 'res-preamble', rows: 4, wrap: 'soft', value: r.preamble ?? '', ariaLabel: 'Contexte (facultatif)' });
    preamble.addEventListener('input', () => change(updateResolution(getList(), r.id, { preamble: preamble.value }), false));
    const preambleBox = el('details', { class: 'res-preamble-box', open: Boolean(r.preamble) },
      el('summary', { textContent: 'Contexte (facultatif)' }),
      el('p', { class: 'res-hint', textContent: 'Imprimé dans l\'ordre du jour avant le projet de résolution ; non repris au procès-verbal.' }),
      preamble);

    const rule = select('res-rule', RULES, r.rule, 'Règle');
    rule.addEventListener('change', () => change(updateResolution(getList(), r.id, { rule: rule.value })));
    const key = select('res-key', keyOptions, r.keyId ?? keyOptions[0].id, 'Clé de tantièmes');
    key.addEventListener('change', () => change(updateResolution(getList(), r.id, { keyId: key.value || null })));
    const recurrent = el('input', { class: 'res-recurrent', type: 'checkbox', checked: r.recurrent });
    recurrent.addEventListener('change', () => change(updateResolution(getList(), r.id, { recurrent: recurrent.checked }), false));
    const pass = el('select', { class: 'res-passerelle', ariaLabel: 'Second vote (passerelle)' });
    const derived = passerelleAllowedFor({ ...r, passerelle: null });
    pass.append(
      el('option', { value: '', textContent: `Selon le modèle (${derived ? 'oui' : 'non'})` }),
      el('option', { value: 'true', textContent: 'Oui' }), el('option', { value: 'false', textContent: 'Non' }));
    pass.value = r.passerelle === null || r.passerelle === undefined ? '' : String(r.passerelle);
    pass.addEventListener('change', () => change(updateResolution(getList(), r.id, { passerelle: pass.value === '' ? null : pass.value === 'true' }), false));
    const labels = new Map(numberResolutions(list).map((n) => [n.id, n.label]));
    // While preparing, only draft/ready can be chosen; an outcome already recorded stays displayed.
    const completionOptions = preparing() ? COMPLETIONS.filter((c) => c.id === 'draft' || c.id === 'ready' || c.id === r.completion) : COMPLETIONS;
    const completion = select('res-completion', completionOptions, r.completion, 'Avancement');
    completion.addEventListener('change', () => change(updateResolution(getList(), r.id, { completion: completion.value }), [completion.value, r.completion].some((c) => c === 'dismissed' || c === 'draft')));

    // Shortcut for choosing « Prête » in the select; same update, no confirmation.
    const markReady = el('button', { class: 'res-mark-ready', type: 'button', textContent: 'Marquer prête' });
    markReady.addEventListener('click', () => change(updateResolution(getList(), r.id, { completion: 'ready' })));

    const kind = el('select', { class: 'res-kind', ariaLabel: 'Type de résolution' }, el('option', { value: '', textContent: 'Résolution ordinaire' }),
      ...KINDS.map((k) => el('option', { value: k.id, textContent: k.label })));
    kind.value = r.kind === ORDINARY_KIND ? '' : (r.kind ?? '');
    kind.addEventListener('change', () => change(updateResolution(getList(), r.id, { kind: kind.value || ORDINARY_KIND })));

    const reason = el('input', { class: 'res-dismiss-reason', type: 'text', value: r.dismissReason ?? '', size: 40, ariaLabel: 'Motif de l\'écart (facultatif)' });
    reason.addEventListener('change', () => change(updateResolution(getList(), r.id, { dismissReason: reason.value }), false));

    const button = (cls, label, fn, disabled = false) => {
      const b = el('button', { class: cls, type: 'button', textContent: label, disabled });
      b.addEventListener('click', fn);
      return b;
    };
    // Compact arrow buttons that keep their French accessible name (ticket 93).
    const arrow = (cls, label, glyph, fn, disabled) => {
      const b = button(`${cls} btn-arrow`, glyph, fn, disabled);
      b.setAttribute('aria-label', label);
      b.title = label;
      return b;
    };
    const controls = el('div', { class: 'res-controls' },
      arrow('res-up', 'Monter', '↑', () => attempt(tryMoveResolution(getList(), r.id, index - 1)), index === 0),
      arrow('res-down', 'Descendre', '↓', () => attempt(tryMoveResolution(getList(), r.id, index + 1)), index === list.items.length - 1),
    );
    if (r.groupId) controls.append(button('res-ungroup', 'Dégrouper', () => attempt({ ok: true, list: ungroup(getList(), r.id) })));
    if (index < list.items.length - 1) {
      controls.append(button('res-group-next', 'Grouper avec la suivante', () => attempt(groupWithNext(getList(), r.id))));
    }
    const voted = hasBallots(r.id);
    if (voted && r.completion !== 'dismissed' && !preparing()) {
      if (pendingDismiss === r.id) {
        const why = el('input', { class: 'res-dismiss-why', type: 'text', size: 30, ariaLabel: 'Motif (facultatif)' });
        controls.append(
          el('span', { class: 'res-dismiss-prompt', textContent: 'Écarter cette résolution ? Les scrutins restent enregistrés mais ne comptent plus. Motif (facultatif) : ' }), why,
          button('res-dismiss-confirm btn-danger', 'Confirmer l\'écart', () => {
            pendingDismiss = null;
            change(updateResolution(getList(), r.id, { completion: 'dismissed', dismissReason: why.value }));
          }),
          button('res-dismiss-cancel', 'Annuler', () => { pendingDismiss = null; render(); }));
      } else controls.append(button('res-dismiss btn-danger', 'Écarter…', () => { pendingDismiss = r.id; render(); }));
    }
    if (voted) {
      const del = button('res-delete btn-danger', 'Supprimer', () => {}, true);
      del.title = 'Écartez la résolution ou repassez-la en brouillon.';
      controls.append(del, el('p', { class: 'res-delete-locked res-hint', textContent: 'Écartez la résolution ou repassez-la en brouillon.' }));
    } else if (pendingDelete === r.id) {
      controls.append(
        el('span', { class: 'res-delete-prompt', textContent: 'Supprimer cette résolution ?' }),
        button('res-delete-confirm btn-danger', 'Confirmer la suppression', () => {
          pendingDelete = null;
          change(deleteResolution(getList(), r.id));
        }),
        button('res-delete-cancel', 'Annuler', () => { pendingDelete = null; render(); }),
      );
    } else {
      controls.append(button('res-delete btn-danger', 'Supprimer', () => { pendingDelete = r.id; render(); }));
    }

    const voteSlot = el('div');
    if (renderVote && !preparing()) renderVote(r, voteSlot);

    const badges = el('span', { class: 'res-badges' },
      ...resolutionBadges(r, getBallots(), { preparing: preparing() }).map((b) => el('span', { class: `badge badge-${b.tone} res-badge res-badge-${b.id}`, 'data-status': b.id, textContent: b.label })));
    const headTitle = el('span', { class: 'res-head-title', textContent: r.title.trim() || 'Sans titre' });
    headTitle.classList.toggle('res-head-untitled', !r.title.trim());
    title.addEventListener('input', () => { headTitle.textContent = title.value.trim() || 'Sans titre'; headTitle.classList.toggle('res-head-untitled', !title.value.trim()); });
    const header = el('div', { class: 'res-header' },
      el('h3', { class: 'res-number' }, `Résolution ${label} `, el('span', { class: 'res-provisional', textContent: '(numéro provisoire)' })),
      headTitle, badges);
    const preview = el('details', { class: 'res-preview', open: openPreviews.has(r.id) }, el('summary', { textContent: 'Aperçu' }), display);
    preview.addEventListener('toggle', () => { if (preview.open) openPreviews.add(r.id); else openPreviews.delete(r.id); });

    return el('li', { class: 'resolution', 'data-id': r.id },
      header,
      el('label', {}, 'Titre ', title),
      preambleBox,
      el('label', {}, 'Texte ', text),
      el('div', { class: 'res-settings' },
        el('label', {}, 'Type ', kind),
        ...fondsChoiceControls(r, { getList, change }),
        el('label', {}, 'Règle ', rule),
        el('label', {}, 'Clé ', key),
        el('label', {}, recurrent, ' Récurrente'),
        el('label', {}, 'Second vote (passerelle) ', pass),
        el('label', {}, 'Avancement ', completion),
        ...(r.completion === 'draft' ? [markReady] : []),
        ...(r.completion === 'dismissed' ? [el('label', {}, 'Motif de l\'écart ', reason)] : [])),
      ...(KINDS.some((k) => k.id === r.kind) ? [el('span', { class: 'res-kind-badge', textContent: KINDS.find((k) => k.id === r.kind).label })] : []),
      ...competitionBadge(r, { getList, labels }),
      competitionControls(r, { getList, change, labels }),
      preview,
      voteSlot,
      controls);
  }

  function insertAt(index) {
    const { list, id, notice } = insertResolution(getList(), index, {}, firstKeyId());
    if (commit(list)) {
      message = notice ?? '';
      render();
      container.querySelector(`[data-id="${id}"] .res-title`)?.focus();
    }
  }

  function insertSectionAt(index) {
    const res = insertSection(getList(), index);
    if (!res.ok) { message = res.error; render(); return; }
    if (commit(res.list)) {
      message = '';
      render();
      container.querySelector(`[data-section="${res.id}"] .res-section-title`)?.focus();
    }
  }

  // A section heading (intertitre): a title, move and delete controls. Never numbered, never voted on.
  function sectionCard(section, seqIndex, seqLength) {
    const title = el('input', { class: 'res-section-title', type: 'text', value: section.title, ariaLabel: 'Intertitre',
      placeholder: 'Intertitre (imprimé dans l\'ordre du jour)' });
    title.addEventListener('input', () => change(updateSection(getList(), section.id, title.value), false));
    const button = (cls, label, fn, disabled = false) => {
      const b = el('button', { class: cls, type: 'button', textContent: label, disabled });
      b.addEventListener('click', fn);
      return b;
    };
    // Compact arrow buttons that keep their French accessible name (ticket 93).
    const arrow = (cls, label, glyph, fn, disabled) => {
      const b = button(`${cls} btn-arrow`, glyph, fn, disabled);
      b.setAttribute('aria-label', label);
      b.title = label;
      return b;
    };
    return el('li', { class: 'res-section', 'data-section': section.id },
      el('strong', { class: 'res-section-label', textContent: 'Intertitre' }),
      el('label', {}, 'Titre ', title),
      arrow('res-section-up', 'Monter', '↑', () => change(moveSection(getList(), section.id, -1)), seqIndex === 0),
      arrow('res-section-down', 'Descendre', '↓', () => change(moveSection(getList(), section.id, 1)), seqIndex === seqLength - 1),
      button('res-section-delete btn-danger', 'Supprimer', () => change(deleteSection(getList(), section.id))));
  }

  // Header of a group frame: group number and the editable « Nom du groupe » field.
  function groupHeader(list, groupId, firstLabel) {
    const number = parseInt(firstLabel, 10);
    const input = el('input', { class: 'res-group-title', type: 'text', value: groupTitleOf(list, groupId), ariaLabel: 'Nom du groupe',
      placeholder: 'Nom du groupe (imprimé dans l\'ordre du jour)' });
    const nudge = el('span', { class: 'res-group-nudge', textContent: 'Donnez un nom à ce groupe : il titrera les points regroupés dans l\'ordre du jour.' });
    nudge.hidden = input.value.trim() !== '';
    input.addEventListener('input', () => {
      change(setGroupTitle(getList(), groupId, input.value), false);
      nudge.hidden = input.value.trim() !== '';
    });
    return el('li', { class: 'res-group-head', 'data-group': groupId },
      el('strong', { class: 'res-group-number', textContent: `Groupe ${number}` }),
      el('label', {}, 'Nom du groupe ', input), nudge);
  }

  function render() {
    const list = getList();
    container.replaceChildren();
    if (!list.items.length) container.append(el('p', { class: 'res-empty', textContent: 'Aucune résolution pour le moment.' }));
    if (message) container.append(el('p', { class: 'res-message', role: 'alert', textContent: message }));
    const labels = new Map(numberResolutions(list).map((n) => [n.id, n.label]));
    const ol = el('ol', { class: 'res-list' });
    // One light insertion row before each card and one at the end; recorded events sit just above their row.
    const insertionRow = (index, anchorId, last) => {
      const row = el('li', { class: last ? 'res-insert-row res-insert-end' : 'res-insert-row' });
      row.dataset.before = anchorId ?? 'end';
      const add = el('button', { class: 'res-insert-resolution', type: 'button', textContent: '+ Résolution' });
      add.addEventListener('click', () => insertAt(index));
      const ev = el('button', { class: 'res-insert-event', type: 'button', textContent: '+ Événement de séance' });
      ev.addEventListener('click', () => openEvent?.(anchorId));
      const sec = el('button', { class: 'res-insert-section', type: 'button', textContent: '+ Intertitre' });
      sec.addEventListener('click', () => insertSectionAt(index));
      row.append(add, sec);
      if (!preparing()) row.append(ev);
      return row;
    };
    // Headings sit between the insertion row and the card they precede.
    const seq = displaySequence(list);
    const seqIndex = new Map(seq.map((e, k) => [e.type === 'section' ? e.section.id : e.item.id, k]));
    const sectionRows = (id) => sectionsOf(list).filter((x) => x.beforeId === id).map((x) => sectionCard(x, seqIndex.get(x.id), seq.length));
    const known = new Set(list.items.map((r) => r.id));
    const trailing = sectionsOf(list).filter((x) => x.beforeId === null || !known.has(x.beforeId)).map((x) => sectionCard(x, seqIndex.get(x.id), seq.length));
    // A group is drawn as one frame: a header row, then its rows carry the frame classes.
    list.items.forEach((r, i) => {
      const g = r.groupId;
      const first = g && list.items[i - 1]?.groupId !== g;
      const inside = g && list.items[i - 1]?.groupId === g;
      const rows = [...(preparing() ? [] : eventRows(r.id)), insertionRow(i, r.id, false)];
      const card = itemView(r, i, labels.get(r.id));
      if (first) ol.append(groupHeader(list, g, labels.get(r.id)));
      if (inside) { rows.forEach((x) => x.classList.add('res-in-group')); }
      if (g) card.classList.add('res-in-group');
      const lastMember = g && list.items[i + 1]?.groupId !== g;
      if (lastMember) card.classList.add('res-group-last');
      ol.append(...rows, ...sectionRows(r.id), card);
    });
    ol.append(...(preparing() ? [] : eventRows(null)), insertionRow(list.items.length, null, true), ...trailing);
    container.append(ol);
  }

  render();
  return { render };
}
