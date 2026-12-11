/**
 * Configurable keyboard shortcuts.
 *
 * Defaults mirror the previous hard-coded handlers so existing users keep the same keys;
 * users can re-bind each action in Settings → 常规 → 快捷键.
 */

export type ShortcutId =
  | 'newTask'
  | 'search'
  | 'ai'
  | 'complete'
  | 'important'
  | 'myDay'
  | 'delete'
  | 'selectAll'
  | 'toggleMini';

export interface ShortcutDef {
  id: ShortcutId;
  label: string;
  /** Default combo, canonical form (see `normalizeCombo`). */
  def: string;
}

export const SHORTCUT_DEFS: ShortcutDef[] = [
  { id: 'newTask', label: '新建任务', def: 'N' },
  { id: 'search', label: '搜索', def: 'Ctrl+F' },
  { id: 'ai', label: '打开 AI 助手', def: 'Ctrl+J' },
  { id: 'complete', label: '完成 / 取消完成', def: 'Ctrl+D' },
  { id: 'important', label: '标记重要', def: 'Ctrl+I' },
  { id: 'myDay', label: '添加到我的一天', def: 'Ctrl+T' },
  { id: 'delete', label: '删除任务', def: 'Delete' },
  { id: 'selectAll', label: '全选可见任务', def: 'Ctrl+A' },
  { id: 'toggleMini', label: '切换小窗模式', def: 'Ctrl+Shift+M' },
];

const MOD_ORDER = ['Ctrl', 'Alt', 'Shift'] as const;

const KEY_ALIASES: Record<string, string> = {
  esc: 'Escape',
  escape: 'Escape',
  del: 'Delete',
  delete: 'Delete',
  backspace: 'Backspace',
  space: 'Space',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  enter: 'Enter',
  tab: 'Tab',
};

function canonicalKey(raw: string): string {
  const lower = raw.toLowerCase();
  if (KEY_ALIASES[lower]) return KEY_ALIASES[lower];
  if (raw.length === 1) return raw.toUpperCase();
  return raw;
}

/** Canonicalise "ctrl+shift+m" → "Ctrl+Shift+M". Returns '' for empty input. */
export function normalizeCombo(input: string | null | undefined): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  const parts = trimmed.split('+').map((p) => p.trim()).filter(Boolean);
  const mods: string[] = [];
  let key = '';
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'control' || lower === 'cmd' || lower === 'meta') {
      if (!mods.includes('Ctrl')) mods.push('Ctrl');
    } else if (lower === 'alt' || lower === 'option') {
      if (!mods.includes('Alt')) mods.push('Alt');
    } else if (lower === 'shift') {
      if (!mods.includes('Shift')) mods.push('Shift');
    } else {
      key = canonicalKey(part);
    }
  }
  if (!key) return '';
  const orderedMods = MOD_ORDER.filter((m) => mods.includes(m));
  return [...orderedMods, key].join('+');
}

/** Read the pressed combo from a keyboard event; null for bare modifier presses. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  const key = e.key;
  if (!key || key === 'Dead') return null;
  if (['Control', 'Alt', 'Shift', 'Meta', 'OS'].includes(key)) return null;
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  let name = key;
  if (name === 'Esc') name = 'Escape';
  if (name === ' ') name = 'Space';
  const keyPart = name.length === 1 ? name.toUpperCase() : name;
  return normalizeCombo([...mods, keyPart].join('+'));
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  const wanted = normalizeCombo(combo);
  if (!wanted) return false;
  return comboFromEvent(e) === wanted;
}

/** Effective combos: defaults overridden by the user's settings, with empty ones disabled. */
export function resolveShortcuts(
  overrides: Partial<Record<ShortcutId, string>> | undefined
): Record<ShortcutId, string> {
  const result = {} as Record<ShortcutId, string>;
  for (const def of SHORTCUT_DEFS) {
    const stored = overrides?.[def.id];
    result[def.id] = stored === undefined ? def.def : normalizeCombo(stored);
  }
  return result;
}

/** Human-readable form for UI hints (e.g. "Ctrl+Shift+M" → same, but ⌘ on macOS handled by caller). */
export function shortcutLabel(combo: string): string {
  const normalized = normalizeCombo(combo);
  return normalized || '未设置';
}
