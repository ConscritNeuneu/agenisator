// Batch entry of one holder's correspondence form (one modal, one save). Pure: no DOM, no storage.
// The stored model does not change: one form per holder x resolution x round (correspondence.js).
// Rows are the items of a notified edition except information points. A row holding exactly one
// stored form can be updated or deleted (choice '' = not answered); a row with several forms
// (duplicates, resolved by the treatment step) is never touched here.
import { addForm, updateForm, deleteForm, formsFor } from './correspondence.js';

export const HEADER_FIELDS = ['channel', 'receivedOn', 'sentOn', 'presumeSendDate', 'note'];

// Items of the edition a holder can answer, in agenda order.
export function batchItems(edition) {
  return edition ? edition.items.filter((i) => i.rule !== 'information') : [];
}

// Existing state per item for { holderId, editionId, round }:
// { rows: { [resolutionId]: { choice, formId, duplicate } }, header: fields of the first form or null }.
export function prefillBatch(correspondence, edition, { holderId, round }) {
  const rows = {};
  let header = null;
  for (const item of batchItems(edition)) {
    const forms = formsFor(correspondence, { holderId, editionId: edition.id, resolutionId: item.id, round });
    if (!forms.length) { rows[item.id] = { choice: '', formId: null, duplicate: false }; continue; }
    rows[item.id] = { choice: forms[0].choice, formId: forms[0].id, duplicate: forms.length > 1 };
    if (!header) header = Object.fromEntries(HEADER_FIELDS.map((k) => [k, forms[0][k]]));
  }
  return { rows, header };
}

// What a save would do: { creates:[resolutionId], updates:[formId], deletes:[formId], error }.
export function planBatch(correspondence, ctx, input) {
  const edition = ctx.publications.editions.find((e) => e.id === input.editionId);
  if (!edition) return { creates: [], updates: [], deletes: [], error: "Édition de l'ordre du jour inconnue : publiez d'abord l'ordre du jour." };
  const items = new Map(batchItems(edition).map((i) => [i.id, i]));
  const { rows } = prefillBatch(correspondence, edition, input);
  const plan = { creates: [], updates: [], deletes: [], error: null };
  for (const rid of Object.keys(input.choices ?? {})) {
    if (!items.has(rid)) return { ...plan, error: "Cette résolution n'est pas proposée dans l'édition choisie." };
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
    const r = addForm(next, ctx, { ...header, holderId: input.holderId, editionId: input.editionId, resolutionId: rid, round: input.round, choice: input.choices[rid] });
    if (!r.ok) return fail(r.error);
    next = r.correspondence;
  }
  for (const id of plan.deletes) next = deleteForm(next, id);
  const none = !plan.creates.length && !plan.updates.length && !plan.deletes.length;
  if (none) return { ok: true, error: null, correspondence, created: 0, updated: 0, deleted: 0 };
  return { ok: true, error: null, correspondence: next, created: plan.creates.length, updated: plan.updates.length, deleted: plan.deletes.length };
}
