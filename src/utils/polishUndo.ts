/**
 * One-level "undo AI polish" history, shared by every note/title editor.
 *
 * Why a module-level store instead of component state:
 * - the detail panel is reused when switching tasks (component state leaks across tasks);
 * - the zoomed note editor unmounts when closed, so its local state is lost entirely.
 * Entries are keyed by task id, so an undo can only ever restore that task's own text.
 */

export type PolishKind = 'title' | 'note';

type Entry = { title?: string; note?: string };
type Snapshot = Record<string, Entry>;

const MAX_TASKS = 30;
const MAX_TEXT_CHARS = 20000;
const STORAGE_KEY = 'todo-polish-undo-v1';

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let snapshot: Snapshot = {};

function persist(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // storage may be unavailable or full: undo simply won't survive a restart
  }
}

function restore(): void {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Snapshot;
    for (const [taskId, entry] of Object.entries(parsed || {})) {
      if (!taskId || !entry || typeof entry !== 'object') continue;
      const clean: Entry = {};
      if (typeof entry.title === 'string') clean.title = entry.title.slice(0, MAX_TEXT_CHARS);
      if (typeof entry.note === 'string') clean.note = entry.note.slice(0, MAX_TEXT_CHARS);
      if (clean.title !== undefined || clean.note !== undefined) entries.set(taskId, clean);
    }
    trim();
    snapshot = Object.fromEntries(entries);
  } catch {
    // ignore corrupt storage
  }
}

function emit(): void {
  snapshot = Object.fromEntries(entries);
  persist();
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

function trim(): void {
  while (entries.size > MAX_TASKS) {
    const oldest = entries.keys().next();
    if (oldest.done) break;
    entries.delete(oldest.value);
  }
}

restore();

export function subscribePolishUndo(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPolishUndoSnapshot(): Snapshot {
  return snapshot;
}

/** Remember the pre-polish text for one task (one level per kind). */
export function rememberPolishUndo(taskId: string, kind: PolishKind, text: string): void {
  if (!taskId) return;
  const safe = (text || '').slice(0, MAX_TEXT_CHARS);
  entries.set(taskId, { ...(entries.get(taskId) || {}), [kind]: safe });
  trim();
  emit();
}

/** Drop the stored undo for one task/kind (after it was used). */
export function forgetPolishUndo(taskId: string, kind: PolishKind): void {
  const entry = entries.get(taskId);
  if (!entry) return;
  delete entry[kind];
  if (entry.title === undefined && entry.note === undefined) entries.delete(taskId);
  emit();
}

export function getPolishUndo(taskId: string, kind: PolishKind): string | undefined {
  return entries.get(taskId)?.[kind];
}
