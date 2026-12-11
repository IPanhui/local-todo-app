import { useRef } from 'react';

/**
 * Multi-step undo / redo for a controlled text field.
 *
 * Snapshots are pushed at most once per `groupMs` so a burst of typing undoes as one
 * step instead of one character at a time.
 *
 * Shortcuts: Ctrl/Cmd+Z = 撤回, Ctrl/Cmd+Shift+Z 或 Ctrl+Y = 反撤回（重做）。
 */
export function useFieldUndo(
  value: string,
  onChange: (next: string) => void,
  max = 20,
  groupMs = 800
) {
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const lastPushRef = useRef(0);

  const apply = (next: string) => {
    const now = Date.now();
    if (now - lastPushRef.current > groupMs) {
      if (next !== value) {
        undoStackRef.current.push(value);
        if (undoStackRef.current.length > max) undoStackRef.current.shift();
        redoStackRef.current = [];
      }
    }
    lastPushRef.current = now;
    onChange(next);
  };

  const undo = (): boolean => {
    const prev = undoStackRef.current.pop();
    if (prev === undefined) return false;
    redoStackRef.current.push(value);
    if (redoStackRef.current.length > max) redoStackRef.current.shift();
    lastPushRef.current = 0;
    onChange(prev);
    return true;
  };

  const redo = (): boolean => {
    const next = redoStackRef.current.pop();
    if (next === undefined) return false;
    undoStackRef.current.push(value);
    if (undoStackRef.current.length > max) undoStackRef.current.shift();
    lastPushRef.current = 0;
    onChange(next);
    return true;
  };

  const onKeyDown = (e: React.KeyboardEvent): boolean => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return false;
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) {
      e.preventDefault();
      undo();
      return true;
    }
    if ((key === 'z' && e.shiftKey) || key === 'y') {
      e.preventDefault();
      redo();
      return true;
    }
    return false;
  };

  return { apply, undo, redo, onKeyDown };
}
