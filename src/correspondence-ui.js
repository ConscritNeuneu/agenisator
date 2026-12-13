// Correspondence forms panel. Logic lives in correspondence.js; text goes in via textContent.
import { formLateness, CHOICES, CHANNELS } from './correspondence.js';
import { batchItems, prefillBatch, planBatch, applyBatch, holderRounds, deleteHolderRound } from './correspondence-batch.js';
import { createDialog } from './dialog.js';
import { bindFrDateTime } from './datetime-input.js';
import { resolutionNotifiedState } from './publications.js';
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
    const ready = d.register.holders.length > 0 && d.publications.notified !== null;
    $('.corr-empty').hidden = ready;
    $('.corr-body').hidden = !ready;
    fill('.corr-holder', d.register.holders.map((h) => [h.id, h.name]));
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
    // Text comparison with the notified agenda used by the forms.
    {
      const { state, item: cmp } = resolutionNotifiedState(d, d.publications.notified, resolution.id);
      const box = el('div', { className: 'ct-notified' });
      if (state === 'removed') box.append(el('p', { className: 'ct-removed', textContent: "Résolution retirée de l'ordre du jour depuis la notification." }));
      else if (state === 'dismissed') box.append(el('p', { className: 'ct-dismissed', textContent: "Résolution écartée (retirée de l'ordre du jour) ; les formulaires reçus ne sont pas pris en compte." }));
      else if (!cmp || cmp.status === 'unchanged') box.append(el('p', { textContent: 'Texte inchangé depuis la notification.' }));
      else {
        box.append(el('p', { className: 'ct-modified', textContent: cmp.status === 'added' ? "Question absente de l'ordre du jour notifié." : "Texte modifié depuis la notification. Amendement au sens de l'art. 17-1 A, ou simple correction ?" }));
        const diff = el('pre', { className: 'ct-diff' });
        for (const l of cmp.textDiff) if (l.type !== 'same') diff.append(el('div', { textContent: `${l.type === 'added' ? '+ ' : '- '}${l.text}` }));
        box.append(diff);
        if (cmp.status === 'modified') {
          const cur = d.correspondence.amendments?.[amendmentKey(resolution.id)];
          for (const [status, label] of [['amendment', 'Amendement'], ['correction', 'Correction sans amendement']]) {
            const b = el('button', { type: 'button', className: `ct-qualify ct-${status}`, textContent: label, disabled: cur?.status === status });
            b.addEventListener('click', () => apply(setAmendmentDecision(getDossier().correspondence, getDossier(), { resolutionId: resolution.id, status }).correspondence));
            box.append(b);
          }
          if (cur) {
            const b = el('button', { type: 'button', className: 'ct-unqualify', textContent: 'Retirer la qualification' });
            b.addEventListener('click', () => apply(clearAmendmentDecision(getDossier().correspondence, { resolutionId: resolution.id })));
            box.append(b);
          }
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

  // One row per holder and round; the whole form is edited in the modal.
  function renderList(d) {
    const tbody = $('.corr-list');
    tbody.replaceChildren();
    const holderName = (id) => d.register.holders.find((h) => h.id === id)?.name ?? id;
    for (const r of holderRounds(d.correspondence)) {
      const late = formLateness(r.forms[0], d.meeting.date);
      const lateText = late.status === 'late' ? `Tardif (${late.daysFrancs} jour(s) franc(s))`
        : late.status === 'on-time' ? `Dans les délais (${late.daysFrancs} jours francs)` : 'Date de réunion manquante';
      const tr = el('tr', { className: `corr-form corr-${late.status}` });
      tr.dataset.holder = r.holderId;
      tr.dataset.round = String(r.round);
      const edit = el('button', { type: 'button', className: 'corr-edit', textContent: 'Modifier…' });
      edit.addEventListener('click', () => openEntry(r.holderId, r.round));
      const del = el('button', { type: 'button', className: 'corr-delete btn-danger', textContent: 'Supprimer' });
      del.addEventListener('click', () => confirmDelete(r, holderName(r.holderId)));
      const receipt = `${frDate(r.receivedOn)}${r.channel === 'email' && r.sentOn ? ` (envoi ${frDate(r.sentOn)}${r.presumeSendDate ? ', présumé reçu ce jour' : ''})` : ''}`;
      tr.append(
        el('td', { textContent: holderName(r.holderId) }),
        el('td', { textContent: `Tour ${r.round}` }),
        el('td', { textContent: receipt }),
        el('td', { textContent: CHANNEL_LABELS[r.channel] }),
        el('td', { className: 'corr-answers', textContent: `${r.answers} réponse(s)` }),
        el('td', { className: 'corr-lateness', textContent: lateText }),
        el('td', {}, edit, ' ', del),
      );
      tbody.append(tr);
    }
  }

  const deleteDialog = createDialog({ id: 'corr-delete-dialog', className: 'corr-delete-dialog' });
  function confirmDelete(r, name) {
    const ok = el('button', { type: 'button', className: 'corr-delete-ok btn-danger', textContent: 'Supprimer' });
    const back = el('button', { type: 'button', className: 'corr-delete-cancel', textContent: 'Annuler' });
    ok.addEventListener('click', () => {
      const cur = getDossier();
      commit({ ...cur, correspondence: deleteHolderRound(cur.correspondence, { holderId: r.holderId, round: r.round }) });
      deleteDialog.close();
      refresh();
    });
    back.addEventListener('click', () => deleteDialog.close());
    deleteDialog.body.replaceChildren(
      el('p', { textContent: `Supprimer ${r.answers} formulaire(s) de ${name} pour le tour ${r.round} ? Les décisions de traitement associées sont aussi supprimées.` }),
      el('div', {}, ok, ' ', back),
    );
    deleteDialog.open('Supprimer le formulaire de vote');
    back.focus();
  }

  $('.ct-resolution').addEventListener('change', () => renderTreatment(getDossier()));
  $('.ct-round').addEventListener('change', () => renderTreatment(getDossier()));
  $('.ct-candidate').addEventListener('change', () => renderTreatment(getDossier()));
  // Entry of one holder's whole form: header shared by every row, one row per answerable item.
  const dialog = createDialog({ id: 'corr-dialog', className: 'corr-dialog' });
  const field = (label, control) => el('label', {}, `${label} `, control);

  function openEntry(holderId, initialRound = 1) {
    const d0 = getDossier();
    const notified = d0.publications.notified;
    const holder = d0.register.holders.find((h) => h.id === holderId);
    if (!holder || !notified) { $('.corr-error').textContent = 'Choisissez un copropriétaire et publiez l\'ordre du jour.'; return; }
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
    const save = el('button', { type: 'button', className: 'cm-save btn-primary', textContent: 'Enregistrer' });
    const cancel = el('button', { type: 'button', className: 'cm-cancel', textContent: 'Annuler' });
    const selects = new Map();

    const syncEmail = () => { emailFields.hidden = channel.value !== 'email'; };
    function renderRows() {
      const cur = getDossier();
      const { rows, header } = prefillBatch(cur.correspondence, notified, { holderId, round: Number(round.value) });
      if (header) {
        channel.value = header.channel; received.value = header.receivedOn; sent.value = header.sentOn;
        presume.checked = header.presumeSendDate || header.sentOn === ''; note.value = header.note;
        syncEmail();
      }
      selects.clear();
      rowsBox.replaceChildren();
      for (const item of batchItems(notified)) {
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
      if (!selects.size) rowsBox.append(el('p', { textContent: "L'ordre du jour notifié ne contient aucune résolution à voter." }));
    }

    const input = () => ({
      holderId, round: Number(round.value),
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
      const ok = el('button', { type: 'button', className: 'cm-confirm-ok btn-danger', textContent: 'Confirmer la suppression' });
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
    round.value = String(initialRound);
    renderRows();
    syncEmail();
    dialog.open(`Formulaire de vote : ${holder.name}`);
    (selects.values().next().value ?? received).focus();
  }

  $('.corr-add').addEventListener('click', () => openEntry($('.corr-holder').value));
  refresh();
  return { refresh };
}
