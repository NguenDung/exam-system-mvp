import { Fragment, useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

// Renders plain text safely while enriching:
//   - Fenced code blocks: ```lang\n...\n```
//   - Display LaTeX math: $$...$$ or \[...\]
//   - Inline LaTeX math:  $...$   or \(...\)
//   - Inline code spans:  `...`
// Plain text is always rendered as React text nodes (XSS-safe). Only KaTeX output uses HTML.

const BLOCK_REGEX = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g;
const INLINE_REGEX = /(\$(?!\s)([^$\n]+?)(?<!\s)\$|\\\(([^)\n]+?)\\\)|`([^`\n]+?)`)/g;

function renderKaTeX(expr, displayMode) {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
    });
  } catch {
    return null;
  }
}

function renderInlineSegments(text, keyPrefix) {
  if (!text) return null;
  const parts = [];
  let lastIndex = 0;
  let match;
  let idx = 0;
  const inlineRe = new RegExp(INLINE_REGEX.source, 'g');

  while ((match = inlineRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<Fragment key={`${keyPrefix}-t-${idx++}`}>{text.slice(lastIndex, match.index)}</Fragment>);
    }
    const inlineMath = match[2] ?? match[3];
    const inlineCode = match[4];

    if (inlineMath !== undefined) {
      const html = renderKaTeX(inlineMath, false);
      if (html) {
        parts.push(
          <span
            key={`${keyPrefix}-m-${idx++}`}
            className="inline-block align-baseline mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } else {
        parts.push(<Fragment key={`${keyPrefix}-f-${idx++}`}>{match[0]}</Fragment>);
      }
    } else if (inlineCode !== undefined) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-rose-700 dark:text-sky-300 font-mono text-[0.88em] border border-slate-200/80 dark:border-slate-700/80"
        >
          {inlineCode}
        </code>
      );
    }
    lastIndex = inlineRe.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={`${keyPrefix}-end`}>{text.slice(lastIndex)}</Fragment>);
  }
  return parts;
}

export default function RichQuestionText({ text, className = '', inline = false }) {
  const rendered = useMemo(() => {
    const raw = String(text ?? '');
    if (!raw) return null;

    if (inline) {
      return renderInlineSegments(raw, 'in');
    }

    const blocks = [];
    let lastIndex = 0;
    let match;
    let bIdx = 0;
    const blockRe = new RegExp(BLOCK_REGEX.source, 'g');

    while ((match = blockRe.exec(raw)) !== null) {
      if (match.index > lastIndex) {
        const chunk = raw.slice(lastIndex, match.index);
        blocks.push(
          <span key={`p-${bIdx++}`} className="whitespace-pre-wrap">
            {renderInlineSegments(chunk, `p-${bIdx}`)}
          </span>
        );
      }

      const codeLang = match[1];
      const codeBody = match[2];
      const displayMath = match[3] ?? match[4];

      if (codeBody !== undefined) {
        blocks.push(
          <div
            key={`code-${bIdx++}`}
            className="my-2.5 rounded-xl overflow-hidden border border-slate-700/80 bg-slate-950 text-slate-100 shadow-sm"
          >
            <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[10px] font-mono uppercase tracking-wider text-slate-400">
              <span>{codeLang || 'code'}</span>
              <span>snippet</span>
            </div>
            <pre className="p-3 overflow-x-auto text-xs font-mono leading-relaxed text-sky-100">
              <code>{codeBody.replace(/\n$/, '')}</code>
            </pre>
          </div>
        );
      } else if (displayMath !== undefined) {
        const html = renderKaTeX(displayMath, true);
        if (html) {
          blocks.push(
            <div
              key={`dm-${bIdx++}`}
              className="my-2 py-1 overflow-x-auto text-center"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } else {
          blocks.push(<Fragment key={`df-${bIdx++}`}>{match[0]}</Fragment>);
        }
      }

      lastIndex = blockRe.lastIndex;
    }

    if (lastIndex < raw.length) {
      blocks.push(
        <span key={`tail-${bIdx++}`} className="whitespace-pre-wrap">
          {renderInlineSegments(raw.slice(lastIndex), `tail-${bIdx}`)}
        </span>
      );
    }

    return blocks;
  }, [text, inline]);

  if (inline) {
    return <span className={className}>{rendered}</span>;
  }
  return <div className={className}>{rendered}</div>;
}
