// Opening attendance panel. Logic lives in attendance.js.
import { initAttendanceEventsUi } from './attendance-events-ui.js';
import { setEntry, setBlankProxyAllocator, mandateWarnings, acknowledgeWarning, openingTotals } from './attendance.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const STATUS_LABELS = { present: 'Présent', absent: 'Absent', represented: 'Représenté' };
const FLAG_HELP = {
  ineligible: "Art. 22 de la loi de 1965 : le syndic, son conjoint, partenaire de PACS ou concubin, leurs ascendants et descendants, ses préposés et leurs proches de même nature ne peuvent recevoir de mandat. Rappel seulement : le mandat reste compté.",
  subdelegated: 'Le mandataire a transmis le mandat à une autre personne. Vérifiez que le mandat ne l\'interdit pas. Rappel seulement.',
  unusual: 'Autre point à vérifier plus tard (libellé, signature manquante…). Rappel seulement.',
};
const FLAG_LABELS = { ineligible: 'Mandataire inéligible', subdelegated: 'Substitution', unusual: 'Mandat inhabituel' };

// ctx: { getDossier(), commit(nextDossier) -> bool }
export function initAttendanceUi(ctx) {
  const save = (attendance) => { const ok = ctx.commit({ ...ctx.getDossier(), attendance }); render(); return ok; };

  const fresh = (id) => ctx.getDossier().attendance.entries[id];

  function proxyCell(h, entry, dossier) {
    const cell = el('td');
    if (!entry || entry.status !== 'represented') return cell;
    const p = entry.proxy;
    const sel = el('select', { className: 'att-proxy' });
    sel.append(el('option', { value: '', textContent: '— mandataire —' }), el('option', { value: 'external', textContent: 'Personne extérieure' }));
    for (const o of dossier.register.holders) if (o.id !== h.id) sel.append(el('option', { value: o.id, textContent: o.name }));
    sel.value = p ? (p.type === 'external' ? 'external' : p.holderId) : '';
    const build = (value, name) => (value === 'external' ? { type: 'external', name } : value ? { type: 'holder', holderId: value } : null);
    sel.addEventListener('change', () => save(setEntry(ctx.getDossier().attendance, h.id, { ...fresh(h.id), proxy: build(sel.value, '') })));
    cell.append(sel);
    if (p && p.type === 'external') {
      const name = el('input', { type: 'text', className: 'att-external', value: p.name, placeholder: 'Nom du mandataire' });
      name.addEventListener('change', () => save(setEntry(ctx.getDossier().attendance, h.id, { ...fresh(h.id), proxy: build('external', name.value) })));
      cell.append(name);
    }
    for (const f of Object.keys(FLAG_LABELS)) {
      const cb = el('input', { type: 'checkbox', checked: entry.flags[f], className: `att-flag-${f}` });
      cb.addEventListener('change', () => save(setEntry(ctx.getDossier().attendance, h.id, { ...fresh(h.id), flags: { ...fresh(h.id).flags, [f]: cb.checked } })));
      cell.append(el('label', { title: FLAG_HELP[f] }, cb, ' ' + FLAG_LABELS[f]));
    }
    return cell;
  }

  const eventsUi = initAttendanceEventsUi({ container: $('attendance-events'), getDossier: ctx.getDossier, commit: (next) => { const ok = ctx.commit(next); render(); return ok; } });

  function render() {
    const d = ctx.getDossier();
    const reg = d.register;
    const att = d.attendance;
    const table = $('attendance-table');
    table.replaceChildren();
    $('attendance-empty').hidden = reg.holders.length > 0;
    $('attendance-body').hidden = reg.holders.length === 0;
    $('attendance-allocator').value = att.blankProxyAllocator;
    if (!reg.holders.length) return;
    eventsUi.refresh();
    const head = table.createTHead().insertRow();
    for (const t of ['Copropriétaire', ...reg.keys, 'Présence', 'Mandataire']) head.append(el('th', { textContent: t }));
    const body = table.createTBody();
    for (const h of reg.holders) {
      const entry = att.entries[h.id];
      const tr = body.insertRow();
      tr.dataset.holder = h.id;
      tr.append(el('td', { textContent: h.name }), ...reg.keys.map((k) => el('td', { textContent: String(h.weights[k]) })));
      const sel = el('select', { className: 'att-status' });
      for (const [v, label] of Object.entries(STATUS_LABELS)) sel.append(el('option', { value: v, textContent: label }));
      sel.value = entry ? entry.status : 'absent';
      sel.addEventListener('change', () => save(setEntry(ctx.getDossier().attendance, h.id, { status: sel.value, proxy: null, flags: fresh(h.id)?.flags })));
      tr.append(el('td', {}, sel), proxyCell(h, entry, d));
    }
    const t = openingTotals(att, reg);
    const line = (label, b) => `${label} : ${b.count} copropriétaire(s) ; ` + reg.keys.map((k) => `${k} ${b.weights[k]}`).join(' ; ');
    const totals = $('attendance-totals');
    totals.replaceChildren(...[
      line('Présents', t.present), line('Représentés', t.represented), line('Absents', t.absent),
      line('Participants à l\'ouverture', t.participating), line('Total', t.total),
    ].map((s) => el('li', { textContent: s })));
    const ws = $('attendance-warnings');
    ws.replaceChildren();
    for (const w of mandateWarnings(att, reg)) {
      const li = el('li', { className: w.acknowledged ? 'att-warning acknowledged' : 'att-warning' });
      li.append(el('span', { textContent: w.message + ' ' }));
      const expl = el('input', { type: 'text', className: 'att-explanation', value: w.explanation, placeholder: 'Explication' });
      const disp = el('select', { className: 'att-disposition' });
      disp.append(el('option', { value: 'retained', textContent: 'Maintenu' }), el('option', { value: 'set-aside', textContent: 'Écarté' }));
      disp.value = w.disposition || 'retained';
      const btn = el('button', { type: 'button', className: 'att-ack', textContent: w.acknowledged ? 'Mettre à jour' : 'Confirmer' });
      btn.addEventListener('click', () => {
        const r = acknowledgeWarning(ctx.getDossier().attendance, w.key, { disposition: disp.value, explanation: expl.value });
        if (!r.ok) { expl.setCustomValidity(r.error); expl.reportValidity(); expl.setCustomValidity(''); return; }
        save(r.attendance);
      });
      li.append(disp, expl, btn);
      ws.append(li);
    }
  }

  $('attendance-allocator').addEventListener('change', (ev) => {
    save(setBlankProxyAllocator(ctx.getDossier().attendance, ev.target.value));
  });
  render();
  return { refresh: render };
}
