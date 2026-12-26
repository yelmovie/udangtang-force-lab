import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = file => readFileSync(new URL(`../src/screens/${file}`, import.meta.url), 'utf8');

test('a part or object card still counts as tapped when the finger slides up to 14px (2026-12-26 hand fix)', () => {
  for (const file of ['scale.ts', 'balance.ts']) {
    const code = source(file);
    assert.match(code, /drag\.moved \|\|= Math\.hypot\([^;]+\)>14;/, `${file}: only a move longer than 14px is a drag`);
    assert.doesNotMatch(code, /drag\.moved \|\|= Math\.hypot\([^;]+\)>7;/, `${file}: the old 7px drag start is gone`);
    assert.match(code, /if\(!current\.moved\) ?\{ current\.source\.click\(\); suppressClickUntil=performance\.now\(\)\+350; return; \}/, `${file}: a short press fires the card's own click and swallows the browser's`);
  }
});

test('map attack answers on pointerdown so it works while the other hand holds an arrow (2026-12-26 hand fix)', () => {
  const code = source('village.ts');
  assert.match(code, /attack\.addEventListener\('pointerdown',event=>\{[\s\S]*?attackTapped = true; tryAttack\(\);/, 'pointerdown attacks');
  assert.match(code, /if \(attackTapped && event\.detail > 0\) \{ attackTapped = false; return; \} tryAttack\(\);/, 'the trailing tap click is swallowed, keyboard (detail 0) still attacks');
});
