// Batch entry of one holder's correspondence form (one modal, one save). Pure: no DOM, no storage.
// The stored model does not change: one form per holder x resolution x round (correspondence.js).
// Rows are the items of the notified agenda except information points. A row holding exactly one
// stored form can be updated or deleted (choice '' = not answered); a row with several forms
// (duplicates, resolved by the treatment step) is never touched here.
import { addForm, updateForm, deleteForm, formsFor } from './correspondence.js';

export const HEADER_FIELDS = ['channel', 'receivedOn', 'sentOn', 'presumeSendDate', 'note'];

// Items of the notified agenda a holder can answer, in agenda order.
export function batchItems(notified) {
  return notified ? notified.items.filter((i) => i.rule !== 'information') : [];
}

// Existing state per item for { holderId, round }:
// { rows: { [resolutionId]: { choice, formId, duplicate } }, header: fields of the first form or null }.
export function prefillBatch(correspondence, notified, { holderId, round }) {
  const rows = {};
  let header = null;
  for (const item of batchItems(notified)) {
    const forms = formsFor(correspondence, { holderId, resolutionId: item.id, round });
    if (!forms.length) { rows[item.id] = { choice: '', formId: null, duplicate: false }; continue; }
    rows[item.id] = { choice: forms[0].choice, formId: forms[0].id, duplicate: forms.length > 1 };
    if (!header) header = Object.fromEntries(HEADER_FIELDS.map((k) => [k, forms[0][k]]));
  }
  return { rows, header };
}

// What a save would do: { creates:[resolutionId], updates:[formId], deletes:[formId], error }.
export function planBatch(correspondence, ctx, input) {
  const notified = ctx.publications.notified;
  if (!notified) return { creates: [], updates: [], deletes: [], error: "Ordre du jour notifié inconnu : publiez d'abord l'ordre du jour." };
  const items = new Map(batchItems(notified).map((i) => [i.id, i]));
  const { rows } = prefillBatch(correspondence, notified, input);
  const plan = { creates: [], updates: [], deletes: [], error: null };
  for (const rid of Object.keys(input.choices ?? {})) {
    if (!items.has(rid)) return { ...plan, error: "Cette résolution n'est pas proposée dans l'ordre du jour notifié." };
  }
  for (const item of items.values()) {
    const choice = input.choices?.[item.id] ?? '';
    const row = rows[item.id];
    if (row.duplicate) continue;
    if (!row.formId) { if (choice !== '') plan.creates.push(item.id); continue; }
    if (choice === '') { plan.deletes.push(row.formId); continue; }
    const form = correspondence.forms.find((f) => f.id === row.formId);
    const changed = choice !== form.choice || HEADER_FIELDS.some((k) => (input.header?.[k] ?? form[k]) !== form[k]);
    if (changed) plan.updates.push(row.formId);
  }
  return plan;
}

// Applies the whole batch to a copy; any invalid form means nothing is applied.
// Returns { ok, error, correspondence, created, updated, deleted }.
export function applyBatch(correspondence, ctx, input) {
  const fail = (error) => ({ ok: false, error, correspondence, created: 0, updated: 0, deleted: 0 });
  const plan = planBatch(correspondence, ctx, input);
  if (plan.error) return fail(plan.error);
  const header = input.header ?? {};
  let next = correspondence;
  for (const id of plan.updates) {
    const rid = next.forms.find((f) => f.id === id).resolutionId;
    const r = updateForm(next, ctx, id, { ...header, choice: input.choices[rid] });
    if (!r.ok) return fail(r.error);
    next = r.correspondence;
  }
  for (const rid of plan.creates) {
    const r = addForm(next, ctx, { ...header, holderId: input.holderId, resolutionId: rid, round: input.round, choice: input.choices[rid] });
    if (!r.ok) return fail(r.error);
    next = r.correspondence;
  }
  for (const id of plan.deletes) next = deleteForm(next, id);
  const none = !plan.creates.length && !plan.updates.length && !plan.deletes.length;
  if (none) return { ok: true, error: null, correspondence, created: 0, updated: 0, deleted: 0 };
  return { ok: true, error: null, correspondence: next, created: plan.creates.length, updated: plan.updates.length, deleted: plan.deletes.length };
}

// One summary row per holder and round, in order of first form:
// { holderId, round, forms, answers, receivedOn, channel } (header fields of the first form).
export function holderRounds(correspondence) {
  const rows = new Map();
  for (const f of correspondence.forms) {
    const key = `${f.holderId}|${f.round}`;
    if (!rows.has(key)) rows.set(key, { holderId: f.holderId, round: f.round, forms: [], answers: 0, receivedOn: f.receivedOn, channel: f.channel, sentOn: f.sentOn, presumeSendDate: f.presumeSendDate });
    const row = rows.get(key);
    row.forms.push(f);
    row.answers += 1;
  }
  return [...rows.values()];
}

// Deletes every form of one holder and round (with their treatment decisions).
export function deleteHolderRound(correspondence, { holderId, round }) {
  return correspondence.forms
    .filter((f) => f.holderId === holderId && f.round === round)
    .reduce((corr, f) => deleteForm(corr, f.id), correspondence);
}
