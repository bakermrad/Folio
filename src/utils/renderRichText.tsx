import React from 'react';
import katex from 'katex';

/**
 * Safely renders inline formatting:
 * - KaTeX math: $...$
 * - Bold: **...**
 * - Italic: *...*
 * - Underline: __...__
 * - Highlight: ==...==
 * - Inline code: `...`
 */
export function RichText({ text, className = '' }: { text: string; className?: string }) {
  if (!text) return null;

  // Split by lines first so multi-line cards render cleanly
  const lines = text.split('\n');

  return (
    <span className={className}>
      {lines.map((line, li) => (
        <React.Fragment key={li}>
          {li > 0 && <br />}
          {parseInlineTokens(line)}
        </React.Fragment>
      ))}
    </span>
  );
}

function parseInlineTokens(input: string): React.ReactNode[] {
  const tokenRegex = /(\$[^$\n]+\$|\*\*[^*]+\*\*|==[^=]+==|__[^_]+__|`[^`]+`|\*[^*\n]+\*)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      parts.push(input.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('$') && token.endsWith('$')) {
      const expr = token.slice(1, -1);
      try {
        const html = katex.renderToString(expr, { throwOnError: false, displayMode: false });
        parts.push(<span key={key++} dangerouslySetInnerHTML={{ __html: html }} />);
      } catch {
        parts.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('==') && token.endsWith('==')) {
      parts.push(
        <mark key={key++} className="rounded px-1 bg-[var(--amber-soft)] text-[var(--ink)]">
          {token.slice(2, -2)}
        </mark>
      );
    } else if (token.startsWith('__') && token.endsWith('__')) {
      parts.push(
        <span key={key++} className="underline decoration-[var(--accent)] decoration-2 underline-offset-2">
          {token.slice(2, -2)}
        </span>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded px-1.5 py-0.5 text-[0.88em] font-mono-num bg-[var(--surface-muted)] border border-[var(--border)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    parts.push(input.slice(lastIndex));
  }
  return parts;
}
