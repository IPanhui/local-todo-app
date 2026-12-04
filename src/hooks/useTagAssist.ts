import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { extractTags, normalizeTag, tagDistance, TagSummary } from '../utils/tags';

export interface TagToken {
  start: number;
  end: number;
  text: string;
}

export interface TagCorrection {
  original: string;
  suggestion: string;
}

// Cache AI tag suggestions per task content so repeat `#` typing is instant.
const AI_SUGGEST_CACHE = new Map<string, { at: number; tags: string[] }>();
const AI_SUGGEST_TTL = 5 * 60 * 1000;

function aiCacheKey(ctx: { title?: string; body?: string } | undefined): string {
  return `${(ctx?.title || '').trim()}|${(ctx?.body || '').trim().slice(0, 300)}`;
}

/**
 * Remove the in-progress `#tag` being typed from the AI context so the cache key
 * stays the same while typing a new tag (otherwise every keystroke re-runs the AI).
 */
function stripTokenFromContext(
  ctx: { title?: string; body?: string; listName?: string },
  tokenText: string
): { title?: string; body?: string; listName?: string } {
  if (!tokenText) return ctx;
  const clean = (value?: string) => {
    if (!value) return value;
    return value.split(tokenText).join('').replace(/\s{2,}/g, ' ').trim();
  };
  return { ...ctx, title: clean(ctx.title), body: clean(ctx.body) };
}

async function requestTagSuggestions(
  ctx: { title?: string; body?: string; listName?: string } | undefined,
  tags: TagSummary[],
  signal?: AbortSignal,
  exclude?: string[]
): Promise<string[]> {
  try {
    const res = await fetch('/api/agent/suggest-tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        title: ctx?.title || '',
        body: ctx?.body || '',
        listName: ctx?.listName || '',
        existingTags: tags.map((t) => t.tag),
        limit: 5,
        exclude: exclude && exclude.length > 0 ? exclude : undefined,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { available?: boolean; tags?: string[] };
    return Array.isArray(data?.tags) ? data.tags : [];
  } catch {
    return [];
  }
}

/** Warm the cache when a task opens so the first `#` is instant. */
export async function prefetchTagSuggestions(
  ctx: { title?: string; body?: string; listName?: string },
  tags: TagSummary[]
): Promise<void> {
  if (tags.length === 0) return;
  const key = aiCacheKey(ctx);
  const cached = AI_SUGGEST_CACHE.get(key);
  if (cached && Date.now() - cached.at < AI_SUGGEST_TTL) return;
  const result = await requestTagSuggestions(ctx, tags);
  AI_SUGGEST_CACHE.set(key, { at: Date.now(), tags: result });
}

/** Finds the `#token` right before the caret, if any (a lone `#` counts). */
function getTagToken(value: string, caret: number): TagToken | null {
  const before = value.slice(0, caret);
  const hash = before.lastIndexOf('#');
  if (hash < 0) return null;
  const between = value.slice(hash + 1, caret);
  if (/[\s#]/.test(between)) return null;
  if (hash > 0 && !/\s/.test(value[hash - 1])) return null;
  return { start: hash, end: caret, text: value.slice(hash, caret) };
}

/**
 * Tag helpers for a title input: `#` autocomplete (↑↓ / Enter / Tab) and a
 * typo suggestion bubble for hashtags that are close to an existing tag.
 */
export function useTagAssist<T extends HTMLInputElement | HTMLTextAreaElement>(options: {
  value: string;
  tags: TagSummary[];
  onChange: (next: string) => void;
  inputRef: React.RefObject<T | null>;
  /** True for a dedicated "new tag" input: the whole value is treated as one tag. */
  treatAsTagInput?: boolean;
  /** Ask the local AI for relevant existing tags (only used when enabled). */
  aiEnabled?: boolean;
  aiContext?: { title?: string; body?: string; listName?: string };
  /** Run the AI suggestion even without a `#` token (tag pickers). */
  aiAlways?: boolean;
}) {
  const {
    value,
    tags,
    onChange,
    inputRef,
    treatAsTagInput = false,
    aiEnabled = false,
    aiContext,
    aiAlways = false,
  } = options;
  const [token, setToken] = useState<TagToken | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [correction, setCorrection] = useState<TagCorrection | null>(null);
  const dismissed = useRef<Set<string>>(new Set());
  const [aiItems, setAiItems] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const aiContextRef = useRef(aiContext);
  aiContextRef.current = aiContext;

  const items = useMemo(() => {
    if (!token) return [];
    const query = token.text.replace(/^#/, '').toLowerCase();
    const list = query ? tags.filter((t) => t.tag.toLowerCase().includes(query)) : tags;
    return list.filter((t) => t.tag.toLowerCase() !== token.text.toLowerCase()).slice(0, 6);
  }, [token, tags]);

  const syncToken = useCallback(() => {
    const el = inputRef.current;
    if (!el || document.activeElement !== el) {
      setToken(null);
      return;
    }
    const caret = el.selectionStart ?? el.value.length;
    setToken(getTagToken(el.value, caret));
    setActiveIndex(0);
  }, [inputRef]);

  const close = useCallback(() => setToken(null), []);

  const applyTag = useCallback(
    (tag: string) => {
      if (!token) return;
      const nextValue = value.slice(0, token.start) + tag + value.slice(token.end);
      onChange(nextValue);
      setToken(null);
      const caret = token.start + tag.length;
      window.setTimeout(() => {
        const target = inputRef.current;
        if (!target) return;
        target.focus();
        try {
          target.setSelectionRange(caret, caret);
        } catch {
          // ignore
        }
      }, 0);
    },
    [token, value, onChange, inputRef]
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!token || items.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % items.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + items.length) % items.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applyTag(items[activeIndex].tag);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setToken(null);
      }
    },
    [token, items, activeIndex, applyTag]
  );

  // Idle typo check: unknown hashtag close to a known one → suggestion bubble.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const known = new Map(tags.map((t) => [t.tag.toLowerCase(), t.tag]));
      const candidates = extractTags(value);
      if (treatAsTagInput) {
        const whole = normalizeTag(value);
        if (whole.length >= 2 && !candidates.some((t) => t.toLowerCase() === whole.toLowerCase())) {
          candidates.push(whole);
        }
      }
      const unknowns = candidates.filter(
        (t) => !known.has(t.toLowerCase()) && !dismissed.current.has(t.toLowerCase())
      );
      let best: { correction: TagCorrection; distance: number } | null = null;
      for (const tag of unknowns) {
        for (const knownTag of tags) {
          if (knownTag.tag.toLowerCase() === tag.toLowerCase()) continue;
          const distance = tagDistance(tag.toLowerCase(), knownTag.tag.toLowerCase());
          const threshold = Math.max(1, Math.floor(tag.length / 3));
          if (distance <= threshold && (!best || distance < best.distance)) {
            best = { correction: { original: tag, suggestion: knownTag.tag }, distance };
          }
        }
      }
      setCorrection(best ? best.correction : null);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [value, tags, treatAsTagInput]);

  // AI suggestions (existing tags only). Cached per task content; prefetched on task open.
  useEffect(() => {
    setAiItems([]);
    setAiAvailable(false);
    if (!aiEnabled || (!aiAlways && !token)) {
      setAiLoading(false);
      return;
    }
    const rawCtx = aiContextRef.current || {};
    const ctx = stripTokenFromContext(rawCtx, token?.text || '');
    const key = aiCacheKey(ctx);
    const cached = AI_SUGGEST_CACHE.get(key);
    if (cached && cached.tags.length > 0 && Date.now() - cached.at < AI_SUGGEST_TTL) {
      setAiItems(cached.tags);
      setAiAvailable(cached.tags.length > 0);
      setAiLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setAiLoading(true);
      const suggested = await requestTagSuggestions(ctx, tags, controller.signal);
      if (controller.signal.aborted) return;
      if (suggested.length > 0) {
        AI_SUGGEST_CACHE.set(key, { at: Date.now(), tags: suggested });
      }
      setAiAvailable(suggested.length > 0);
      setAiItems(suggested);
      setAiLoading(false);
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [token, aiEnabled, aiAlways, tags]);

  /** Ask the AI for a different batch ("换一批"). */
  const refreshAi = useCallback(() => {
    if (!aiEnabled) return;
    const ctx = stripTokenFromContext(aiContextRef.current || {}, token?.text || '');
    const key = aiCacheKey(ctx);
    const exclude = aiItems;
    AI_SUGGEST_CACHE.delete(key);
    setAiLoading(true);
    void requestTagSuggestions(ctx, tags, undefined, exclude).then((suggested) => {
      if (suggested.length > 0) {
        AI_SUGGEST_CACHE.set(key, { at: Date.now(), tags: suggested });
      } else {
        AI_SUGGEST_CACHE.delete(key);
      }
      setAiItems(suggested);
      setAiAvailable(suggested.length > 0);
      setAiLoading(false);
    });
  }, [aiEnabled, tags, aiItems, token]);

  const applyCorrection = useCallback(() => {    if (!correction) return;
    if (treatAsTagInput) {
      onChange(correction.suggestion);
      setCorrection(null);
      return;
    }
    const escaped = correction.original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'gi');
    onChange(value.replace(re, (_match, prefix: string) => `${prefix}${correction.suggestion}`));
    setCorrection(null);
  }, [correction, value, onChange, treatAsTagInput]);

  const dismissCorrection = useCallback(() => {
    if (correction) dismissed.current.add(correction.original.toLowerCase());
    setCorrection(null);
  }, [correction]);

  return {
    token,
    items,
    activeIndex,
    syncToken,
    close,
    onKeyDown,
    applyTag,
    correction,
    applyCorrection,
    dismissCorrection,
    aiItems,
    aiLoading,
    aiAvailable,
    refreshAi,
  };
}
