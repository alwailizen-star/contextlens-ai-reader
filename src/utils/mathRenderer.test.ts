import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  normalizeMathExpr,
  splitMathSegments,
  tokenizeInteractiveArabic,
  wrapBareMathTokens,
} from './mathRenderer.ts';

test('escapeHtml escapes HTML special characters', () => {
  assert.equal(escapeHtml('<script>"x"&\'y\'</script>'), '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;');
});

test('normalizeMathExpr protects \\text units and converts fractions and exponents', () => {
  assert.equal(normalizeMathExpr('x^-2'), 'x^{-2}');
  assert.equal(normalizeMathExpr('a/b'), '\\frac{a}{b}');
  assert.equal(normalizeMathExpr('2*3'), '2 \\times 3');
  assert.equal(normalizeMathExpr('v = 5 \\text{m/s}'), 'v = 5 \\text{m/s}');
});

test('splitMathSegments parses display and inline equations accurately', () => {
  const segs = splitMathSegments('قيمة $x^{2}$ ثم $$\\int_{0}^{1} x\\,dx$$ نهاية');
  assert.equal(segs.length, 5);
  assert.equal(segs[1].type, 'math');
  assert.equal(segs[1].display, false);
  assert.equal(segs[1].value, 'x^{2}');
  assert.equal(segs[3].type, 'math');
  assert.equal(segs[3].display, true);
  assert.equal(segs[3].value, '\\int_{0}^{1} x\\,dx');
});

test('wrapBareMathTokens wraps un-delimited exponents and multiplications', () => {
  assert.equal(wrapBareMathTokens('curve x^2 grows'), 'curve $x^2$ grows');
});

test('tokenizeInteractiveArabic keeps math segments intact while separating words', () => {
  const tokens = tokenizeInteractiveArabic('المشتقة هي $f\'(x)$ دائماً.');
  const mathTok = tokens.find((t) => t.type === 'math');
  const wordCores = tokens.filter((t) => t.type === 'word').map((t) => t.core);
  assert.ok(mathTok);
  assert.equal(mathTok.value, "f'(x)");
  assert.deepEqual(wordCores, ['المشتقة', 'هي', 'دائماً']);
});
