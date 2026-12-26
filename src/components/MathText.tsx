import React, { useMemo } from 'react';
import {
  expandBareMathInTokens,
  renderKatexToString,
  splitMathSegments,
  tokenizeInteractiveArabic,
} from '../utils/mathRenderer.ts';
import { parseMarkdownWithMath, type InlineNode } from '../utils/markdownParser.ts';

interface KatexExprProps {
  expr: string;
  display?: boolean;
  className?: string;
}

export const KatexExpr: React.FC<KatexExprProps> = ({ expr, display = false, className = '' }) => {
  const html = useMemo(() => renderKatexToString(expr, display), [expr, display]);
  if (display) {
    return (
      <div
        className={`math-display ${className}`}
        dir="ltr"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return (
    <span
      className={`math-inline ${className}`}
      dir="ltr"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export const MathText: React.FC<{ text: string; className?: string }> = ({ text, className = '' }) => {
  const segments = useMemo(() => expandBareMathInTokens(splitMathSegments(text || '')), [text]);
  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'math') {
          return <KatexExpr key={idx} expr={seg.value} display={seg.display} />;
        }
        const lines = seg.value.split('\n');
        return (
          <React.Fragment key={idx}>
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {line}
              </React.Fragment>
            ))}
          </React.Fragment>
        );
      })}
    </span>
  );
};

interface InteractiveArabicMathProps {
  text: string;
  activeWord: string;
}

export const InteractiveArabicMath: React.FC<InteractiveArabicMathProps> = ({
  text,
  activeWord,
}) => {
  const tokens = useMemo(() => tokenizeInteractiveArabic(text || ''), [text]);
  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.type === 'math') {
          return <KatexExpr key={idx} expr={tok.value} display={tok.display} />;
        }
        if (tok.type === 'break') return <br key={idx} />;
        if (tok.type === 'space') return <React.Fragment key={idx}> </React.Fragment>;
        if (tok.type === 'punct') return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
        const isActive = activeWord && tok.core === activeWord;
        return (
          <React.Fragment key={idx}>
            {tok.lead}
            <span
              className={`ar-word ${isActive ? 'active' : ''}`}
              data-word={tok.core}
            >
              {tok.core}
            </span>
            {tok.trail}
          </React.Fragment>
        );
      })}
    </>
  );
};

function renderInlineNodes(nodes: InlineNode[]) {
  return nodes.map((node, idx) => {
    switch (node.type) {
      case 'text':
        return <React.Fragment key={idx}>{node.value}</React.Fragment>;
      case 'strong':
        return (
          <strong key={idx} className="font-semibold text-white">
            {node.value}
          </strong>
        );
      case 'em':
        return (
          <em key={idx} className="italic text-sky-100">
            {node.value}
          </em>
        );
      case 'code':
        return (
          <code
            key={idx}
            dir="ltr"
            className="rounded px-1.5 py-0.5 text-[0.9em] bg-sky-400/15 text-sky-200 font-mono"
          >
            {node.value}
          </code>
        );
      case 'math':
        return <KatexExpr key={idx} expr={node.value} display={node.display} />;
    }
  });
}

export const MarkdownMath: React.FC<{ text: string }> = ({ text }) => {
  const blocks = useMemo(() => parseMarkdownWithMath(text || ''), [text]);
  return (
    <div className="space-y-2 leading-7">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            const cls =
              block.level <= 2
                ? 'text-base font-bold text-[var(--accent-cyan)] mt-3 mb-1'
                : 'text-sm font-bold text-[var(--accent-cyan)] mt-2 mb-1';
            return (
              <h4 key={idx} className={cls} dir="auto">
                {renderInlineNodes(block.children)}
              </h4>
            );
          }
          case 'paragraph':
            return (
              <p key={idx} dir="auto" className="m-0">
                {renderInlineNodes(block.children)}
              </p>
            );
          case 'quote':
            return (
              <blockquote
                key={idx}
                dir="auto"
                className="my-2 px-3 py-2 rounded-lg border border-sky-400/25 bg-sky-400/10 text-slate-200"
              >
                {renderInlineNodes(block.children)}
              </blockquote>
            );
          case 'ul':
            return (
              <ul key={idx} className="list-disc ps-5 space-y-1">
                {block.items.map((item, i) => (
                  <li key={i} dir="auto">
                    {renderInlineNodes(item)}
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={idx} className="list-decimal ps-5 space-y-1">
                {block.items.map((item, i) => (
                  <li key={i} dir="auto">
                    {renderInlineNodes(item)}
                  </li>
                ))}
              </ol>
            );
          case 'codeblock':
            return (
              <pre
                key={idx}
                dir="ltr"
                className="p-3 rounded-lg bg-[#040810]/90 border border-sky-400/20 overflow-x-auto text-xs font-mono text-slate-200"
              >
                <code>{block.code}</code>
              </pre>
            );
          case 'mathblock':
            return <KatexExpr key={idx} expr={block.value} display />;
          case 'hr':
            return <hr key={idx} className="border-t border-[var(--border-cyan)] my-2" />;
        }
      })}
    </div>
  );
};
