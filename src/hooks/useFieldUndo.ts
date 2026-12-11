import { useRef } from 'react';

/**
 * Multi-step undo for a controlled text field.
 *
 * Snapshots are pushed at most once per `groupMs` so a burst of typing undoes as one
 * step instead of one character at a time. Ctrl/Cmd+Z restores the previous snapshot.
 */
export function useFieldUndo(
  value: string,
  onChange: (next: string) => void,
  max = 20,
  groupMs = 800
) {
  const stackRef = useRef<string[]>([]);
  const lastPushRef = useRef(0);

  const apply = (next: string) => {
    const now = Date.now();
    if (now - lastPushRef.current > groupMs) {
      // Only record a real edit, not an identical value.
      if (next !== value) {
        stackRef.current.push(value);
        if (stackRef.current.length > max) stackRef.current.shift();
      }
    }
    lastPushRef.current = now;
    onChange(next);
  };

  const undo = (): boolean => {
    const prev = stackRef.current.pop();
    if (prev === undefined) return false;
    onChange(prev);
    return true;
  };

  const onKeyDown = (e: React.KeyboardEvent): boolean => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
      return true;
    }
    return false;
  };

  return { apply, undo, onKeyDown };
}
