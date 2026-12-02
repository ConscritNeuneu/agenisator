// Council candidates: roster, one ballot per candidate, explicit seat/eligibility review.
// Logic lives in council.js and ballots.js. Handlers read fresh state through getDossier().
import { addCandidate, updateCandidate, deleteCandidate, setSeats, candidateRows, latestReview, recordCouncilReview } from './council.js';

const STATUS = { pending: 'pas encore voté', adopted: 'majorité atteinte', rejected: 'majorité non atteinte' };

// ctx: { container, getDossier(), commit(next) -> bool, openBallot(resolutionId, candidateId) -> error string }
export function initCouncilUi(ctx) {
  const q = (s) => ctx.container.querySelector(s);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const error = (m) => { q('.council-error').textContent = m || ''; };

  function resolutionId() {
    const sel = q('.council-resolution');
    return sel.value;
  }

  function render() {
    const d = ctx.getDossier();
    const sel = q('.council-resolution');
    const keep = sel.value;
    const options = d.resolutions.items.filter((r) => r.rule !== 'information');
    sel.replaceChildren(...options.map((r) => el('option', { value: r.id, textContent: r.title || r.id })));
    const preferred = options.find((r) => r.templateId === 'conseil-syndical');
    sel.value = options.some((r) => r.id === keep) ? keep : (preferred ? preferred.id : (options[0]?.id ?? ''));
    q('.council-seats').value = d.council.seats ?? '';
    const rid = resolutionId();
    const rows = rid ? candidateRows(d, rid) : [];
    const list = q('.council-list');
    list.replaceChildren();
    for (const r of rows) {
      const tr = list.insertRow();
      tr.dataset.candidate = r.id;
      const holder = d.register.holders.find((h) => h.id === r.holderId);
      const name = el('input', { type: 'text', value: r.name, className: 'council-name' });
      name.addEventListener('change', () => {
        const res = updateCandidate(ctx.getDossier().council, ctx.getDossier().register, r.id, { name: name.value });
        if (!res.ok) { error(res.error); name.value = r.name; return; }
        error(''); ctx.commit({ ...ctx.getDossier(), council: res.council });
      });
      const vote = el('button', { type: 'button', className: 'council-vote', textContent: 'Voter', disabled: r.status !== 'pending' });
      vote.addEventListener('click', () => error(ctx.openBallot(rid, r.id)));
      const del = el('button', { type: 'button', className: 'council-delete', textContent: 'Supprimer' });
      del.addEventListener('click', () => {
        const dd = ctx.getDossier();
        const res = deleteCandidate(dd.council, dd.ballots, r.id);
        if (!res.ok) { error(res.error); return; }
        error(''); ctx.commit({ ...dd, council: res.council });
      });
      tr.append(el('td', {}, name), el('td', { textContent: holder ? holder.name : 'non lié au registre' }), el('td', { textContent: STATUS[r.status] }), el('td', {}, vote, del));
    }
    renderReview(d, rid, rows);
  }

  function renderReview(d, rid, rows) {
    const voted = rows.filter((r) => r.status !== 'pending');
    const box = q('.council-review');
    box.hidden = voted.length === 0;
    const last = rid ? latestReview(d.ballots, rid) : null;
    const tbody = q('.council-review-rows');
    // Keep what the operator has ticked so far when the view refreshes.
    const pending = new Map([...tbody.rows].map((tr) => [tr.dataset.candidate, {
      ineligible: tr.querySelector('.council-ineligible').checked, elected: tr.querySelector('.council-elected').checked,
    }]));
    tbody.replaceChildren();
    for (const r of voted) {
      const prior = last?.entries.find((e) => e.candidateId === r.id);
      const tr = tbody.insertRow();
      tr.dataset.candidate = r.id;
      tr.append(
        el('td', { textContent: r.name }), el('td', { textContent: STATUS[r.status] }),
        el('td', {}, el('input', { type: 'checkbox', className: 'council-ineligible', checked: pending.get(r.id)?.ineligible ?? (prior ? !prior.eligible : false) })),
        el('td', {}, el('input', { type: 'checkbox', className: 'council-elected', checked: pending.get(r.id)?.elected ?? (prior ? prior.elected : false), disabled: r.status !== 'adopted' })),
      );
    }
    q('.council-last').textContent = last ? `Dernière revue enregistrée à ${last.time} : ${last.noMember ? 'aucun membre désigné' : `${last.entries.filter((e) => e.elected).length} élu(s)`}.` : 'Aucune revue enregistrée.';
  }

  q('.council-add').addEventListener('click', () => {
    const d = ctx.getDossier();
    const input = q('.council-new-name');
    const holderId = q('.council-new-holder').value || null;
    const res = addCandidate(d.council, d.register, { name: input.value, holderId });
    if (!res.ok) { error(res.error); return; }
    error('');
    if (ctx.commit({ ...d, council: res.council })) { input.value = ''; }
  });
  q('.council-seats').addEventListener('change', () => {
    const d = ctx.getDossier();
    const v = q('.council-seats').value.trim();
    const res = setSeats(d.council, v === '' ? null : Number(v));
    if (!res.ok) { error(res.error); return; }
    error(''); ctx.commit({ ...d, council: res.council });
  });
  q('.council-resolution').addEventListener('change', render);
  q('.council-record-review').addEventListener('click', () => {
    const d = ctx.getDossier();
    const rid = resolutionId();
    const ids = (cls) => [...q('.council-review-rows').querySelectorAll(`.${cls}:checked`)].map((i) => i.closest('tr').dataset.candidate);
    const seatsText = q('.council-seats').value.trim();
    const res = recordCouncilReview(d, rid, {
      seats: seatsText === '' ? null : Number(seatsText), electedIds: ids('council-elected'), ineligibleIds: ids('council-ineligible'),
      confirmed: q('.council-confirm').checked, acknowledgeSeats: q('.council-ack-seats').checked, noMember: q('.council-no-member').checked, notes: q('.council-notes').value,
    });
    q('.council-ack-box').hidden = !res.needsAcknowledgment && q('.council-ack-box').hidden;
    if (res.needsAcknowledgment) q('.council-ack-box').hidden = false;
    if (!res.ok) { error(res.error); return; }
    error('');
    if (ctx.commit(res.dossier)) { q('.council-ack-box').hidden = true; q('.council-ack-seats').checked = false; q('.council-confirm').checked = false; q('.council-no-member').checked = false; }
  });

  function refresh() {
    const d = ctx.getDossier();
    const sel = q('.council-new-holder');
    sel.replaceChildren(el('option', { value: '', textContent: '— aucun lien —' }), ...d.register.holders.map((h) => el('option', { value: h.id, textContent: h.name })));
    render();
  }
  refresh();
  return { refresh };
}
