// Ballot dialog and list of recorded ballots. Logic lives in ballots.js and voting.js.
import {
  startDraft, setChoice, setParticipation, setInCollege, confirmCollege, toutPour,
  calculateDraft, recordBallot, markDiscussed, startSecondRound,
} from './ballots.js';
import { passerelleStatus, skipPasserelle, selectForPasserelle } from './passerelle.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const CHOICE_LABELS = { pour: 'Pour', contre: 'Contre', abstention: 'Abstention' };
const OUTCOME_LABELS = {
  adopted: 'Adoptée', rejected: 'Rejetée', 'no-expressed-votes': 'Aucun suffrage exprimé',
};

function calcLines(c, draft) {
  if (!c.valid) return [`Calcul impossible : ${c.errors.map((e) => e.code).join(', ')}.`];
  const lines = [
    `Clé : ${c.key.name} ; collège effectif : ${c.N} copropriétaire(s), T = ${c.T}.`,
    `Votants : ${c.V} ; pour : ${c.p} copropriétaire(s), P = ${c.P} ; contre : C = ${c.C} ; abstentions : ${c.abstentionWeight}.`,
  ];
  if (c.art22.applied) lines.push(`Article 22 : la voix du copropriétaire ${c.art22.holderId} est réduite à ${c.art22.effectiveWeight}.`);
  for (const t of Object.values(c.thresholds)) {
    if (t.lhs !== undefined && t.rhs !== undefined) lines.push(`Seuil ${t.test} : ${t.lhs} ${t.op ?? '='} ${t.rhs} — ${t.met ? 'atteint' : 'non atteint'}.`);
    else lines.push(`Seuil ${t.test} : ${t.met ? 'atteint' : 'non atteint'}.`);
  }
  if (c.status === 'incomplete') lines.push(`${c.unentered.length} choix non saisi(s) (différent d'une abstention).`);
  lines.push(`Résultat provisoire : ${OUTCOME_LABELS[c.outcome] ?? c.outcome}.`);
  if (c.passerelle.eligible) lines.push('Passerelle disponible : un second vote immédiat est possible ; il reste en attente jusqu\'à son enregistrement ou son abandon motivé.');
  if (c.newAssemblyPossible) lines.push('Moins d\'un tiers des voix : une nouvelle assemblée dans les trois mois est possible (article 25-1).');
  if (draft.requiresCollegeConfirmation) lines.push('Collège à confirmer avant enregistrement.');
  return lines;
}

// ctx: { getDossier(), commit(nextDossier) -> bool, providers? }
export function initBallotUi(ctx) {
  let draft = null;
  const panel = $('ballot-panel');

  function close() { draft = null; panel.hidden = true; $('ballot-error').textContent = ''; }
  function setDraft(next) { draft = next; renderPanel(); }

  function renderPanel() {
    panel.hidden = !draft;
    if (!draft) return;
    const res = ctx.getDossier().resolutions.items.find((r) => r.id === draft.resolutionId);
    $('ballot-title').textContent = (res ? res.title : draft.resolutionId) + (draft.round === 2 ? ` — second vote (article ${draft.rule === 'art26-1' ? '26-1' : '25-1'})` : '');
    $('ballot-text').textContent = res ? res.text : '';
    $('ballot-college-box').hidden = !draft.requiresCollegeConfirmation;
    $('ballot-college-confirmed').checked = draft.collegeConfirmed;
    $('ballot-calc').replaceChildren(...calcLines(calculateDraft(draft), draft).map((t) => el('li', { textContent: t })));
    const table = $('ballot-table');
    table.replaceChildren();
    const head = table.createTHead().insertRow();
    for (const t of ['Copropriétaire', 'Poids', 'Dans le collège', 'Participe', 'Origine', 'Choix']) head.append(el('th', { textContent: t }));
    const body = table.createTBody();
    for (const e of draft.entries) {
      const tr = body.insertRow();
      tr.dataset.holder = e.holderId;
      const college = el('input', { type: 'checkbox', checked: e.inCollege, className: 'ballot-college' });
      college.addEventListener('change', () => setDraft(setInCollege(draft, e.holderId, college.checked)));
      const part = el('input', { type: 'checkbox', checked: e.participating, className: 'ballot-participates' });
      part.addEventListener('change', () => setDraft(setParticipation(draft, e.holderId, part.checked)));
      const sel = el('select', { className: 'ballot-choice', disabled: !e.participating });
      sel.append(el('option', { value: '', textContent: '— non saisi —' }));
      for (const [v, label] of Object.entries(CHOICE_LABELS)) sel.append(el('option', { value: v, textContent: label }));
      sel.value = e.choice ?? '';
      sel.addEventListener('change', () => setDraft(setChoice(draft, e.holderId, sel.value || null)));
      tr.append(
        el('td', { textContent: e.name }), el('td', { textContent: String(e.weight) }),
        el('td', {}, college), el('td', {}, part),
        el('td', { textContent: e.reason + (e.overridden ? ' (modifié)' : '') }), el('td', {}, sel),
      );
    }
  }

  function renderList() {
    const d = ctx.getDossier();
    const list = $('ballots-list');
    list.replaceChildren();
    $('ballots-empty').hidden = d.resolutions.items.length > 0;
    const status = passerelleStatus(d);
    for (const r of d.resolutions.items) {
      const recorded = d.ballots.items.filter((b) => b.resolutionId === r.id);
      const li = el('li', { className: 'ballot-row' });
      li.dataset.resolution = r.id;
      li.append(el('strong', { textContent: r.title || r.id }), ' ');
      if (r.rule === 'information') {
        const done = recorded.length > 0;
        const btn = el('button', { type: 'button', className: 'info-discuss', textContent: done ? 'Discuté' : 'Marquer comme discuté', disabled: done });
        btn.addEventListener('click', () => {
          const res = markDiscussed(ctx.getDossier(), r.id);
          if (!res.ok) { $('ballots-error').textContent = res.error; return; }
          $('ballots-error').textContent = '';
          ctx.commit(res.dossier); renderList();
        });
        li.append(btn);
      } else {
        const btn = el('button', { type: 'button', className: 'ballot-open', textContent: 'Ouvrir le vote' });
        btn.addEventListener('click', () => {
          const s = startDraft(ctx.getDossier(), r.id, ctx.providers ? { providers: ctx.providers } : undefined);
          if (!s.ok) { $('ballots-error').textContent = s.error; return; }
          $('ballots-error').textContent = '';
          setDraft(s.draft);
        });
        li.append(btn);
      }
      for (const b of recorded) {
        if (b.kind === 'ballot') li.append(el('span', { className: 'ballot-recorded', textContent: ` ${b.time}${b.round === 2 ? ' (second vote)' : ''} — ${OUTCOME_LABELS[b.outcome] ?? b.outcome} (P = ${b.calculation.P}, C = ${b.calculation.C}, T = ${b.calculation.T})` }));
        else li.append(el('span', { className: 'ballot-recorded', textContent: ` ${b.time} — discuté` }));
      }
      const entry = status.find((e) => e.resolutionId === r.id);
      if (entry) li.append(passerelleControls(r, entry));
      if (status.newAssemblyFlags.some((f) => f.resolutionId === r.id)) {
        li.append(el('p', { className: 'ballot-new-assembly', textContent: 'Moins d\'un tiers des voix : pour des travaux de l\'article 25 f, une nouvelle assemblée convoquée dans les trois mois peut statuer à l\'article 24 (article 25-1, alinéa 2).' }));
      }
      list.append(li);
    }
  }

  const PASSERELLE_STATES = {
    ready: 'Second vote en attente.',
    blocked: 'Second vote en attente : enregistrez d\'abord le premier vote de tous les candidats concurrents.',
    'needs-selection': 'Plusieurs candidats peuvent passer au second vote : sélectionnez-en un.',
    done: 'Second vote enregistré.',
  };

  function passerelleControls(r, entry) {
    const box = el('div', { className: 'ballot-passerelle' });
    box.dataset.state = entry.state;
    if (entry.state === 'skipped') {
      box.append(el('span', { className: 'passerelle-state', textContent: `Second vote écarté : ${entry.skipReason}` }));
      return box;
    }
    box.append(el('span', { className: 'passerelle-state', textContent: PASSERELLE_STATES[entry.state] }));
    if (entry.state === 'done') return box;
    const reason = el('input', { type: 'text', className: 'passerelle-reason', placeholder: 'Motif', ariaLabel: 'Motif' });
    const act = (cls, label, fn) => {
      const b = el('button', { type: 'button', className: cls, textContent: label });
      b.addEventListener('click', () => {
        const res = fn();
        if (!res.ok) { $('ballots-error').textContent = res.error; return; }
        $('ballots-error').textContent = '';
        if (res.dossier) { if (ctx.commit(res.dossier)) renderList(); } else setDraft(res.draft);
      });
      return b;
    };
    if (entry.state === 'ready') {
      box.append(act('passerelle-open', 'Ouvrir le second vote', () => startSecondRound(ctx.getDossier(), r.id, ctx.providers ? { providers: ctx.providers } : undefined)));
    }
    if (entry.state === 'needs-selection') {
      box.append(act('passerelle-select', 'Sélectionner ce candidat', () => selectForPasserelle(ctx.getDossier(), r.id, reason.value)));
    }
    box.append(reason, act('passerelle-skip', 'Écarter le second vote', () => skipPasserelle(ctx.getDossier(), r.id, reason.value)));
    return box;
  }

  $('ballot-tout-pour').addEventListener('click', () => draft && setDraft(toutPour(draft)));
  $('ballot-college-confirmed').addEventListener('change', (ev) => {
    if (!draft) return;
    setDraft(ev.target.checked ? confirmCollege(draft) : { ...draft, collegeConfirmed: false });
  });
  $('ballot-cancel').addEventListener('click', close);
  $('ballot-record').addEventListener('click', () => {
    if (!draft) return;
    const res = recordBallot(ctx.getDossier(), draft);
    if (!res.ok) { $('ballot-error').textContent = res.error; return; }
    if (ctx.commit(res.dossier)) { close(); renderList(); }
  });
  renderList();
  return { refresh() { close(); renderList(); }, refreshList: renderList };
}
