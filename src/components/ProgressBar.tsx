import React, { useCallback, useRef } from 'react';
import { normalizeProgress, progressColor } from '../utils/progress';

interface ProgressBarProps {
  value: number;
  /** When provided the bar becomes draggable (snaps to 0/25/50/75/100). */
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

  const percent = normalizeProgress(value);
  const color = progressColor(percent);

  const applyFromClientX = useCallback((clientX: number) => {
    const el = barRef.current;
    const handler = onChangeRef.current;
    if (!el || !handler) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    const clamped = Math.max(0, Math.min(100, raw));
    const snapped = Math.round(clamped / 25) * 25;
    handler(snapped);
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
    applyFromClientX(e.clientX);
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
    applyFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const interactive = Boolean(onChange);

  return (
    <span
      ref={barRef}
      onPointerDown={interactive ? handlePointerDown : undefined}
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerUp={interactive ? handlePointerUp : undefined}
      onPointerCancel={interactive ? handlePointerUp : undefined}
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
        className="block h-full rounded-full transition-[width] duration-150 ease-out"
        style={{ width: `${percent}%`, backgroundColor: color }}
      />
    </span>
  );
};
