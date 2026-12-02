/**
 * Converts AI replies that may contain Markdown syntax into clean, readable plain text
 * without raw `#`, `**`, backtick fences, or link brackets.
 */
export function stripMarkdownToPlainText(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n/g, '\n');

  // Unwrap fenced code blocks (keep inner code, drop ```lang markers)
  text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_m, inner: string) => inner.trimEnd());
  text = text.replace(/```/g, '');

  // Convert markdown links [label](url) -> label (url) or label if identical
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_m, label: string, url: string) =>
    label.trim() === url.trim() ? url : `${label} (${url})`
  );

  // Strip inline code backticks and emphasis markers
  text = text.replace(/`([^`\n]+)`/g, '$1');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '$1');
  text = text.replace(/__([^_\n]+)__/g, '$1');
  text = text.replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, '$1$2');
  text = text.replace(/~~([^~\n]+)~~/g, '$1');

  // Clean line-level markdown markers (headings, blockquotes, horizontal rules, markdown bullets)
  const lines = text.split('\n').map((line) => {
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      return '';
    }
    let next = line.replace(/^\s{0,3}#{1,6}\s+/, '');
    next = next.replace(/^\s*>\s?/, '');
    next = next.replace(/^(\s*)[-*+]\s+/, '$1• ');
    return next;
  });

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export const CLI_WHITELIST_ORDER = [
  'codex',
  'codebuddy',
  'claude',
  'dsh',
  'antigravity',
] as const;

export function normalizeCliOrder(order?: readonly string[]): string[] {
  const validSet = new Set<string>(CLI_WHITELIST_ORDER);
  const seen = new Set<string>();
  const normalized: string[] = [];
  if (Array.isArray(order)) {
    for (const item of order) {
      if (validSet.has(item) && !seen.has(item)) {
        seen.add(item);
        normalized.push(item);
      }
    }
  }
  for (const fallback of CLI_WHITELIST_ORDER) {
    if (!seen.has(fallback)) {
      normalized.push(fallback);
    }
  }
  return normalized;
}

