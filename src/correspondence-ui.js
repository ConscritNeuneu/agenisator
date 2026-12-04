// Correspondence forms panel. Logic lives in correspondence.js; text goes in via textContent.
import { deleteForm, formLateness, CHOICES, CHANNELS } from './correspondence.js';
import { batchItems, prefillBatch, planBatch, applyBatch } from './correspondence-batch.js';
import { createDialog } from './dialog.js';
import { bindFrDateTime } from './datetime-input.js';
import { resolutionEditionState } from './publications.js';
import {
  correspondenceReview, setAmendmentDecision, clearAmendmentDecision, chooseForm, overrideTreatment, clearTreatmentOverride,
  amendmentKey, confirmCandidateForm, clearCandidateConfirmation,
} from './correspondence-treatment.js';

const CHOICE_LABELS = { pour: 'Pour', contre: 'Contre', abstention: 'Abstention', blank: 'Blanc', ambiguous: 'Ambigu' };
const CHANNEL_LABELS = { email: 'Courriel', post: 'Courrier', hand: 'Remis en main propre', other: 'Autre' };
const TREATMENT_LABELS = { counted: 'Compté', defaillant: 'Assimilé à défaillant', 'set-aside': 'Écarté (présent ou représenté)', 'not-counted': 'Non compté' };
const frDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

// ctx: { container, getDossier(), commit(nextDossier) -> bool }
export function initCorrespondenceUi({ container, getDossier, commit }) {
  const $ = (sel) => container.querySelector(sel);
  const fill = (sel, options) => {
    const s = $(sel);
    const keep = s.value;
    s.replaceChildren(...options.map(([value, label]) => el('option', { value, textContent: label })));
    if (options.some(([v]) => v === keep)) s.value = keep;
  };

  function refresh() {
    const d = getDossier();
    const editions = d.publications.editions;
    const ready = d.register.holders.length > 0 && editions.length > 0;
    $('.corr-empty').hidden = ready;
    $('.corr-body').hidden = !ready;
    fill('.corr-holder', d.register.holders.map((h) => [h.id, h.name]));
    const before = $('.corr-edition').value;
    fill('.corr-edition', editions.map((e) => [e.id, `Édition ${e.number} (notifiée le ${frDate(e.notifiedAt)})`]));
    if (!before && editions.length) $('.corr-edition').value = editions[editions.length - 1].id;
    renderList(d);
    renderTreatment(d);
  }

  // Treatment per resolution and round: comparison with the notified text, amendment qualification, form choice, override.
  function renderTreatment(d) {
    const sel = $('.ct-resolution');
    const keep = sel.value;
    fill('.ct-resolution', d.resolutions.items.filter((r) => r.rule !== 'information').map((r) => [r.id, r.title]));
    if (!sel.value && sel.options.length) sel.value = sel.options[0].value;
    if (keep && [...sel.options].some((o) => o.value === keep)) sel.value = keep;
    const body = $('.ct-body');
    body.replaceChildren();
    const resolution = d.resolutions.items.find((r) => r.id === sel.value);
    if (!resolution) return;
    const round = Number($('.ct-round').value);
    const apply = (nextCorr) => { commit({ ...getDossier(), correspondence: nextCorr }); refresh(); };
    const candidates = d.council?.candidates ?? [];
    const cand = $('.ct-candidate');
    const keepCand = cand.value;
    cand.replaceChildren(el('option', { value: '', textContent: 'Scrutin ordinaire' }), ...candidates.map((c) => el('option', { value: c.id, textContent: `Candidat : ${c.name}` })));
    cand.value = candidates.some((c) => c.id === keepCand) ? keepCand : '';
    const candidateId = cand.value || null;
    const rows = correspondenceReview(d, resolution, { round, candidateId });
    if (!rows.length) { body.append(el('p', { textContent: 'Aucun formulaire à traiter pour ce vote.' })); return; }
    // Text comparison per notified edition used by the forms.
    const editionIds = [...new Set(rows.flatMap((r) => r.candidates.map((f) => f.editionId)))];
    for (const id of editionIds) {
      const edition = d.publications.editions.find((e) => e.id === id);
      const { state, item: cmp } = resolutionEditionState(d, edition, resolution.id);
      const box = el('div', { className: 'ct-edition' });
      box.dataset.edition = id;
      if (state === 'removed') { box.append(el('p', { className: 'ct-removed', textContent: `Édition ${edition.number} : résolution retirée de l'ordre du jour depuis la notification.` })); body.append(box); continue; }
      if (state === 'dismissed') { box.append(el('p', { className: 'ct-dismissed', textContent: `Édition ${edition.number} : résolution écartée (retirée de l'ordre du jour) ; les formulaires reçus ne sont pas pris en compte.` })); body.append(box); continue; }
      if (!cmp || cmp.status === 'unchanged') { box.append(el('p', { textContent: `Édition ${edition.number} : texte inchangé depuis la notification.` })); body.append(box); continue; }
      box.append(el('p', { className: 'ct-modified', textContent: cmp.status === 'added' ? `Édition ${edition.number} : question absente de l'ordre du jour notifié.` : `Édition ${edition.number} : texte modifié depuis la notification. Amendement au sens de l'art. 17-1 A, ou simple correction ?` }));
      const diff = el('pre', { className: 'ct-diff' });
      for (const l of cmp.textDiff) if (l.type !== 'same') diff.append(el('div', { textContent: `${l.type === 'added' ? '+ ' : '- '}${l.text}` }));
      box.append(diff);
      if (cmp.status === 'modified') {
        const cur = d.correspondence.amendments?.[amendmentKey(id, resolution.id)];
        for (const [status, label] of [['amendment', 'Amendement'], ['correction', 'Correction sans amendement']]) {
          const b = el('button', { type: 'button', className: `ct-qualify ct-${status}`, textContent: label, disabled: cur?.status === status });
          b.addEventListener('click', () => apply(setAmendmentDecision(getDossier().correspondence, getDossier(), { editionId: id, resolutionId: resolution.id, status }).correspondence));
          box.append(b);
        }
        if (cur) {
          const b = el('button', { type: 'button', className: 'ct-unqualify', textContent: 'Retirer la qualification' });
          b.addEventListener('click', () => apply(clearAmendmentDecision(getDossier().correspondence, { editionId: id, resolutionId: resolution.id })));
          box.append(b);
        }
      }
      body.append(box);
    }
    const holderName = (id) => d.register.holders.find((h) => h.id === id)?.name ?? id;
    for (const row of rows) {
      const c = row.correspondence;
      const wrap = el('div', { className: 'ct-row' });
      wrap.dataset.holder = row.holderId;
      wrap.append(el('strong', { textContent: holderName(row.holderId) }));
      wrap.append(el('span', { className: 'ct-treatment', textContent: ` — ${TREATMENT_LABELS[c.treatment]} : ${c.reason}` }));
      if (row.candidates.length > 1) {
        const pick = el('select', { className: 'ct-form' });
        pick.append(el('option', { value: '', textContent: 'Choisir le formulaire…' }));
        for (const f of row.candidates) pick.append(el('option', { value: f.id, textContent: `${f.id} : ${CHOICE_LABELS[f.choice]}, reçu le ${frDate(f.receivedOn)}` }));
        pick.value = c.formId ?? '';
        pick.addEventListener('change', () => {
          if (pick.value) apply(chooseForm(getDossier().correspondence, { holderId: row.holderId, resolutionId: resolution.id, round, formId: pick.value }).correspondence);
        });
        wrap.append(' ', pick);
      }
      if (c.formId && c.treatment !== 'set-aside') {
        const kind = el('select', { className: 'ct-override-kind' });
        kind.append(el('option', { value: 'counted', textContent: 'Compter' }), el('option', { value: 'defaillant', textContent: 'Assimiler à défaillant' }), el('option', { value: 'not-counted', textContent: 'Ne pas compter' }));
        const choice = el('select', { className: 'ct-override-choice' });
        choice.append(el('option', { value: '', textContent: 'Choix du formulaire' }), ...['pour', 'contre', 'abstention'].map((v) => el('option', { value: v, textContent: CHOICE_LABELS[v] })));
        const reason = el('input', { type: 'text', className: 'ct-override-reason', placeholder: 'Motif (obligatoire)', size: 30 });
        const err = el('span', { className: 'ct-error', role: 'alert' });
        const go = el('button', { type: 'button', className: 'ct-override', textContent: 'Décider' });
        go.addEventListener('click', () => {
          const r = overrideTreatment(getDossier().correspondence, { holderId: row.holderId, resolutionId: resolution.id, round, formId: c.formId, treatment: kind.value, choice: choice.value || null, reason: reason.value });
          if (!r.ok) { err.textContent = r.error; return; }
          apply(r.correspondence);
        });
        wrap.append(' ', kind, ' ', choice, ' ', reason, ' ', go, err);
      }
      if (candidateId && c.candidateConfirmation) {
        const note = el('input', { type: 'text', className: 'ct-candidate-note', placeholder: 'Note (facultative)', size: 24 });
        const ok = el('button', { type: 'button', className: 'ct-candidate-confirm', textContent: 'Le formulaire désigne ce candidat' });
        ok.addEventListener('click', () => apply(confirmCandidateForm(getDossier().correspondence, getDossier(), { holderId: row.holderId, resolutionId: resolution.id, round, candidateId, formId: c.formId, note: note.value }).correspondence));
        wrap.append(' ', note, ' ', ok);
      } else if (candidateId && c.candidateConfirmed) {
        const undo = el('button', { type: 'button', className: 'ct-candidate-clear', textContent: 'Retirer la confirmation' });
        undo.addEventListener('click', () => apply(clearCandidateConfirmation(getDossier().correspondence, { holderId: row.holderId, resolutionId: resolution.id, round, candidateId })));
        wrap.append(' ', undo);
      }
      if (c.overridden) {
        const undo = el('button', { type: 'button', className: 'ct-clear', textContent: 'Revenir au traitement proposé' });
        undo.addEventListener('click', () => apply(clearTreatmentOverride(getDossier().correspondence, { holderId: row.holderId, resolutionId: resolution.id, round })));
        wrap.append(' ', undo);
      }
      body.append(wrap);
    }
  }

  function renderList(d) {
    const tbody = $('.corr-list');
    tbody.replaceChildren();
    const holderName = (id) => d.register.holders.find((h) => h.id === id)?.name ?? id;
    for (const f of d.correspondence.forms) {
      const edition = d.publications.editions.find((e) => e.id === f.editionId);
      const item = edition?.items.find((i) => i.id === f.resolutionId);
      const late = formLateness(f, d.meeting.date);
      const lateText = late.status === 'late' ? `Tardif (${late.daysFrancs} jour(s) franc(s))`
        : late.status === 'on-time' ? `Dans les délais (${late.daysFrancs} jours francs)` : 'Date de réunion manquante';
      const tr = el('tr', { className: `corr-form corr-${late.status}` });
      tr.dataset.form = f.id;
      const del = el('button', { type: 'button', className: 'corr-delete', textContent: 'Supprimer' });
      del.addEventListener('click', () => {
        if (!del.dataset.armed) { del.dataset.armed = '1'; del.textContent = 'Confirmer la suppression'; return; }
        const cur = getDossier();
        commit({ ...cur, correspondence: deleteForm(cur.correspondence, f.id) });
        refresh();
      });
      const receipt = `${frDate(f.receivedOn)}${f.channel === 'email' && f.sentOn ? ` (envoi ${frDate(f.sentOn)}${f.presumeSendDate ? ', présumé reçu ce jour' : ''})` : ''}`;
      tr.append(
        el('td', { textContent: holderName(f.holderId) }),
        el('td', { textContent: edition ? `Édition ${edition.number}` : f.editionId }),
        el('td', { textContent: item ? `${item.label} ${item.title}`.trim() : f.resolutionId }),
        el('td', { textContent: `Tour ${f.round}` }),
        el('td', { className: 'corr-choice', textContent: CHOICE_LABELS[f.choice] }),
        el('td', { textContent: `${CHANNEL_LABELS[f.channel]}, ${receipt}` }),
        el('td', { className: 'corr-lateness', textContent: lateText }),
        el('td', { textContent: f.note }),
        el('td', {}, del),
      );
      tbody.append(tr);
    }
  }

  $('.ct-resolution').addEventListener('change', () => renderTreatment(getDossier()));
  $('.ct-round').addEventListener('change', () => renderTreatment(getDossier()));
  $('.ct-candidate').addEventListener('change', () => renderTreatment(getDossier()));
  // Entry of one holder's whole form: header shared by every row, one row per answerable item.
  const dialog = createDialog({ id: 'corr-dialog', className: 'corr-dialog' });
  const field = (label, control) => el('label', {}, `${label} `, control);

  function openEntry() {
    const d0 = getDossier();
    const holderId = $('.corr-holder').value;
    const edition = d0.publications.editions.find((e) => e.id === $('.corr-edition').value);
    const holder = d0.register.holders.find((h) => h.id === holderId);
    if (!holder || !edition) { $('.corr-error').textContent = 'Choisissez un copropriétaire et une édition.'; return; }
    $('.corr-error').textContent = '';
    const round = el('select', { className: 'cm-round' }, el('option', { value: '1', textContent: '1' }), el('option', { value: '2', textContent: '2' }));
    const channel = el('select', { className: 'cm-channel' }, ...CHANNELS.map((c) => el('option', { value: c, textContent: CHANNEL_LABELS[c] })));
    const received = bindFrDateTime(el('input', { className: 'cm-received', type: 'text' }), 'date');
    const sent = bindFrDateTime(el('input', { className: 'cm-sent', type: 'text' }), 'date');
    const presume = el('input', { className: 'cm-presume', type: 'checkbox', checked: true });
    const note = el('input', { className: 'cm-note', type: 'text' });
    const emailFields = el('span', { className: 'cm-email-fields' }, field("Date d'envoi", sent), el('label', {}, presume, " Courriel présumé reçu le jour de l'envoi"));
    const rowsBox = el('div', { className: 'cm-rows' });
    const error = el('p', { className: 'cm-error tool-error', role: 'alert' });
    const confirmBox = el('div', { className: 'cm-confirm', hidden: true });
    const save = el('button', { type: 'button', className: 'cm-save', textContent: 'Enregistrer' });
    const cancel = el('button', { type: 'button', className: 'cm-cancel', textContent: 'Annuler' });
    const selects = new Map();

    const syncEmail = () => { emailFields.hidden = channel.value !== 'email'; };
    function renderRows() {
      const cur = getDossier();
      const { rows, header } = prefillBatch(cur.correspondence, edition, { holderId, round: Number(round.value) });
      if (header) {
        channel.value = header.channel; received.value = header.receivedOn; sent.value = header.sentOn;
        presume.checked = header.presumeSendDate || header.sentOn === ''; note.value = header.note;
        syncEmail();
      }
      selects.clear();
      rowsBox.replaceChildren();
      for (const item of batchItems(edition)) {
        const row = rows[item.id];
        const group = item.groupTitle ? ` (${item.groupTitle})` : '';
        const line = el('div', { className: 'cm-row' });
        line.dataset.resolution = item.id;
        const sel = el('select', { className: 'cm-choice' }, el('option', { value: '', textContent: '—' }), ...CHOICES.map((c) => el('option', { value: c, textContent: CHOICE_LABELS[c] })));
        sel.value = row.choice;
        const label = `${item.label} ${item.title}`.trim() + group;
        if (row.duplicate) {
          sel.disabled = true;
          line.append(el('span', { className: 'cm-label', textContent: label }), ' ', sel, el('span', { className: 'cm-duplicate', textContent: ' Plusieurs formulaires existent pour cette résolution et ce tour : voir la liste ci-dessous.' }));
        } else {
          sel.setAttribute('aria-label', label);
          line.append(el('span', { className: 'cm-label', textContent: label }), ' ', sel);
        }
        selects.set(item.id, sel);
        rowsBox.append(line);
      }
      if (!selects.size) rowsBox.append(el('p', { textContent: 'Cette édition ne contient aucune résolution à voter.' }));
    }

    const input = () => ({
      holderId, editionId: edition.id, round: Number(round.value),
      header: { channel: channel.value, receivedOn: received.value, sentOn: sent.value, presumeSendDate: presume.checked, note: note.value },
      choices: Object.fromEntries([...selects].filter(([, s]) => !s.disabled).map(([id, s]) => [id, s.value])),
    });
    function commitBatch() {
      const cur = getDossier();
      const r = applyBatch(cur.correspondence, cur, input());
      if (!r.ok) { error.textContent = r.error; confirmBox.hidden = true; return; }
      if (r.correspondence !== cur.correspondence && !commit({ ...cur, correspondence: r.correspondence })) { error.textContent = "L'enregistrement a échoué : le formulaire n'a pas été enregistré."; return; }
      dialog.close();
      refresh();
    }
    save.addEventListener('click', () => {
      error.textContent = '';
      const cur = getDossier();
      const plan = planBatch(cur.correspondence, cur, input());
      if (plan.error) { error.textContent = plan.error; return; }
      if (!plan.deletes.length) { commitBatch(); return; }
      const ok = el('button', { type: 'button', className: 'cm-confirm-ok', textContent: 'Confirmer la suppression' });
      const back = el('button', { type: 'button', className: 'cm-confirm-back', textContent: 'Revenir à la saisie' });
      ok.addEventListener('click', commitBatch);
      back.addEventListener('click', () => { confirmBox.hidden = true; save.focus(); });
      confirmBox.replaceChildren(el('p', { textContent: `${plan.deletes.length} formulaire(s) enregistré(s) seront supprimés (choix remis à « — »). Confirmer ?` }), ok, ' ', back);
      confirmBox.hidden = false;
      ok.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    channel.addEventListener('change', syncEmail);
    round.addEventListener('change', () => { confirmBox.hidden = true; renderRows(); });

    dialog.body.replaceChildren(
      el('div', { className: 'cm-header' }, field('Tour', round), ' ', field('Canal', channel), ' ', field('Date de réception', received), ' ', emailFields, ' ', field('Note', note)),
      rowsBox, error, confirmBox, el('div', { className: 'cm-actions' }, save, ' ', cancel),
    );
    renderRows();
    syncEmail();
    dialog.open(`Formulaire de vote : ${holder.name}, édition ${edition.number}`);
    (selects.values().next().value ?? received).focus();
  }

  $('.corr-add').addEventListener('click', openEntry);
  refresh();
  return { refresh };
}
