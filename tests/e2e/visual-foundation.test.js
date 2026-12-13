import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, dossier, URL_APP } from './printouts-fixture.js';

let ff;
before(async () => {
  ff = await openApp();
  await ff.send('WebDriver:SetWindowRect', { width: 1280, height: 900 });
  await ff.run('localStorage.setItem("agenisator.dossier", arguments[0])', [JSON.stringify(dossier('Texte synthétique. '.repeat(10)))]);
  await ff.goto(URL_APP);
  await ff.view('preparation');
});
after(async () => { await ff.quit(); });

test('the top menu stays visible while scrolling and scrolled-to elements are not hidden under it', async () => {
  const r = await ff.run(`
    const nav = document.getElementById('main-nav');
    window.scrollTo(0, 3000);
    const stuck = nav.getBoundingClientRect().top;
    const target = document.querySelectorAll('.resolution')[8];
    target.scrollIntoView({ block: 'start' });
    return { stuck, navBottom: nav.getBoundingClientRect().bottom, targetTop: target.getBoundingClientRect().top,
      position: getComputedStyle(nav).position, bg: getComputedStyle(nav).backgroundColor };`);
  assert.equal(r.position, 'sticky');
  assert.equal(r.stuck, 0);
  assert.ok(r.targetTop >= r.navBottom, `target at ${r.targetTop}, menu ends at ${r.navBottom}`);
  assert.doesNotMatch(r.bg, /rgba\(.*, 0\)|transparent/);
});

test('the ↑ ↓ buttons keep their accessible names and titles', async () => {
  const r = await ff.run(`const b = [...document.querySelectorAll('.res-up, .res-down')];
    return b.map((x) => [x.textContent, x.getAttribute('aria-label'), x.title]);`);
  assert.ok(r.length > 2);
  for (const [glyph, label, title] of r) {
    assert.match(glyph, /^[↑↓]$/);
    assert.match(label, /^(Monter|Descendre)$/);
    assert.equal(title, label);
  }
});

test('the three button styles differ, and textareas sit below their label', async () => {
  const r = await ff.run(`const css = (s) => { const e = document.querySelector(s); const c = getComputedStyle(e); return [c.backgroundColor, c.color]; };
    const ta = document.getElementById('meeting-annexes'); const label = ta.closest('label');
    const tr = ta.getBoundingClientRect(); const lr = label.getBoundingClientRect();
    const first = document.getElementById('meeting-date').getBoundingClientRect(), second = document.getElementById('meeting-place').getBoundingClientRect();
    return { primary: css('.pub-publish'), secondary: css('#agenda-open'), danger: css('.res-delete'), textTop: tr.top, textLeft: tr.left, labelLeft: lr.left,
      labelTextBottom: label.firstChild.parentNode.getBoundingClientRect().top, sameRow: first.top === second.top, twoCols: second.left > first.left };`);
  assert.notDeepEqual(r.primary, r.secondary);
  assert.notDeepEqual(r.danger, r.secondary);
  assert.notDeepEqual(r.danger, r.primary);
  assert.ok(r.textTop > r.labelTextBottom + 5);
  assert.equal(r.sameRow && r.twoCols, true, 'Date and Lieu share a row');
});

test('the consultation text sits in the two-column grid area of the AG fieldset in the AG view too', async () => {
  for (const view of ['preparation', 'assemblee']) {
    await ff.view(view);
    const r = await ff.run(`const c = document.getElementById('meeting-consultation'); const f = c.closest('fieldset');
      return { inAg: f.querySelector('legend').textContent, wide: c.closest('label').classList.contains('field-wide'), grid: !!c.closest('.field-grid'), width: c.getBoundingClientRect().width, field: f.getBoundingClientRect().width };`);
    assert.equal(r.inAg, 'Assemblée générale');
    assert.equal(r.wide && r.grid, true);
    assert.ok(r.width > r.field * 0.9, view);
  }
});
