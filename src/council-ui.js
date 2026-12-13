// Council candidates: roster, one ballot per candidate, explicit seat/eligibility review.
// Rendered inside the card of the resolution marked kind: 'council' (resolutions-ui renderVote hook).
// Logic lives in council.js and ballots.js. Handlers read fresh state through getDossier().
import { addCandidate, updateCandidate, deleteCandidate, setSeats, candidateRows, latestReview, recordCouncilReview } from './council.js';

const STATUS = { pending: 'pas encore voté', adopted: 'majorité atteinte', rejected: 'majorité non atteinte' };

export const COUNCIL_HELP = 'Un scrutin par candidat ; confirmez ensuite le nombre de sièges et l\'éligibilité.';

// ctx: { getDossier(), commit(next) -> bool, openBallot(resolutionId, candidateId) -> error string }
export function initCouncilUi(ctx) {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  // Review inputs survive card re-renders (a card is rebuilt after every save).
  const drafts = new Map();
  const draftOf = (rid) => { if (!drafts.has(rid)) drafts.set(rid, { ineligible: new Set(), elected: new Set(), confirm: false, noMember: false, ack: false, notes: '', touched: false }); return drafts.get(rid); };

  function renderSlot(r, slot) {
    const rid = r.id;
    const d = ctx.getDossier();
    const draft = draftOf(rid);
    const box = el('div', { className: 'council-panel' });
    const q = (s) => box.querySelector(s);
    const error = (m) => { q('.council-error').textContent = m || ''; };
    box.append(el('p', { className: 'council-help', textContent: COUNCIL_HELP }));
    const seats = el('input', { className: 'council-seats', type: 'number', min: 1, step: 1, value: d.council.seats ?? '', ariaLabel: 'Nombre de sièges' });
    const newName = el('input', { className: 'council-new-name', type: 'text', ariaLabel: 'Nouveau candidat' });
    const newHolder = el('select', { className: 'council-new-holder', ariaLabel: 'Copropriétaire' },
      el('option', { value: '', textContent: '— aucun lien —' }), ...d.register.holders.map((h) => el('option', { value: h.id, textContent: h.name })));
    const add = el('button', { className: 'council-add', type: 'button', textContent: 'Ajouter' });
    box.append(
      el('p', {}, el('label', {}, 'Nombre de sièges ', seats)),
      el('p', {}, el('label', {}, 'Nouveau candidat ', newName), ' ', el('label', {}, 'Copropriétaire ', newHolder), ' ', add),
      el('p', { className: 'council-error', role: 'alert' }));
    const list = el('tbody', { className: 'council-list' });
    box.append(el('table', {}, el('thead', {}, el('tr', {}, ...['Candidat', 'Copropriétaire', 'Scrutin', ''].map((t) => el('th', { textContent: t })))), list));

    const rows = candidateRows(d, rid);
    for (const c of rows) {
      const tr = list.insertRow();
      tr.dataset.candidate = c.id;
      const holder = d.register.holders.find((h) => h.id === c.holderId);
      const name = el('input', { type: 'text', value: c.name, className: 'council-name' });
      name.addEventListener('change', () => {
        const res = updateCandidate(ctx.getDossier().council, ctx.getDossier().register, c.id, { name: name.value });
        if (!res.ok) { error(res.error); name.value = c.name; return; }
        error(''); ctx.commit({ ...ctx.getDossier(), council: res.council });
      });
      const vote = el('button', { type: 'button', className: 'council-vote', textContent: 'Voter', disabled: c.status !== 'pending' });
      vote.addEventListener('click', () => error(ctx.openBallot(rid, c.id)));
      const del = el('button', { type: 'button', className: 'council-delete btn-danger', textContent: 'Supprimer' });
      del.addEventListener('click', () => {
        const dd = ctx.getDossier();
        const res = deleteCandidate(dd.council, dd.ballots, c.id);
        if (!res.ok) { error(res.error); return; }
        error(''); ctx.commit({ ...dd, council: res.council });
      });
      tr.append(el('td', {}, name), el('td', { textContent: holder ? holder.name : 'non lié au registre' }), el('td', { textContent: STATUS[c.status] }), el('td', {}, vote, del));
    }

    // Review
    const voted = rows.filter((c) => c.status !== 'pending');
    const last = latestReview(d.ballots, rid);
    const review = el('div', { className: 'council-review', hidden: voted.length === 0 });
    const reviewRows = el('tbody', { className: 'council-review-rows' });
    for (const c of voted) {
      const prior = last?.entries.find((e) => e.candidateId === c.id);
      const inel = el('input', { type: 'checkbox', className: 'council-ineligible', checked: draft.touched ? draft.ineligible.has(c.id) : (prior ? !prior.eligible : false) });
      const elec = el('input', { type: 'checkbox', className: 'council-elected', checked: draft.touched ? draft.elected.has(c.id) : (prior ? prior.elected : false), disabled: c.status !== 'adopted' });
      const sync = () => {
        draft.touched = true;
        for (const [set, input] of [[draft.ineligible, inel], [draft.elected, elec]]) { if (input.checked) set.add(c.id); else set.delete(c.id); }
      };
      inel.addEventListener('change', sync); elec.addEventListener('change', sync);
      const tr = reviewRows.insertRow();
      tr.dataset.candidate = c.id;
      tr.append(el('td', { textContent: c.name }), el('td', { textContent: STATUS[c.status] }), el('td', {}, inel), el('td', {}, elec));
    }
    const noMember = el('input', { className: 'council-no-member', type: 'checkbox', checked: draft.noMember });
    const notes = el('input', { className: 'council-notes', type: 'text', value: draft.notes });
    const ackSeats = el('input', { className: 'council-ack-seats', type: 'checkbox', checked: draft.ack });
    const ackBox = el('p', { className: 'council-ack-box', hidden: !draft.ack }, el('label', {}, ackSeats, ' Je prends note qu\'il y a plus d\'élus que de sièges'));
    const confirm = el('input', { className: 'council-confirm', type: 'checkbox', checked: draft.confirm });
    noMember.addEventListener('change', () => { draft.noMember = noMember.checked; });
    notes.addEventListener('input', () => { draft.notes = notes.value; });
    ackSeats.addEventListener('change', () => { draft.ack = ackSeats.checked; });
    confirm.addEventListener('change', () => { draft.confirm = confirm.checked; });
    const record = el('button', { className: 'council-record-review', type: 'button', textContent: 'Enregistrer la revue' });
    review.append(
      el('h4', { textContent: 'Revue des sièges et de l\'éligibilité' }),
      el('table', {}, el('thead', {}, el('tr', {}, ...['Candidat', 'Scrutin', 'Non éligible', 'Élu'].map((t) => el('th', { textContent: t })))), reviewRows),
      el('p', {}, el('label', {}, noMember, ' Constater qu\'aucun membre du conseil syndical n\'a pu être désigné')),
      el('p', {}, el('label', {}, 'Notes pour le procès-verbal ', notes)),
      ackBox,
      el('p', {}, el('label', {}, confirm, ' Je confirme avoir vérifié le nombre de sièges et l\'éligibilité des candidats')),
      record,
      el('p', { className: 'council-last', textContent: last ? `Dernière revue enregistrée à ${last.time} : ${last.noMember ? 'aucun membre désigné' : `${last.entries.filter((e) => e.elected).length} élu(s)`}.` : 'Aucune revue enregistrée.' }));
    box.append(review);

    add.addEventListener('click', () => {
      const dd = ctx.getDossier();
      const res = addCandidate(dd.council, dd.register, { name: newName.value, holderId: newHolder.value || null });
      if (!res.ok) { error(res.error); return; }
      error('');
      ctx.commit({ ...dd, council: res.council });
    });
    seats.addEventListener('change', () => {
      const dd = ctx.getDossier();
      const v = seats.value.trim();
      const res = setSeats(dd.council, v === '' ? null : Number(v));
      if (!res.ok) { error(res.error); return; }
      error(''); ctx.commit({ ...dd, council: res.council });
    });
    record.addEventListener('click', () => {
      const dd = ctx.getDossier();
      const ids = (cls) => [...reviewRows.querySelectorAll(`.${cls}:checked`)].map((i) => i.closest('tr').dataset.candidate);
      const seatsText = seats.value.trim();
      const res = recordCouncilReview(dd, rid, {
        seats: seatsText === '' ? null : Number(seatsText), electedIds: ids('council-elected'), ineligibleIds: ids('council-ineligible'),
        confirmed: confirm.checked, acknowledgeSeats: ackSeats.checked, noMember: noMember.checked, notes: notes.value,
      });
      if (res.needsAcknowledgment) ackBox.hidden = false;
      if (!res.ok) { error(res.error); return; }
      error('');
      if (ctx.commit(res.dossier)) drafts.delete(rid);
    });
    slot.append(box);
  }

  return { renderSlot };
}
