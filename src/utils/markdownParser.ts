import { restoreLatexControlChars } from './jsonRepair.ts';
import { expandBareMathInTokens, splitMathSegments } from './mathRenderer.ts';

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; value: string }
  | { type: 'em'; value: string }
  | { type: 'code'; value: string }
  | { type: 'math'; value: string; display?: boolean };

export type BlockNode =
  | { type: 'heading'; level: number; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'quote'; children: InlineNode[] }
  | { type: 'ul'; items: InlineNode[][] }
  | { type: 'ol'; items: InlineNode[][] }
  | { type: 'codeblock'; lang: string; code: string }
  | { type: 'mathblock'; value: string }
  | { type: 'hr' };

function parseInlineNodes(
  raw: string,
  mathMap: Array<{ value: string; display?: boolean }>,
  codeMap: string[],
): InlineNode[] {
  const tokenRegex = /(@@MATHSEG_(\d+)@@|@@INLINECODE_(\d+)@@|\*\*([^*]+)\*\*|\*([^*\n]+)\*)/g;
  const nodes: InlineNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      nodes.push({ type: 'text', value: raw.slice(lastIdx, match.index) });
    }
    if (match[2] !== undefined) {
      const m = mathMap[Number(match[2])];
      if (m) nodes.push({ type: 'math', value: m.value, display: m.display });
    } else if (match[3] !== undefined) {
      nodes.push({ type: 'code', value: codeMap[Number(match[3])] ?? '' });
    } else if (match[4] !== undefined) {
      nodes.push({ type: 'strong', value: match[4] });
    } else if (match[5] !== undefined) {
      nodes.push({ type: 'em', value: match[5] });
    }
    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < raw.length) {
    nodes.push({ type: 'text', value: raw.slice(lastIdx) });
  }
  return nodes;
}

export function parseMarkdownWithMath(rawText: string): BlockNode[] {
  const restored = restoreLatexControlChars(rawText || '');
  const codeBlocks: Array<{ lang: string; code: string }> = [];
  const inlineCodes: string[] = [];
  const mathSegs: Array<{ value: string; display?: boolean }> = [];

  // 1. Protect fenced code blocks
  let work = restored.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_f, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push({ lang: lang || '', code });
    return `\n@@CODEBLOCK_${idx}@@\n`;
  });

  // 2. Protect inline code
  work = work.replace(/`([^`\n]+)`/g, (_f, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(code);
    return `@@INLINECODE_${idx}@@`;
  });

  // 3. Protect math blocks and bare math tokens
  const segs = expandBareMathInTokens(splitMathSegments(work));
  work = segs
    .map((seg) => {
      if (seg.type === 'math') {
        const idx = mathSegs.length;
        mathSegs.push({ value: seg.value, display: seg.display });
        return seg.display ? `\n@@MATHBLOCK_${idx}@@\n` : `@@MATHSEG_${idx}@@`;
      }
      return seg.value;
    })
    .join('');

  // 4. Parse line by line into BlockNodes
  const lines = work.split(/\r?\n/);
  const blocks: BlockNode[] = [];
  let activeList: { type: 'ul' | 'ol'; items: InlineNode[][] } | null = null;

  const flushList = () => {
    if (activeList) {
      blocks.push(activeList);
      activeList = null;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const cbMatch = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
    if (cbMatch) {
      flushList();
      const cb = codeBlocks[Number(cbMatch[1])];
      if (cb) blocks.push({ type: 'codeblock', lang: cb.lang, code: cb.code });
      continue;
    }

    const mbMatch = trimmed.match(/^@@MATHBLOCK_(\d+)@@$/);
    if (mbMatch) {
      flushList();
      const ms = mathSegs[Number(mbMatch[1])];
      if (ms) blocks.push({ type: 'mathblock', value: ms.value });
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      flushList();
      blocks.push({ type: 'hr' });
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      flushList();
      blocks.push({
        type: 'heading',
        level: hMatch[1].length,
        children: parseInlineNodes(hMatch[2], mathSegs, inlineCodes),
      });
      continue;
    }

    const qMatch = trimmed.match(/^>\s?(.*)$/);
    if (qMatch) {
      flushList();
      blocks.push({
        type: 'quote',
        children: parseInlineNodes(qMatch[1], mathSegs, inlineCodes),
      });
      continue;
    }

    const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (!activeList || activeList.type !== 'ul') {
        flushList();
        activeList = { type: 'ul', items: [] };
      }
      activeList.items.push(parseInlineNodes(ulMatch[1], mathSegs, inlineCodes));
      continue;
    }

    const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (!activeList || activeList.type !== 'ol') {
        flushList();
        activeList = { type: 'ol', items: [] };
      }
      activeList.items.push(parseInlineNodes(olMatch[1], mathSegs, inlineCodes));
      continue;
    }

    flushList();
    blocks.push({
      type: 'paragraph',
      children: parseInlineNodes(trimmed, mathSegs, inlineCodes),
    });
  }

  flushList();
  return blocks;
}
