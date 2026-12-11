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

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let snapshot: Snapshot = {};

function emit(): void {
  snapshot = Object.fromEntries(entries);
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
  entries.set(taskId, { ...(entries.get(taskId) || {}), [kind]: text });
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
