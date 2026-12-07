/** Manual task progress: five stops (0 / 25 / 50 / 75 / 100). */
export const PROGRESS_STEPS = [0, 25, 50, 75, 100] as const;

/** Snap any value to the nearest supported step. */
export function normalizeProgress(value?: number | null): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  if (numeric >= 100) return 100;
  if (numeric <= 25) return 25;
  if (numeric <= 50) return 50;
  if (numeric <= 75) return 75;
  return 100;
}

/** Colour for a progress value: grey → blue → cyan → orange → green. */
export function progressColor(value?: number | null): string {
  switch (normalizeProgress(value)) {
    case 25:
      return '#2564cf';
    case 50:
      return '#00b7c3';
    case 75:
      return '#ca5010';
    case 100:
      return '#107c10';
    default:
      return '#a19f9d';
  }
}

export function progressLabel(value?: number | null): string {
  return `${normalizeProgress(value)}%`;
}
