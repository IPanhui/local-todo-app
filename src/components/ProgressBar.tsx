import React, { useCallback, useRef, useState } from 'react';
import { normalizeProgress, progressColor } from '../utils/progress';

interface ProgressBarProps {
  value: number;
  /** When provided the bar becomes draggable (follows the pointer, snaps on release). */
  onChange?: (value: number) => void;
  darkMode?: boolean;
  className?: string;
  height?: number;
  title?: string;
}

/** Thin coloured progress bar; optional horizontal drag to change the level. */
export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  onChange,
  darkMode = false,
  className = '',
  height = 6,
  title,
}) => {
  const barRef = useRef<HTMLSpanElement | null>(null);
  const draggingRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  /** Continuous percentage while dragging, so the fill tracks the pointer. */
  const [dragPercent, setDragPercent] = useState<number | null>(null);

  const percent = normalizeProgress(value);
  const displayPercent = dragPercent ?? percent;
  const color = progressColor(displayPercent);

  const percentAt = useCallback((clientX: number): number | null => {
    const el = barRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    return Math.max(0, Math.min(100, raw));
  }, []);

  const commit = useCallback((pct: number | null) => {
    const handler = onChangeRef.current;
    if (!handler) return;
    const effective = pct ?? 0;
    handler(Math.round(effective / 25) * 25);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!onChangeRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    draggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // capture is best-effort
    }
    setDragPercent(percentAt(e.clientX));
    // Swallow the click that follows the drag so the surrounding row button never fires.
    const swallow = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!draggingRef.current) return;
    e.preventDefault();
    const pct = percentAt(e.clientX);
    if (pct !== null) setDragPercent(pct);
  };

  const finishDrag = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const pct = percentAt(e.clientX) ?? dragPercent;
    setDragPercent(null);
    commit(pct);
  };

  const interactive = Boolean(onChange);

  return (
    <span
      ref={barRef}
      onPointerDown={interactive ? handlePointerDown : undefined}
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerUp={interactive ? finishDrag : undefined}
      onPointerCancel={interactive ? finishDrag : undefined}
      role={interactive ? 'slider' : undefined}
      aria-label={interactive ? title : undefined}
      aria-valuenow={interactive ? percent : undefined}
      aria-valuemin={interactive ? 0 : undefined}
      aria-valuemax={interactive ? 100 : undefined}
      title={title}
      className={`relative inline-block rounded-full overflow-hidden align-middle ${
        interactive ? 'cursor-grab active:cursor-grabbing touch-none select-none' : ''
      } ${className}`}
      style={{
        height,
        backgroundColor: darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.10)',
      }}
    >
      <span
        className={`block h-full rounded-full ${draggingRef.current ? '' : 'transition-[width] duration-150 ease-out'}`}
        style={{ width: `${displayPercent}%`, backgroundColor: color }}
      />
    </span>
  );
};
