import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEGAL_TEXTS } from '../../src/liasse-mailin-legal.js';

test('every legal text is verified, with its wording present (no placeholder left)', () => {
  assert.equal(LEGAL_TEXTS.length, 6);
  for (const t of LEGAL_TEXTS) {
    assert.equal(t.status, 'verified', t.ref);
    assert.ok(Array.isArray(t.text) && t.text.length > 0, t.ref);
    for (const p of t.text) assert.doesNotMatch(p, /\s[.,]|à compléter|à vérifier/, t.ref);
  }
});

test('décret articles 14 (intro and three dashes), 14-1 and 17 al. 3 are quoted', () => {
  const by = (re) => LEGAL_TEXTS.find((t) => re.test(t.ref)).text;
  const a14 = by(/article 14 du/);
  assert.equal(a14.length, 4);
  assert.match(a14[0], /^Il est tenu une feuille de présence.*domicile de chaque copropriétaire ou associé :$/);
  assert.ok(a14.slice(1).every((p) => p.startsWith('- ')));
  assert.match(by(/Article 14-1/)[0], /^Au moment du vote, .* sans désignation d'un mandataire\.$/);
  assert.match(by(/article 17 du/)[0], /^Le procès-verbal comporte, .* de la loi du 10 juillet 1965\.$/);
});
