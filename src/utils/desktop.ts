/** Thin wrappers around the Electron preload bridge, with browser fallbacks. */

interface DesktopApi {
  openExternal?: (url: string) => Promise<{ ok: boolean; error?: string }>;
  saveTextFile?: (payload: {
    content: string;
    defaultName?: string;
    filters?: { name: string; extensions: string[] }[];
  }) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
}

function api(): DesktopApi | undefined {
  return (window as unknown as { electronAPI?: DesktopApi }).electronAPI;
}

/** Open a URL in the system browser (fallback: a new browser tab). */
export function openExternalUrl(url: string): void {
  const target = (url || '').trim();
  if (!target) return;
  const bridge = api();
  if (bridge?.openExternal) {
    void bridge.openExternal(target);
    return;
  }
  window.open(target, '_blank', 'noopener,noreferrer');
}

export interface SaveTextResult {
  ok: boolean;
  path?: string;
  canceled?: boolean;
  error?: string;
}

/** Save text to a user-chosen file (native dialog in Electron, download in browser). */
export async function saveTextFile(content: string, defaultName: string): Promise<SaveTextResult> {
  const bridge = api();
  if (bridge?.saveTextFile) {
    return bridge.saveTextFile({ content, defaultName });
  }
  try {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = defaultName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
