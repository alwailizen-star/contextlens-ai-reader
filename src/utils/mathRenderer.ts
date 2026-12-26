import katex from 'katex';
import { restoreLatexControlChars } from './jsonRepair.ts';

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeMathExpr(expr: string): string {
  let s = restoreLatexControlChars(expr).trim();

  // Protect \text{...} segments so units like \text{m/s} aren't turned into \frac inside \text
  const textHolders: string[] = [];
  s = s.replace(/\\text(?:bf|it|rm)?\{([^{}]*)\}/g, (full) => {
    const idx = textHolders.length;
    textHolders.push(full);
    return `@@TEXT_SEG_${idx}@@`;
  });

  // Convert raw multiplication * to \times between digits or \cdot otherwise
  s = s.replace(/(\d)\s*\*\s*(\d)/g, '$1 \\times $2');
  s = s.replace(/\s*\*\s*/g, ' \\cdot ');

  // Normalize bare exponents like x^-2 or e^-x or x^n into braced form x^{-2}
  s = s.replace(/\^(-?[a-zA-Z0-9]+)(?![{a-zA-Z0-9])/g, '^{$1}');

  // Convert safe inline slash fractions a/b when not preceded by backslash/command
  s = s.replace(/(?<![\\a-zA-Z0-9_}])\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, '\\frac{$1}{$2}');
  s = s.replace(
    /(?<![\\a-zA-Z0-9_}])([a-zA-Z0-9]+(?:\^\{[^}]+\}|_[a-zA-Z0-9]+)?)\s*\/\s*\(([^()]+)\)/g,
    '\\frac{$1}{$2}',
  );
  s = s.replace(
    /(?<![\\a-zA-Z0-9_}])\(([^()]+)\)\s*\/\s*([a-zA-Z0-9]+(?:\^\{[^}]+\}|_[a-zA-Z0-9]+)?)/g,
    '\\frac{$1}{$2}',
  );
  s = s.replace(
    /(?<![\\a-zA-Z0-9_}])([a-zA-Z0-9]+(?:\^\{[^}]+\}|_[a-zA-Z0-9]+)?)\s*\/\s*([a-zA-Z0-9]+(?:\^\{[^}]+\}|_[a-zA-Z0-9]+)?)/g,
    '\\frac{$1}{$2}',
  );

  s = s.replace(/@@TEXT_SEG_(\d+)@@/g, (_m, i) => textHolders[Number(i)] || '');
  return s;
}

export function renderKatexToString(expr: string, displayMode = false): string {
  const cleanExpr = normalizeMathExpr(expr);
  try {
    return katex.renderToString(cleanExpr, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return `<code>${escapeHtml(cleanExpr)}</code>`;
  }
}

export interface MathSegment {
  type: 'text' | 'math';
  value: string;
  display?: boolean;
}

export function wrapBareMathTokens(prose: string): string {
  if (!prose) return '';
  return prose
    .replace(/(^|[\s(])([a-zA-Z](?:_[a-zA-Z0-9]+)?\^-?[a-zA-Z0-9]+)(?=[\s.,;:!?)]|$)/g, '$1$$$2$$')
    .replace(/(^|[\s(])(\d+\s*\*\s*[a-zA-Z0-9]+)(?=[\s.,;:!?)]|$)/g, '$1$$$2$$');
}

export function splitMathSegments(rawText: string): MathSegment[] {
  const text = restoreLatexControlChars(rawText || '');
  const tokens: MathSegment[] = [];
  const regex =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)([^$\n]*?[^\s\\])\$|\$([a-zA-Z0-9\\])\$)/g;

  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'text', value: text.slice(lastIdx, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('$$') && raw.endsWith('$$')) {
      tokens.push({ type: 'math', display: true, value: raw.slice(2, -2) });
    } else if (raw.startsWith('\\[') && raw.endsWith('\\]')) {
      tokens.push({ type: 'math', display: true, value: raw.slice(2, -2) });
    } else if (raw.startsWith('\\(') && raw.endsWith('\\)')) {
      tokens.push({ type: 'math', display: false, value: raw.slice(2, -2) });
    } else {
      tokens.push({ type: 'math', display: false, value: raw.slice(1, -1) });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIdx) });
  }
  return tokens;
}

export function expandBareMathInTokens(tokens: MathSegment[]): MathSegment[] {
  const out: MathSegment[] = [];
  for (const tok of tokens) {
    if (tok.type !== 'text') {
      out.push(tok);
      continue;
    }
    const wrapped = wrapBareMathTokens(tok.value);
    if (wrapped === tok.value) {
      out.push(tok);
    } else {
      out.push(...splitMathSegments(wrapped));
    }
  }
  return out;
}

export interface WordToken {
  type: 'space' | 'word' | 'punct' | 'math' | 'break';
  value: string;
  lead?: string;
  core?: string;
  trail?: string;
  display?: boolean;
}

export function tokenizeInteractiveArabic(rawText: string): WordToken[] {
  const segments = expandBareMathInTokens(splitMathSegments(rawText));
  const result: WordToken[] = [];

  for (const seg of segments) {
    if (seg.type === 'math') {
      result.push({ type: 'math', value: seg.value, display: seg.display });
      continue;
    }
    const parts = seg.value.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        if (part.includes('\n')) {
          const lines = part.split('\n');
          for (let i = 0; i < lines.length - 1; i++) {
            result.push({ type: 'break', value: '\n' });
          }
        } else {
          result.push({ type: 'space', value: ' ' });
        }
        continue;
      }
      const m = part.match(/^([«»"'()[\]{}.,:;!?،؛؟]*)(.+?)([«»"'()[\]{}.,:;!?،؛؟]*)$/);
      if (!m || !m[2] || !/[\u0600-\u06FFa-zA-Z0-9]/.test(m[2])) {
        result.push({ type: 'punct', value: part });
      } else {
        result.push({ type: 'word', value: part, lead: m[1], core: m[2], trail: m[3] });
      }
    }
  }

  return result;
}
