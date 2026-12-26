import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractOutermostJson,
  repairJsonEscapes,
  restoreLatexControlChars,
  safeParseJson,
  stripThinkBlocks,
} from './jsonRepair.ts';

test('restoreLatexControlChars restores single-escaped LaTeX control chars', () => {
  assert.equal(restoreLatexControlChars('\x0crac{1}{2}'), '\\frac{1}{2}');
  assert.equal(restoreLatexControlChars('\x08eta'), '\\beta');
  assert.equal(restoreLatexControlChars('\x09heta'), '\\theta');
  assert.equal(restoreLatexControlChars('\x0dight)'), '\\right)');
  assert.equal(restoreLatexControlChars('\x0aabla f'), '\\nabla f');
});

test('repairJsonEscapes preserves real JSON escapes while double-escaping LaTeX', () => {
  const broken = '{"t":"value is $\\frac{dy}{dx}$ and $\\theta$"}';
  const repaired = repairJsonEscapes(broken);
  const parsed = JSON.parse(repaired);
  assert.equal(parsed.t, 'value is $\\frac{dy}{dx}$ and $\\theta$');
});

test('extractOutermostJson strips think blocks and markdown fences', () => {
  const raw = '<think>internal reasoning</think>\n```json\n{"t":"مرحبا"}\n```';
  assert.equal(extractOutermostJson(raw), '{"t":"مرحبا"}');
});

test('safeParseJson handles trailing commas and single-escaped LaTeX commands', () => {
  const messy = 'Here is result:\n```json\n{"t": "المعادلة هي $\\frac{1}{2}mv^{2}$ عند $\\theta = \\pi$",}\n```';
  const parsed = safeParseJson<{ t: string }>(messy);
  assert.equal(parsed.t, 'المعادلة هي $\\frac{1}{2}mv^{2}$ عند $\\theta = \\pi$');
});

test('stripThinkBlocks removes reasoning traces cleanly', () => {
  assert.equal(stripThinkBlocks('<think>abc\n123</think> Final answer'), 'Final answer');
});
