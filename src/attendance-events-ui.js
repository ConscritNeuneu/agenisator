// Arrivals, departures and proxy changes during the meeting: a modal dialog opened from the resolution list,
// and the compact event rows shown in that list. Logic lives in attendance.js; this file only builds the UI.
import { bindFrDateTime } from './datetime-input.js';
import {
  proposeEventChanges, eventSubjects, recordAttendanceEvent, describeEvent, updateEvent, deleteEvent, canDeleteEvent, moveEvent,
  eventAnchorIndex, EVENT_KINDS,
} from './attendance.js';
import { numberResolutions } from './resolutions.js';
import { hasRecordedBallots } from './ballots.js';
import { createDialog } from './dialog.js';
import { clock } from './util.js';

const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const KIND_LABELS = { arrival: 'Arrivée', departure: 'Départ', 'proxy-change': 'Changement de mandataire' };
const STATUS_LABELS = { present: 'Présent', absent: 'Absent', represented: 'Représenté' };

export const VOTED_WARNING = 'Cette résolution a déjà été votée avec les présences d\'alors ; le scrutin enregistré n\'est pas modifié.';

// Title of the dialog: states where the event will be placed.
export function placementTitle(dossier, beforeResolutionId) {
  const labels = new Map(numberResolutions(dossier.resolutions).map((n) => [n.id, n.label]));
  const items = dossier.resolutions.items;
  const i = items.findIndex((r) => r.id === beforeResolutionId);
  if (beforeResolutionId == null || i < 0) return 'Événement à la fin';
  if (i === 0) return `Événement avant la résolution ${labels.get(items[0].id)}`;
  return `Événement entre la résolution ${labels.get(items[i - 1].id)} et la résolution ${labels.get(items[i].id)}`;
}

// ctx: { getDossier(), commit(next) -> bool, refresh() }  refresh redraws the resolution list after a change.
// Returns { open(beforeResolutionId), edit(eventId), rowsBefore(beforeResolutionId) -> [li] }.
export function initEventUi(ctx) {
  const dialog = createDialog({ id: 'event-dialog', className: 'event-dialog' });
  let pendingDelete = null;
  let notice = null; // { eventId, text } shown on a row after a refused or cautionary move

  const subjectKey = (s) => (s.type === 'holder' ? `holder:${s.holderId}` : `external:${s.name}`);
  const parseSubject = (v) => (v.startsWith('holder:') ? { type: 'holder', holderId: v.slice(7) } : { type: 'external', name: v.slice(9) });

  function proxyChoice(row, holders, selfId) {
    const sel = el('select', { className: 'ev-row-proxy' });
    sel.append(el('option', { value: '', textContent: '— mandataire —' }), el('option', { value: 'external', textContent: 'Personne extérieure' }));
    for (const h of holders) if (h.id !== selfId) sel.append(el('option', { value: h.id, textContent: h.name }));
    const p = row.after.proxy;
    sel.value = p ? (p.type === 'external' ? 'external' : p.holderId) : '';
    const name = el('input', { type: 'text', className: 'ev-row-external', placeholder: 'Nom du mandataire', value: p?.type === 'external' ? p.name : '' });
    const sync = () => { row.after.proxy = sel.value === 'external' ? { type: 'external', name: name.value } : sel.value ? { type: 'holder', holderId: sel.value } : null; name.hidden = sel.value !== 'external'; };
    sel.addEventListener('change', sync);
    name.addEventListener('input', sync);
    name.hidden = sel.value !== 'external';
    return [sel, name];
  }

  const closeButton = () => {
    const b = el('button', { type: 'button', className: 'ev-close', textContent: 'Fermer' });
    b.addEventListener('click', () => dialog.close());
    return b;
  };

  // New event placed before beforeResolutionId (null = at the end).
  function open(beforeResolutionId) {
    const d0 = ctx.getDossier();
    dialog.body.replaceChildren();
    const kindSel = el('select', { className: 'ev-kind' });
    for (const k of EVENT_KINDS) kindSel.append(el('option', { value: k, textContent: KIND_LABELS[k] }));
    const subjectSel = el('select', { className: 'ev-subject' });
    const time = bindFrDateTime(el('input', { className: 'ev-time' }), 'time');
    time.value = clock(new Date());
    const note = el('input', { type: 'text', className: 'ev-note', placeholder: 'Remarque (facultatif)' });
    const propose = el('button', { type: 'button', className: 'ev-propose', textContent: 'Proposer les nouvelles présences' });
    const empty = el('span', { className: 'ev-empty', textContent: 'Aucun copropriétaire concerné', hidden: true });
    const form = el('div', { className: 'ev-form' }, kindSel, subjectSel, empty, time, note, propose, closeButton());
    const proposal = el('div', { className: 'ev-proposal' });
    const message = el('p', { className: 'ev-message', role: 'status' });
    dialog.body.append(form, message, proposal);
    if (beforeResolutionId != null && hasRecordedBallots(d0, beforeResolutionId)) {
      dialog.body.prepend(el('p', { className: 'ev-voted-warning', role: 'alert', textContent: VOTED_WARNING }));
    }
    let pending = null; // { kind, subject, time, note, rows }

    function fillSubjects() {
      const d = ctx.getDossier();
      const keep = subjectSel.value;
      subjectSel.replaceChildren();
      const subjects = eventSubjects(d.attendance, d.register, kindSel.value);
      for (const s of subjects) {
        subjectSel.append(el('option', { value: subjectKey(s), textContent: s.type === 'holder' ? s.name : `Mandataire extérieur : ${s.name}` }));
      }
      empty.hidden = subjects.length > 0;
      propose.disabled = subjects.length === 0;
      if ([...subjectSel.options].some((o) => o.value === keep)) subjectSel.value = keep;
    }

    function renderProposal() {
      proposal.replaceChildren();
      if (!pending) return;
      const d = ctx.getDossier();
      proposal.append(el('p', { textContent: 'Nouvelles présences proposées : modifiez-les si besoin, puis confirmez.' }));
      for (const row of pending.rows) {
        const name = d.register.holders.find((h) => h.id === row.holderId)?.name ?? row.holderId;
        const status = el('select', { className: 'ev-row-status' });
        for (const [v, l] of Object.entries(STATUS_LABELS)) status.append(el('option', { value: v, textContent: l }));
        status.value = row.after.status;
        const holder = el('div', { className: 'ev-row' });
        holder.dataset.holder = row.holderId;
        const proxyBits = el('span');
        const draw = () => {
          proxyBits.replaceChildren();
          if (row.after.status === 'represented') proxyBits.append(...proxyChoice(row, d.register.holders, row.holderId));
        };
        status.addEventListener('change', () => { row.after.status = status.value; if (status.value !== 'represented') row.after.proxy = null; draw(); });
        draw();
        holder.append(el('strong', { textContent: name + ' ' }), el('em', { textContent: row.reason + ' ' }), status, proxyBits);
        proposal.append(holder);
      }
      const confirm = el('button', { type: 'button', className: 'ev-confirm', textContent: 'Confirmer l\'événement' });
      const cancel = el('button', { type: 'button', className: 'ev-cancel', textContent: 'Annuler' });
      confirm.addEventListener('click', onConfirm);
      cancel.addEventListener('click', () => { pending = null; renderProposal(); });
      proposal.append(confirm, cancel);
    }

    function onConfirm() {
      const d = ctx.getDossier();
      const r = recordAttendanceEvent(d.attendance, d.register, {
        kind: pending.kind, subject: pending.subject, time: pending.time, note: pending.note,
        beforeResolutionId,
        changes: pending.rows.map((x) => ({ holderId: x.holderId, after: x.after })),
      });
      if (!r.ok) { message.textContent = r.error; return; }
      pending = null;
      if (ctx.commit({ ...d, attendance: r.attendance })) { dialog.close(); ctx.refresh(); }
    }

    kindSel.addEventListener('change', () => { pending = null; renderProposal(); fillSubjects(); });
    propose.addEventListener('click', () => {
      const d = ctx.getDossier();
      const kind = kindSel.value;
      const subject = parseSubject(subjectSel.value);
      const rows = proposeEventChanges(d.attendance, d.register, { kind, subject });
      if (!/^\d\d:\d\d$/.test(time.value)) { message.textContent = 'Indiquez l\'heure de l\'événement.'; return; }
      if (rows.length === 0) { message.textContent = 'Aucun changement à proposer pour cette personne : modifiez le tableau des présences directement.'; return; }
      message.textContent = '';
      pending = { kind, subject, time: time.value, note: note.value, rows: structuredClone(rows) };
      renderProposal();
    });
    fillSubjects();
    dialog.open(placementTitle(d0, beforeResolutionId));
  }

  // Edit time and note of a recorded event; the placement stays.
  function edit(eventId) {
    const d = ctx.getDossier();
    const event = d.attendance.events.find((e) => e.id === eventId);
    if (!event) return;
    dialog.body.replaceChildren();
    const time = bindFrDateTime(el('input', { className: 'ev-time' }), 'time');
    time.value = event.time;
    const note = el('input', { type: 'text', className: 'ev-note', value: event.note, placeholder: 'Remarque (facultatif)' });
    const message = el('p', { className: 'ev-message', role: 'status' });
    const save = el('button', { type: 'button', className: 'ev-save', textContent: 'Enregistrer' });
    const cancel = el('button', { type: 'button', className: 'ev-cancel', textContent: 'Annuler' });
    cancel.addEventListener('click', () => dialog.close());
    save.addEventListener('click', () => {
      const cur = ctx.getDossier();
      const r = updateEvent(cur.attendance, eventId, { time: time.value, note: note.value });
      if (!r.ok) { message.textContent = r.error; return; }
      if (ctx.commit({ ...cur, attendance: r.attendance })) { dialog.close(); ctx.refresh(); }
    });
    dialog.body.append(el('p', { textContent: describeEvent(event, d.register).headline }), el('label', {}, 'Heure ', time), el('label', {}, 'Remarque ', note), message, save, cancel);
    dialog.open(`Modifier l'événement — ${placementTitle(d, event.beforeResolutionId).replace('Événement ', '')}`);
  }

  // Compact rows of the events placed before this resolution (null = at the end), in recorded order.
  function rowsBefore(beforeResolutionId) {
    const d = ctx.getDossier();
    const items = d.resolutions.items;
    const anchor = beforeResolutionId == null ? items.length : items.findIndex((r) => r.id === beforeResolutionId);
    const slotEvents = d.attendance.events.filter((e) => eventAnchorIndex(e, items) === anchor);
    return slotEvents.map((e) => {
      const t = describeEvent(e, d.register);
      const li = el('li', { className: 'ev-item' });
      li.dataset.event = e.id;
      const n = e.changes.length;
      li.append(el('span', { className: 'ev-summary', textContent: `${t.headline} — ${n} copropriétaire${n > 1 ? 's' : ''} mis à jour${e.note ? ` — ${e.note}` : ''} ` }));
      const editBtn = el('button', { type: 'button', className: 'ev-edit', textContent: 'Modifier' });
      editBtn.addEventListener('click', () => edit(e.id));
      li.append(editBtn);
      const first = d.attendance.events[0]?.id === e.id && anchor === 0;
      const last = d.attendance.events.at(-1)?.id === e.id && anchor === items.length;
      for (const [cls, label, dir, disabled] of [['ev-up', 'Monter', -1, first], ['ev-down', 'Descendre', 1, last]]) {
        const b = el('button', { type: 'button', className: `${cls} btn-arrow`, textContent: dir < 0 ? '↑' : '↓', disabled, title: label });
        b.setAttribute('aria-label', label);
        b.addEventListener('click', () => {
          const cur = ctx.getDossier();
          const r = moveEvent(cur.attendance, e.id, dir, cur.resolutions.items, cur.register);
          if (!r.ok) notice = { eventId: e.id, text: r.error };
          else {
            notice = r.crossed && hasRecordedBallots(cur, r.crossed) ? { eventId: e.id, text: VOTED_WARNING } : null;
            if (!ctx.commit({ ...cur, attendance: r.attendance })) notice = null;
          }
          ctx.refresh();
        });
        li.append(b);
      }
      if (notice?.eventId === e.id) li.append(el('span', { className: 'ev-move-notice', role: 'alert', textContent: ` ${notice.text}` }));
      if (pendingDelete === e.id) {
        const yes = el('button', { type: 'button', className: 'ev-delete-confirm', textContent: 'Confirmer la suppression' });
        const no = el('button', { type: 'button', className: 'ev-delete-cancel', textContent: 'Annuler' });
        yes.addEventListener('click', () => {
          pendingDelete = null;
          const cur = ctx.getDossier();
          const r = deleteEvent(cur.attendance, e.id, cur.register);
          if (r.ok) ctx.commit({ ...cur, attendance: r.attendance });
          ctx.refresh();
        });
        no.addEventListener('click', () => { pendingDelete = null; ctx.refresh(); });
        li.append(el('span', { className: 'ev-delete-prompt', textContent: 'Supprimer cet événement ? Les présences reviennent à leur état précédent. ' }), yes, no);
      } else {
        const del = el('button', { type: 'button', className: 'ev-delete btn-danger', textContent: 'Supprimer', disabled: !canDeleteEvent(d.attendance, e.id) });
        if (del.disabled) del.title = 'Un événement plus récent concerne les mêmes copropriétaires.';
        del.addEventListener('click', () => { pendingDelete = e.id; ctx.refresh(); });
        li.append(del);
        if (del.disabled) li.append(el('span', { className: 'ev-delete-locked', textContent: ' Un événement plus récent concerne les mêmes copropriétaires.' }));
      }
      return li;
    });
  }
  return { open, edit, rowsBefore };
}
