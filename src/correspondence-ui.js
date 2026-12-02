// Correspondence forms panel. Logic lives in correspondence.js; text goes in via textContent.
import { addForm, deleteForm, formLateness, CHOICES, CHANNELS } from './correspondence.js';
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

  function fillResolutions() {
    const d = getDossier();
    const edition = d.publications.editions.find((e) => e.id === $('.corr-edition').value);
    fill('.corr-resolution', (edition ? edition.items : []).map((i) => [i.id, `${i.label} ${i.title}`.trim()]));
  }

  function syncEmailFields() {
    $('.corr-email-fields').hidden = $('.corr-channel').value !== 'email';
  }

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
    fillResolutions();
    syncEmailFields();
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

  $('.corr-channel').replaceChildren(...CHANNELS.map((c) => el('option', { value: c, textContent: CHANNEL_LABELS[c] })));
  $('.corr-choice-input').replaceChildren(...CHOICES.map((c) => el('option', { value: c, textContent: CHOICE_LABELS[c] })));
  $('.corr-channel').addEventListener('change', syncEmailFields);
  $('.corr-edition').addEventListener('change', fillResolutions);
  $('.ct-resolution').addEventListener('change', () => renderTreatment(getDossier()));
  $('.ct-round').addEventListener('change', () => renderTreatment(getDossier()));
  $('.ct-candidate').addEventListener('change', () => renderTreatment(getDossier()));
  $('.corr-add').addEventListener('click', () => {
    const d = getDossier();
    const r = addForm(d.correspondence, d, {
      holderId: $('.corr-holder').value, editionId: $('.corr-edition').value, resolutionId: $('.corr-resolution').value,
      round: Number($('.corr-round').value), choice: $('.corr-choice-input').value, channel: $('.corr-channel').value,
      receivedOn: $('.corr-received').value, sentOn: $('.corr-sent').value, presumeSendDate: $('.corr-presume').checked,
      note: $('.corr-note').value,
    });
    $('.corr-error').textContent = r.ok ? '' : r.error;
    if (!r.ok) return;
    if (commit({ ...d, correspondence: r.correspondence })) $('.corr-note').value = '';
    refresh();
  });
  refresh();
  return { refresh };
}
