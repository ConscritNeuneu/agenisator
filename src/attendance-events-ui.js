// Arrivals, departures and proxy changes during the meeting (discreet, rare control).
// Logic lives in attendance.js; this file only builds the form.
import { proposeEventChanges, eventSubjects, recordAttendanceEvent, describeEvent, EVENT_KINDS } from './attendance.js';
import { clock } from './util.js';

const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const KIND_LABELS = { arrival: 'Arrivée', departure: 'Départ', 'proxy-change': 'Changement de mandataire' };
const STATUS_LABELS = { present: 'Présent', absent: 'Absent', represented: 'Représenté' };

// ctx: { container, getDossier(), commit(next) -> bool }
export function initAttendanceEventsUi(ctx) {
  const root = ctx.container;
  root.replaceChildren();
  const details = el('details', { className: 'att-events' });
  details.append(el('summary', { textContent: 'Arrivées, départs et changements de mandataire en séance' }));
  const kindSel = el('select', { className: 'ev-kind' });
  for (const k of EVENT_KINDS) kindSel.append(el('option', { value: k, textContent: KIND_LABELS[k] }));
  const subjectSel = el('select', { className: 'ev-subject' });
  const time = el('input', { type: 'time', className: 'ev-time' });
  const note = el('input', { type: 'text', className: 'ev-note', placeholder: 'Remarque (facultatif)' });
  const propose = el('button', { type: 'button', className: 'ev-propose', textContent: 'Proposer les nouvelles présences' });
  const empty = el('span', { className: 'ev-empty', textContent: 'Aucun copropriétaire concerné', hidden: true });
  const form = el('div', { className: 'ev-form' }, kindSel, subjectSel, empty, time, note, propose);
  const proposal = el('div', { className: 'ev-proposal' });
  const message = el('p', { className: 'ev-message', role: 'status' });
  const list = el('ol', { className: 'ev-list' });
  details.append(form, message, proposal, list);
  root.append(details);

  let pending = null; // { kind, subject, rows:[{holderId, reason, after}] }

  const subjectKey = (s) => (s.type === 'holder' ? `holder:${s.holderId}` : `external:${s.name}`);
  const parseSubject = (v) => (v.startsWith('holder:') ? { type: 'holder', holderId: v.slice(7) } : { type: 'external', name: v.slice(9) });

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
      afterBallots: d.ballots.items.length,
      changes: pending.rows.map((x) => ({ holderId: x.holderId, after: x.after })),
    });
    if (!r.ok) { message.textContent = r.error; return; }
    pending = null;
    if (ctx.commit({ ...d, attendance: r.attendance })) message.textContent = 'Événement enregistré.';
    renderProposal();
  }

  kindSel.addEventListener('change', fillSubjects);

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

  function refresh() {
    const d = ctx.getDossier();
    fillSubjects();
    if (!time.value) { const n = new Date(); time.value = clock(n); }
    list.replaceChildren();
    for (const e of d.attendance.events) {
      const t = describeEvent(e, d.register);
      const li = el('li', { className: 'ev-item' });
      li.append(el('strong', { textContent: t.headline }), el('ul', {}, ...t.lines.map((l) => el('li', { textContent: l }))));
      list.append(li);
    }
  }
  refresh();
  return { refresh };
}
