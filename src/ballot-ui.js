// Vote dialog (modal) and the vote summary shown in each resolution card. Logic lives in ballots.js and voting.js.
import { bindFrDateTime } from './datetime-input.js';
import {
  startDraft, setChoice, setParticipation, setInCollege, confirmCollege, toutPour,
  calculateDraft, recordBallot, markDiscussed, startSecondRound, startRevote, setDraftTime, timeNudge, editRecordedTime,
} from './ballots.js';
import { votingArticleOf } from './rules.js';
import { numberResolutions } from './resolutions.js';
import { createDialog } from './dialog.js';
import { summarize } from './pv.js';
import { cardVoteLines, nf } from './vote-wording.js';
import { ballotBadges } from './resolution-status.js';
import { clock } from './util.js';
import { passerelleStatus, skipPasserelle, selectForPasserelle, firstRoundOf } from './passerelle.js';
import {
  correctBallot, overrideOutcome, clearOverride, recordLinkedBallot, recordNoDecision,
} from './corrections.js';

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
    `Clé : ${c.key.name} ; collège effectif : ${nf(c.N)} copropriétaire(s), T = ${nf(c.T)}.`,
    `Votants : ${nf(c.V)} ; pour : ${nf(c.p)} copropriétaire(s), P = ${nf(c.P)} ; contre : C = ${nf(c.C)} ; abstentions : ${nf(c.abstentionWeight)}.`,
  ];
  if (c.art22.applied) lines.push(`Article 22 : la voix du copropriétaire ${c.art22.holderId} est réduite à ${nf(c.art22.effectiveWeight)}.`);
  for (const t of Object.values(c.thresholds)) {
    if (t.lhs !== undefined && t.rhs !== undefined) lines.push(`Seuil ${t.test} : ${nf(t.lhs)} ${t.op ?? '='} ${nf(t.rhs)} — ${t.met ? 'atteint' : 'non atteint'}.`);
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
  let linking = null; // { ballotId } while the dialog records a ballot linked to an earlier one
  let mode = null; // what the open dialog shows: 'vote' | 'manage' | 'info'
  let currentResolution = null; // resolution the dialog was opened for (focus goes back to its card)
  const panel = $('ballot-panel');
  const manageBox = el('div', { id: 'manage-panel', hidden: true });
  const infoBox = el('div', { id: 'info-panel', hidden: true });
  const replaceBox = el('div', { id: 'replace-panel', hidden: true });
  // Escape closes the dialog but keeps the draft (in memory and in dossier.ballotDraft).
  const dialog = createDialog({
    id: 'vote-dialog',
    onClose: () => { $('ballot-cancel-confirm').hidden = true; focusCard(); },
  });
  dialog.body.append(panel, manageBox, infoBox, replaceBox);

  function focusCard() {
    const row = document.querySelector(`.ballot-row[data-resolution="${currentResolution}"]`);
    (row?.querySelector('.ballot-open, .ballot-manage-open, .info-discuss, button:not([disabled])'))?.focus();
  }
  function titleFor(rid, suffix = '') {
    const d = ctx.getDossier();
    const r = d.resolutions.items.find((x) => x.id === rid);
    const label = numberResolutions(d.resolutions).find((n) => n.id === rid)?.label;
    return `${label ? `Résolution ${label} — ` : ''}${r ? (r.title || r.id) : rid}${suffix}`;
  }
  function showMode(next, rid, title) {
    mode = next; currentResolution = rid;
    panel.hidden = next !== 'vote'; manageBox.hidden = next !== 'manage'; infoBox.hidden = next !== 'info'; replaceBox.hidden = next !== 'replace';
    dialog.open(title);
    dialog.setTitle(title);
  }

  // The dialog state is part of the dossier (ballotDraft), so a reload does not lose entered choices.
  function saveDraft() {
    const next = draft ? { draft, linking: linking ? { ballotId: linking.ballotId } : null } : null;
    if (next || ctx.getDossier().ballotDraft) ctx.commit({ ...ctx.getDossier(), ballotDraft: next });
  }
  function clearDraft() { draft = null; linking = null; $('ballot-error').textContent = ''; }
  // Annuler: discards the draft. Recording uses clearDraft + closing itself.
  function discard() { clearDraft(); dialog.close(); saveDraft(); }
  // A draft that has no time yet (a vote that just opened) is prefilled with the current time.
  function setDraft(next) { draft = next.time === undefined ? setDraftTime(next, clock(new Date())) : next; renderPanel(); saveDraft(); }
  function loadSaved() {
    const saved = ctx.getDossier().ballotDraft;
    clearDraft();
    if (saved) { draft = saved.draft; linking = saved.linking ? { ballotId: saved.linking.ballotId, reason: '' } : null; }
    return saved;
  }
  // reopen: true on page load (the dialog reopens on the resolution being voted), false on later refreshes.
  function restore(reopen) {
    const wasVoting = dialog.isOpen() && mode === 'vote';
    const saved = loadSaved();
    if (saved && (reopen || wasVoting)) renderPanel();
    else if (wasVoting) dialog.close();
  }
  // A kept draft with entered choices for another vote must not be dropped silently.
  function conflictingDraft(resolutionId, candidateId, round) {
    const dr = ctx.getDossier().ballotDraft?.draft;
    if (!dr || !dr.entries.some((e) => e.choice)) return null;
    if (dr.resolutionId === resolutionId && (dr.candidateId ?? null) === (candidateId ?? null) && (dr.round ?? 1) === round) return null;
    return dr;
  }
  // Asks inline, in the dialog; proceed() opens the new vote, the other button reopens the kept draft.
  function confirmReplace(kept, targetId, proceed) {
    replaceBox.replaceChildren(
      el('p', { className: 'replace-text', textContent: `Un vote en cours sur « ${titleFor(kept.resolutionId)} » sera abandonné.` }),
      el('button', { type: 'button', id: 'replace-go', textContent: 'Abandonner et ouvrir ce vote', onclick: () => { clearDraft(); proceed(); } }),
      el('button', { type: 'button', id: 'replace-resume', textContent: 'Reprendre le vote en cours', onclick: () => { loadSaved(); renderPanel(); } }));
    showMode('replace', targetId, titleFor(targetId));
  }
  // Reopens a kept draft when it is for the same vote. Returns true when it did.
  function resume(resolutionId, candidateId, round) {
    const saved = ctx.getDossier().ballotDraft;
    const dr = saved?.draft;
    if (!dr || dr.resolutionId !== resolutionId || (dr.candidateId ?? null) !== (candidateId ?? null) || (dr.round ?? 1) !== round) return false;
    loadSaved();
    renderPanel();
    return true;
  }

  function renderLinkBox() {
    let box = $('ballot-link-box');
    if (!box) {
      box = el('div', { id: 'ballot-link-box' },
        el('p', {}, el('label', {}, 'Motif du nouveau scrutin : ', el('input', { id: 'ballot-link-reason', type: 'text', size: 40 }))),
        el('p', {}, 'Résultat retenu : ',
          el('label', {}, el('input', { type: 'radio', name: 'ballot-operative', value: 'new' }), ' le nouveau scrutin '),
          el('label', {}, el('input', { type: 'radio', name: 'ballot-operative', value: 'earlier' }), ' le scrutin précédent')));
      $('ballot-record').before(box);
    }
    box.hidden = !linking;
    if (linking && linking.reason !== undefined) { $('ballot-link-reason').value = linking.reason; linking.reason = undefined; }
  }

  function showNudge(box, time) {
    const msg = timeNudge(time, ctx.getDossier().meeting);
    box.textContent = msg; box.hidden = !msg;
  }

  function renderPanel() {
    if (!draft) return;
    renderLinkBox();
    const res = ctx.getDossier().resolutions.items.find((r) => r.id === draft.resolutionId);
    showMode('vote', draft.resolutionId, titleFor(draft.resolutionId, (draft.candidateName ? ` — candidat : ${draft.candidateName}` : '') + (draft.round === 2 ? ` — second vote (article ${votingArticleOf(draft.rule) === '26-1' ? '26-1' : '25-1'})` : '')));
    $('ballot-text').textContent = res ? res.text : '';
    $('ballot-draft-nudge').hidden = !(res && res.completion === 'draft');
    $('ballot-time').value = draft.time ?? '';
    showNudge($('ballot-time-nudge'), draft.time);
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
        el('td', { textContent: e.name }), el('td', { textContent: nf(e.weight), className: 'num' }),
        el('td', {}, college), el('td', {}, part),
        el('td', { textContent: e.reason + (e.overridden ? ' (modifié)' : '') }), el('td', {}, sel),
      );
    }
  }

  // ---- Corrections, override, linked ballot and no-decision tools (logic in corrections.js)
  function run(result, errorBox) {
    if (!result.ok) { errorBox.textContent = result.error; return false; }
    errorBox.textContent = '';
    if (ctx.commit(result.dossier)) { renderManage(); return true; }
    return false;
  }

  function ballotTools(b) {
    const box = el('details', { className: 'ballot-tools' });
    box.dataset.ballot = b.id;
    box.append(el('summary', { textContent: 'Corriger, forcer ou revoter' }));
    const error = el('p', { className: 'tool-error', role: 'alert' });
    const reason = el('input', { type: 'text', className: 'tool-reason', placeholder: 'Motif (obligatoire)', size: 40 });
    // Correction of choices
    const selects = new Map();
    const corr = el('div', { className: 'tool-correct' }, el('strong', { textContent: 'Correction de saisie ' }));
    for (const e of b.entries.filter((x) => x.participating)) {
      const sel = el('select', { className: 'tool-choice' });
      sel.dataset.holder = e.holderId;
      for (const [v, label] of Object.entries(CHOICE_LABELS)) sel.append(el('option', { value: v, textContent: label }));
      sel.value = e.choice;
      selects.set(e.holderId, sel);
      corr.append(el('label', {}, `${e.name} `, sel), ' ');
    }
    const correct = el('button', { type: 'button', className: 'tool-correct-go', textContent: 'Enregistrer la correction' });
    const ack = el('input', { type: 'checkbox', className: 'tool-correct-ack' });
    const ackLabel = el('label', { className: 'tool-correct-ack-box', hidden: true }, ack, ' Je confirme : un second vote suit ce scrutin et la correction peut le rendre caduc.');
    correct.addEventListener('click', () => {
      const choices = {};
      for (const [id, sel] of selects) choices[id] = sel.value;
      const res = correctBallot(ctx.getDossier(), b.id, { choices, reason: reason.value }, { acknowledgeSecondRound: ack.checked });
      if (res.needsAcknowledgement) ackLabel.hidden = false;
      run(res, error);
    });
    corr.append(correct, ackLabel);
    // Override
    const forced = el('button', { type: 'button', className: 'tool-override-go', textContent: b.adopted ? 'Forcer le rejet' : 'Forcer l\'adoption' });
    forced.addEventListener('click', () => run(overrideOutcome(ctx.getDossier(), b.id, { adopted: !b.adopted, reason: reason.value }), error));
    box.append(error, el('label', {}, 'Motif : ', reason), corr, forced);
    if (b.override) {
      const undo = el('button', { type: 'button', className: 'tool-override-clear', textContent: 'Annuler le résultat forcé' });
      undo.addEventListener('click', () => run(clearOverride(ctx.getDossier(), b.id), error));
      box.append(undo, el('p', { className: 'override-reason', textContent: `Résultat forcé (calcul : ${b.override.calculatedAdopted ? 'adoptée' : 'rejetée'}) : ${b.override.reason}` }));
    }
    // Linked new ballot
    const relink = el('button', { type: 'button', className: 'tool-relink', textContent: 'Revoter (nouveau scrutin lié)' });
    relink.addEventListener('click', () => {
      const s = startRevote(ctx.getDossier(), b.id, ctx.providers ? { providers: ctx.providers } : undefined);
      if (!s.ok) { error.textContent = s.error; return; }
      linking = { ballotId: b.id, reason: reason.value };
      setDraft(s.draft);
    });
    box.append(relink);
    if (b.linkedTo) box.append(el('p', { textContent: `Scrutin lié au ${b.linkedTo} : ${b.linkReason}` }));
    if (b.revisions?.length) {
      const hist = el('ol', { className: 'ballot-history' });
      for (const r of b.revisions) hist.append(el('li', { textContent: `Version précédente (corrigée le ${r.correctedAt.slice(0, 16).replace('T', ' ')}, motif : ${r.reason}) : P = ${nf(r.calculation.P)}, C = ${nf(r.calculation.C)}, ${r.adopted ? 'adoptée' : 'rejetée'}` }));
      box.append(el('p', { textContent: 'Historique des corrections' }), hist);
    }
    return box;
  }

  // Corrects the displayed time of a recorded item; counts are untouched.
  function timeEditor(b) {
    const input = bindFrDateTime(el('input', { className: 'recorded-time' }), 'time');
    input.value = b.time;
    const error = el('span', { className: 'tool-error', role: 'alert' });
    const nudge = el('span', { className: 'time-nudge', hidden: true });
    const show = () => { const m = timeNudge(input.value, ctx.getDossier().meeting); nudge.textContent = m; nudge.hidden = !m; };
    input.addEventListener('input', show);
    show();
    const go = el('button', { type: 'button', className: 'recorded-time-go', textContent: 'Corriger l\'heure', onclick: () => run(editRecordedTime(ctx.getDossier(), b.id, input.value), error) });
    const p = el('p', { className: 'time-editor' }, el('label', {}, 'Heure du vote : ', input), ' ', go, ' ', nudge, error);
    p.dataset.ballot = b.id;
    return p;
  }

  function noDecisionTool(r, recorded) {
    const box = el('details', { className: 'nodecision-tools' });
    box.dataset.resolution = r.id;
    box.append(el('summary', { textContent: 'Sans décision (retirée, reportée)' }));
    const error = el('p', { className: 'tool-error', role: 'alert' });
    const reason = el('input', { type: 'text', className: 'nodecision-reason', placeholder: 'Motif (obligatoire)', size: 40 });
    const ballots = recorded.filter((b) => b.kind === 'ballot');
    const first = el('select', { className: 'nodecision-first' });
    first.append(el('option', { value: '', textContent: 'Aucun tour n\'a eu lieu' }));
    for (const b of ballots) first.append(el('option', { value: b.id, textContent: `Tour de ${b.time} (${b.id})` }));
    const go = el('button', { type: 'button', className: 'nodecision-go', textContent: 'Enregistrer « sans décision »' });
    go.addEventListener('click', () => run(recordNoDecision(ctx.getDossier(), r.id, { reason: reason.value, firstRoundId: first.value || null }), error));
    box.append(error, el('label', {}, 'Motif : ', reason), el('label', {}, ' Tour tenu : ', first), go);
    return box;
  }

  // Opens the vote picker. When an operative ballot exists for this round (and candidate), it is a revote:
  // the picker is prefilled with the earlier choices and the result is recorded as a linked ballot.
  // A draft kept after Escape for the same vote is reopened as it was.
  function openFor(resolutionId, candidateId, force = false) {
    if (resume(resolutionId, candidateId, 1)) return '';
    const kept = force ? null : conflictingDraft(resolutionId, candidateId, 1);
    if (kept) { confirmReplace(kept, resolutionId, () => openFor(resolutionId, candidateId, true)); return ''; }
    const d = ctx.getDossier();
    const options = ctx.providers ? { providers: ctx.providers } : undefined;
    const earlier = firstRoundOf(d.ballots, resolutionId, candidateId);
    const s = earlier ? startRevote(d, earlier.id, options) : startDraft(d, resolutionId, { ...(options ?? {}), ...(candidateId ? { candidateId } : {}) });
    if (!s.ok) return s.error;
    linking = earlier ? { ballotId: earlier.id, reason: '' } : null;
    setDraft(s.draft);
    return '';
  }

  // Dialog for corrections, forced outcome, linked revote and « sans décision » of one resolution.
  function renderManage() {
    if (mode !== 'manage') return;
    const d = ctx.getDossier();
    const r = d.resolutions.items.find((x) => x.id === currentResolution);
    manageBox.replaceChildren();
    if (!r) return;
    const recorded = d.ballots.items.filter((b) => b.resolutionId === r.id);
    manageBox.dataset.resolution = r.id;
    for (const b of recorded) {
      if (b.kind !== 'ballot') continue;
      manageBox.append(el('p', { className: 'ballot-recorded', textContent: ballotText(b) }), timeEditor(b), ballotTools(b));
    }
    for (const b of recorded.filter((x) => x.kind === 'information')) manageBox.append(timeEditor(b));
    if (!recorded.some((b) => b.kind === 'no-decision')) manageBox.append(noDecisionTool(r, recorded));
    manageBox.append(el('p', {}, el('button', { type: 'button', className: 'manage-close', textContent: 'Fermer', onclick: () => dialog.close() })));
  }
  function openManage(r) { mode = 'manage'; currentResolution = r.id; renderManage(); showMode('manage', r.id, titleFor(r.id, ' — scrutins')); }

  // « Marquer comme traité » for an information point.
  function openInfo(r) {
    const infoTime = bindFrDateTime(el('input', { id: 'info-time', className: 'vote-time' }), 'time');
    infoTime.value = clock(new Date());
    infoTime.addEventListener('input', (ev) => showNudge($('info-time-nudge'), ev.target.value));
    infoBox.replaceChildren(
      el('p', { className: 'info-text', textContent: r.text }),
      el('p', { textContent: 'Marquer ce point d\'information comme traité ?' }),
      el('p', {}, el('label', {}, 'Heure du vote : ', infoTime), ' ', el('span', { id: 'info-time-nudge', className: 'time-nudge', hidden: true })),
      el('p', { id: 'info-error', role: 'alert', className: 'tool-error' }),
      el('button', { type: 'button', id: 'info-confirm', textContent: 'Marquer comme traité', onclick: () => {
        const res = markDiscussed(ctx.getDossier(), r.id, { time: $('info-time').value });
        if (!res.ok) { $('info-error').textContent = res.error; return; }
        if (ctx.commit(res.dossier)) dialog.close();
      } }),
      el('button', { type: 'button', id: 'info-cancel', textContent: 'Annuler', onclick: () => dialog.close() }));
    showNudge($('info-time-nudge'), $('info-time').value);
    showMode('info', r.id, titleFor(r.id));
  }

  function ballotText(b) {
    const outcome = b.adopted ? 'Adoptée' : (OUTCOME_LABELS[b.outcome] === 'Adoptée' ? 'Rejetée' : OUTCOME_LABELS[b.outcome] ?? b.outcome);
    return `${b.time}${b.candidateName ? ` — ${b.candidateName}` : ''}${b.round === 2 ? ' (second vote)' : ''} — ${outcome} (P = ${nf(b.calculation.P)}, C = ${nf(b.calculation.C)}, T = ${nf(b.calculation.T)})`;
  }

  // Fills the vote area of one resolution card: vote button, recorded results, passerelle controls.
  function renderSlot(r, row) {
    const d = ctx.getDossier();
    const status = passerelleStatus(d);
    const recorded = d.ballots.items.filter((b) => b.resolutionId === r.id);
    row.className = 'ballot-row';
    row.dataset.resolution = r.id;
    row.replaceChildren();
    const error = el('p', { className: 'ballot-card-error', role: 'alert' });
    const buttons = el('p', {});
    row.append(buttons);
    if (r.rule === 'information') {
      const done = recorded.length > 0;
      const btn = el('button', { type: 'button', className: 'info-discuss', textContent: done ? 'Traité' : 'Marquer comme traité', disabled: done });
      btn.addEventListener('click', () => openInfo(r));
      buttons.append(btn);
    } else {
      if (r.kind === 'council') {
        // The council panel of the card replaces the single « Voter » control.
      } else {
        const revote = firstRoundOf(d.ballots, r.id, null) !== null;
        const btn = el('button', { type: 'button', className: 'ballot-open', textContent: revote ? 'Revoter' : 'Voter' });
        btn.addEventListener('click', () => { const e = openFor(r.id, null); error.textContent = e; });
        buttons.append(btn, ' ');
      }
      buttons.append(el('button', { type: 'button', className: 'ballot-manage-open', textContent: 'Corriger, forcer, sans décision…', onclick: () => openManage(r) }));
    }
    for (const b of recorded) {
      if (b.kind === 'council-review') row.append(el('span', { className: 'ballot-recorded', textContent: ` ${b.time} — revue des sièges (${b.entries.filter((e) => e.elected).length} élu(s))` }));
      else if (b.kind === 'ballot') {
        const line = el('span', { className: 'ballot-recorded' });
        // Outcome badges first (operative ballots only), then the recorded line and the figures.
        if (b.operative !== false) {
          for (const x of ballotBadges(b)) line.append(el('span', { className: `badge badge-${x.tone} ballot-badge ballot-badge-${x.id}`, textContent: x.label }), ' ');
        }
        line.append(` ${ballotText(b)}`);
        if (b.override) line.append(el('span', { className: 'override-flag', textContent: ' [Résultat forcé]' }));
        if (r.completion === 'dismissed') { row.classList.add('ballot-dismissed'); line.append(el('span', { className: 'ballot-dismissed-flag', textContent: ' [scrutin écarté]' })); }
        if (b.operative === false) line.append(el('span', { className: 'not-operative', textContent: ' [non retenu]' }));
        row.append(line);
        // Result wording under operative ballots only, from the recorded snapshot.
        if (b.operative !== false) {
          const box = el('span', { className: 'ballot-result' });
          // Same wording as before; the label before the colon is a separate cell so the figures align.
          for (const l of cardVoteLines(summarize(b))) {
            const at = l.text.indexOf(' : ');
            box.append(el('span', { className: `ballot-result-line ballot-result-${l.key}` },
              el('span', { className: 'ballot-result-label', textContent: l.text.slice(0, at + 2) }), ' ',
              el('span', { className: 'ballot-result-figures', textContent: l.text.slice(at + 3) })));
          }
          row.append(box);
        }
      } else if (b.kind === 'no-decision') {
        row.append(el('span', { className: 'ballot-recorded no-decision', textContent: ` ${b.time} — sans décision : ${b.reason}` }));
      } else row.append(el('span', { className: 'ballot-recorded', textContent: ` ${b.time} — discuté` }));
    }
    for (const entry of status.filter((e) => e.resolutionId === r.id)) row.append(passerelleControls(r, entry, d, error));
    if (status.newAssemblyFlags.some((f) => f.resolutionId === r.id)) {
      row.append(el('p', { className: 'ballot-new-assembly', textContent: 'Moins d\'un tiers des voix : pour des travaux de l\'article 25 f, une nouvelle assemblée convoquée dans les trois mois peut statuer à l\'article 24 (article 25-1, alinéa 2).' }));
    }
    row.append(error);
  }

  function deferIfKept(rid, candidateId) {
    const kept = conflictingDraft(rid, candidateId, 2);
    if (!kept) return null;
    confirmReplace(kept, rid, () => {
      const res = startSecondRound(ctx.getDossier(), rid, { candidateId, ...(ctx.providers ? { providers: ctx.providers } : {}) });
      if (res.ok) setDraft(res.draft);
    });
    return { deferred: true };
  }

  const PASSERELLE_STATES = {
    ready: 'Second vote en attente.',
    blocked: 'Second vote en attente : enregistrez d\'abord le premier vote de tous les candidats concurrents.',
    'needs-selection': 'Plusieurs candidats peuvent passer au second vote : sélectionnez-en un.',
    done: 'Second vote enregistré.',
  };

  function passerelleControls(r, entry, d, cardError) {
    const box = el('div', { className: 'ballot-passerelle' });
    box.dataset.state = entry.state;
    const candidateId = entry.candidateId ?? null;
    if (candidateId) {
      box.dataset.candidate = candidateId;
      box.append(el('strong', { textContent: `${d.council?.candidates.find((c) => c.id === candidateId)?.name ?? candidateId} : ` }));
    }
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
        if (res.deferred) return;
        if (!res.ok) { cardError.textContent = res.error; return; }
        cardError.textContent = '';
        if (res.dossier) ctx.commit(res.dossier); else setDraft(res.draft);
      });
      return b;
    };
    if (entry.state === 'ready') {
      box.append(act('passerelle-open', 'Second vote', () => (resume(r.id, candidateId, 2) ? { ok: true, draft } : deferIfKept(r.id, candidateId) ?? startSecondRound(ctx.getDossier(), r.id, { candidateId, ...(ctx.providers ? { providers: ctx.providers } : {}) }))));
    }
    if (entry.state === 'needs-selection') {
      box.append(act('passerelle-select', 'Sélectionner ce candidat', () => selectForPasserelle(ctx.getDossier(), r.id, reason.value)));
    }
    box.append(reason, act('passerelle-skip btn-danger', 'Écarter le second vote', () => skipPasserelle(ctx.getDossier(), r.id, reason.value, { candidateId })));
    return box;
  }

  $('ballot-time').addEventListener('input', (ev) => {
    if (!draft) return;
    draft = setDraftTime(draft, ev.target.value);
    showNudge($('ballot-time-nudge'), draft.time);
    saveDraft();
  });
  $('ballot-tout-pour').addEventListener('click', () => draft && setDraft(toutPour(draft)));
  $('ballot-college-confirmed').addEventListener('change', (ev) => {
    if (!draft) return;
    setDraft(ev.target.checked ? confirmCollege(draft) : { ...draft, collegeConfirmed: false });
  });
  // Annuler: discards the draft, after a confirmation when choices were entered.
  $('ballot-cancel').addEventListener('click', () => {
    if (draft && draft.entries.some((e) => e.choice)) { $('ballot-cancel-confirm').hidden = false; return; }
    discard();
  });
  $('ballot-cancel-yes').addEventListener('click', discard);
  $('ballot-cancel-no').addEventListener('click', () => { $('ballot-cancel-confirm').hidden = true; });
  function finishRecord(dossier) {
    if (ctx.commit({ ...dossier, ballotDraft: null })) { clearDraft(); dialog.close(); }
  }
  $('ballot-record').addEventListener('click', () => {
    if (!draft) return;
    if (linking) {
      const operative = (document.querySelector('input[name="ballot-operative"]:checked') || {}).value;
      const res = recordLinkedBallot(ctx.getDossier(), draft, { linkedTo: linking.ballotId, operative, reason: $('ballot-link-reason').value });
      if (!res.ok) { $('ballot-error').textContent = res.error; return; }
      finishRecord(res.dossier);
      return;
    }
    const res = recordBallot(ctx.getDossier(), draft);
    if (!res.ok) { $('ballot-error').textContent = res.error; return; }
    finishRecord(res.dossier);
  });
  restore(true);
  // Opens the dialog for one council candidate. Returns an error message or ''.
  function openCandidate(resolutionId, candidateId) { return openFor(resolutionId, candidateId); }
  // renderSlot fills a resolution card; refresh follows outside changes (register, annual reset).
  return { refresh() { restore(false); }, renderSlot, openCandidate };
}
