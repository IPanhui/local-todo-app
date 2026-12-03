import { useEffect } from 'react';

interface ScrollAnimState {
  current: number;
  target: number;
  rafId: number | null;
  lastTs: number;
  /** Cached scroll range so we don't force layout on every animation frame. */
  maxScroll: number;
}

function isScrollableY(el: HTMLElement): boolean {
  if (el.scrollHeight <= el.clientHeight + 2) return false;
  const style = window.getComputedStyle(el);
  const oy = style.overflowY;
  return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
}

function findScrollContainer(startTarget: EventTarget | null): HTMLElement | null {
  let node = startTarget instanceof HTMLElement ? startTarget : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.tagName === 'SELECT') return null;
    if (isScrollableY(node)) return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * Adds inertial smooth mouse-wheel gliding across overflow-y scroll containers
 * while preserving native precision trackpad physics, zoom shortcuts, and <select> menus.
 *
 * Performance note: the previous implementation read `scrollHeight`/`clientHeight`
 * on every requestAnimationFrame, which forced synchronous layout ("layout thrash")
 * over very large lists (completed tasks, chat history) and caused visible jank.
 * We now measure the scroll range once per wheel gesture and cache it.
 */
export function useSmoothWheelScroll(): void {
  useEffect(() => {
    const animMap = new WeakMap<HTMLElement, ScrollAnimState>();

    const onWheel = (e: WheelEvent) => {
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (Math.abs(e.deltaY) < 0.5) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      // Skip precision touchpads that already stream tiny sub-18px pixel deltas
      if (e.deltaMode === 0 && Math.abs(e.deltaY) < 18) return;

      const container = findScrollContainer(e.target);
      if (!container) return;

      // Measure once per gesture instead of every frame.
      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      if (maxScroll <= 0) return;

      let deltaPx = e.deltaY;
      if (e.deltaMode === 1) {
        deltaPx = e.deltaY * 36;
      } else if (e.deltaMode === 2) {
        deltaPx = e.deltaY * container.clientHeight * 0.85;
      }

      const curTop = container.scrollTop;
      const existing = animMap.get(container);
      const baseTarget =
        existing && existing.rafId !== null ? existing.target : curTop;
      const nextTarget = Math.max(0, Math.min(maxScroll, baseTarget + deltaPx));

      if (Math.abs(nextTarget - curTop) < 0.5 && Math.abs(baseTarget - curTop) < 0.5) {
        return;
      }

      e.preventDefault();

      const state: ScrollAnimState = existing || {
        current: curTop,
        target: nextTarget,
        rafId: null,
        lastTs: performance.now(),
        maxScroll,
      };

      if (state.rafId === null) {
        state.current = curTop;
        state.lastTs = performance.now();
        state.maxScroll = maxScroll;
      }
      state.target = nextTarget;
      animMap.set(container, state);

      if (state.rafId === null) {
        const tick = (now: number) => {
          const dt = Math.min(0.05, Math.max(0.001, (now - state.lastTs) / 1000));
          state.lastTs = now;

          // Clamp against the cached range; no layout reads in the hot loop.
          state.target = Math.max(0, Math.min(state.maxScroll, state.target));

          const diff = state.target - state.current;
          if (Math.abs(diff) <= 0.6) {
            container.scrollTop = state.target;
            state.current = state.target;
            state.rafId = null;
            return;
          }

          // Frame-rate independent exponential smoothing
          const alpha = 1 - Math.exp(-15 * dt);
          state.current += diff * alpha;
          container.scrollTop = state.current;
          state.rafId = window.requestAnimationFrame(tick);
        };

        state.rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('wheel', onWheel);
    };
  }, []);
}
