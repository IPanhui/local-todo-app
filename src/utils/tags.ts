/** Hashtag helpers: tags live inline in task titles, Microsoft To Do style (#退休). */

const TAG_SPLIT = /(#[\w\u4e00-\u9fa5_-]+)/g;

export interface TagSummary {
  tag: string;
  count: number;
}

export function extractTags(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(TAG_SPLIT)) {
    const tag = match[1];
    if (!tag || tag.length < 2) continue;
    if (!out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out;
}

export function normalizeTag(tag: string): string {
  const t = tag.trim().replace(/\s+/g, '');
  if (!t) return '';
  return t.startsWith('#') ? t : `#${t}`;
}

export function hasTag(text: string, tag: string): boolean {
  const target = normalizeTag(tag).toLowerCase();
  return extractTags(text).some((t) => t.toLowerCase() === target);
}

export function addTagToTitle(title: string, tag: string): string {
  const normalized = normalizeTag(tag);
  if (!normalized) return title;
  if (hasTag(title, normalized)) return title;
  const trimmed = title.trimEnd();
  return `${trimmed} ${normalized}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function removeTagFromTitle(title: string, tag: string): string {
  const normalized = normalizeTag(tag);
  if (!normalized) return title;
  const re = new RegExp(`(^|\\s)${escapeRegExp(normalized)}(?=\\s|$)`, 'gi');
  return title
    .replace(re, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Replace one hashtag occurrence with another (used by the typo suggestion). */
export function replaceTagInTitle(title: string, from: string, to: string): string {
  const source = normalizeTag(from);
  const target = normalizeTag(to);
  if (!source || !target) return title;
  const re = new RegExp(`(^|\\s)${escapeRegExp(source)}(?=\\s|$)`, 'gi');
  return title.replace(re, (match, prefix: string) => `${prefix}${target}`);
}

/** Levenshtein distance, used to spot mistyped hashtags. */
export function tagDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** All distinct tags used across tasks, most used first. */
export function collectTags(tasks: { title: string }[]): TagSummary[] {
  const map = new Map<string, TagSummary>();
  for (const task of tasks) {
    for (const tag of extractTags(task.title)) {
      const key = tag.toLowerCase();
      const current = map.get(key);
      if (current) current.count += 1;
      else map.set(key, { tag, count: 1 });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-Hans-CN')
  );
}
