// Notification table data (ticket 116): per-holder notifiedOn / forceFormal. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDossier, validateDossier } from '../../src/dossier.js';
import { createEmptyNotifications, validateNotifications, setNotifiedOn, setForceFormal, stampPrintDate } from '../../src/notification-record.js';
import { applyAnnualReset, previewAnnualReset } from '../../src/annual-reset.js';
import { applyRegister, replacementEffects } from '../../src/register.js';
import { applyRegisterEdit, deletionEffects } from '../../src/register-edit.js';
import { applyRestrictedEdit } from '../../src/register-restricted.js';
import { notificationDocuments } from '../../src/notification.js';

const KEY = 'Tantièmes Généraux';
const holder = (id, extra = {}) => ({ id, name: `Copro ${id}`, lots: [id], address: '', comment: '', weights: { [KEY]: 100 }, ...extra });
const register = { keys: [KEY], holders: [holder('h1'), holder('h2')] };

function dossier() {
  const d = createEmptyDossier();
  d.register = structuredClone(register);
  d.notifications = { h1: { notifiedOn: '2026-03-12', forceFormal: true }, h2: { notifiedOn: null, forceFormal: false } };
  return d;
}

test('validation: missing notifications read as empty', () => {
  const r = validateNotifications(undefined, register);
  assert.ok(r.ok);
  assert.deepEqual(r.notifications, createEmptyNotifications());
});

test('validation: accepts and normalizes entries', () => {
  const r = validateNotifications({ h1: { notifiedOn: '2026-03-12' }, h2: { forceFormal: true } }, register);
  assert.ok(r.ok);
  assert.deepEqual(r.notifications, { h1: { notifiedOn: '2026-03-12', forceFormal: false }, h2: { notifiedOn: null, forceFormal: true } });
});

test('validation: wrong types and unknown ids are rejected in French', () => {
  for (const bad of [[], 'x', { h1: 3 }, { h1: { notifiedOn: 'hier' } }, { h1: { notifiedOn: '2026-02-30' } }, { h1: { notifiedOn: 5 } }, { h1: { forceFormal: 'oui' } }, { zz: { notifiedOn: null, forceFormal: false } }]) {
    const r = validateNotifications(bad, register);
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.match(r.errors[0], /^Notifications/);
  }
});

test('dossier round trip keeps dates and overrides; old data has none', () => {
  const d = dossier();
  const back = validateDossier(JSON.parse(JSON.stringify(d)));
  assert.ok(back.ok, back.errors);
  assert.deepEqual(back.dossier.notifications, d.notifications);
  const old = JSON.parse(JSON.stringify(createEmptyDossier()));
  delete old.notifications;
  const o = validateDossier(old);
  assert.ok(o.ok);
  assert.deepEqual(o.dossier.notifications, {});
  assert.equal(validateDossier({ ...JSON.parse(JSON.stringify(d)), notifications: 3 }).ok, false);
});

test('setNotifiedOn sets, edits and clears; setForceFormal toggles', () => {
  let n = setNotifiedOn({}, 'h1', '2026-05-01');
  assert.deepEqual(n, { h1: { notifiedOn: '2026-05-01', forceFormal: false } });
  n = setForceFormal(n, 'h1', true);
  n = setNotifiedOn(n, 'h1', null);
  assert.deepEqual(n, { h1: { notifiedOn: null, forceFormal: true } });
  assert.deepEqual(setForceFormal(n, 'h1', false), {});
});

test('stampPrintDate fills only empty dates of the listed holders', () => {
  const n = stampPrintDate({ h1: { notifiedOn: '2026-03-12', forceFormal: true } }, ['h1', 'h2'], '2026-04-01');
  assert.equal(n.h1.notifiedOn, '2026-03-12');
  assert.equal(n.h1.forceFormal, true);
  assert.deepEqual(n.h2, { notifiedOn: '2026-04-01', forceFormal: false });
});

test('stampPrintDate returns the same object when nothing changes', () => {
  const n = { h1: { notifiedOn: '2026-03-12', forceFormal: false } };
  assert.equal(stampPrintDate(n, ['h1'], '2026-04-01'), n);
});

test('the override adds the formal block; the model reads it', () => {
  const d = dossier();
  assert.equal(notificationDocuments(d, 'h1').formalForced, true);
  assert.equal(notificationDocuments(d, 'h2').formalForced, false);
});

test('annual reset clears notifications and lists them in the preview', () => {
  const d = dossier();
  assert.deepEqual(applyAnnualReset(d).notifications, {});
  const text = previewAnnualReset(d).cleared.join('\n');
  assert.match(text, /notification/i);
});

test('register import that resets the preparation clears notifications', () => {
  const d = dossier();
  assert.deepEqual(applyRegister(d, register).notifications, {});
  assert.match(replacementEffects(d).join('\n'), /de notification/);
});

test('holder deletion drops the entry and lists it in the effects', () => {
  const d = dossier();
  const reg = { ...register, holders: [register.holders[1]] };
  assert.match(deletionEffects(d, ['h1']).join('\n'), /notification/i);
  const next = applyRegisterEdit(d, reg, ['h1']);
  assert.deepEqual(Object.keys(next.notifications), ['h2']);
});

test('a split leaves the original entry and gives the new holder none', () => {
  const d = dossier();
  d.register.holders[0].lots = ['1', '9'];
  const r = applyRestrictedEdit(d, d.register.holders.map((h) => ({ id: h.id, name: h.name, address: h.address })), {
    holderId: 'h1', lots: ['9'], name: 'Nouveau', address: '', weights: { [KEY]: '10' },
  });
  assert.ok(r.ok, r.errors);
  assert.deepEqual(r.dossier.notifications.h1, { notifiedOn: '2026-03-12', forceFormal: true });
  const added = r.dossier.register.holders.find((h) => h.name === 'Nouveau');
  assert.equal(r.dossier.notifications[added.id], undefined);
});
