// Correspondence forms panel. Logic lives in correspondence.js; text goes in via textContent.
import { addForm, deleteForm, formLateness, CHOICES, CHANNELS } from './correspondence.js';

const CHOICE_LABELS = { pour: 'Pour', contre: 'Contre', abstention: 'Abstention', blank: 'Blanc', ambiguous: 'Ambigu' };
const CHANNEL_LABELS = { email: 'Courriel', post: 'Courrier', hand: 'Remis en main propre', other: 'Autre' };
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
