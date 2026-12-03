import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const DB_FILE = 'todo-db.json';

/** Share/save a JSON backup through the native share sheet (Android). */
export async function shareJsonBackup(filename: string, json: string): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const res = await Filesystem.writeFile({
    path: filename,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    data: json,
  });
  await Share.share({ title: '导出 To Do 备份', url: res.uri });
  return true;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function readDbFile(): Promise<{ exists: boolean; data?: unknown }> {
  try {
    const res = await Filesystem.readFile({
      path: DB_FILE,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
    const text = typeof res.data === 'string' ? res.data : '';
    if (!text) return { exists: false };
    return { exists: true, data: JSON.parse(text) };
  } catch {
    return { exists: false };
  }
}

async function writeDbFile(text: string): Promise<void> {
  await Filesystem.writeFile({
    path: DB_FILE,
    directory: Directory.Data,
    encoding: Encoding.UTF8,
    data: text,
    recursive: true,
  });
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

/**
 * On Android/iOS (Capacitor) there is no Express server, so route the few
 * `/api/*` calls the store makes to a local JSON file instead.
 * Desktop (Electron) is untouched: this only runs on native platforms.
 */
export function installMobileApi(): void {
  if (!Capacitor.isNativePlatform()) return;

  // EventSource is only for desktop/multi-window sync; silence it on mobile.
  const w = window as unknown as { EventSource?: unknown };
  if (typeof w.EventSource !== 'undefined') {
    class NoopEventSource {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      constructor(public url: string) {}
      addEventListener(): void {}
      removeEventListener(): void {}
      close(): void {}
    }
    w.EventSource = NoopEventSource;
  }

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = requestUrl(input);
    let path = rawUrl;
    try {
      if (/^https?:/i.test(rawUrl)) {
        const u = new URL(rawUrl);
        path = u.pathname + u.search;
      }
    } catch {
      // keep rawUrl
    }
    const method = (
      init?.method ||
      (typeof input === 'object' && input && 'method' in input ? input.method : 'GET')
    ).toUpperCase();

    if (path.startsWith('/api/db')) {
      if (method === 'GET') {
        const { exists, data } = await readDbFile();
        return jsonResponse({ dbPath: 'Android 本地存储 / todo-db.json', exists, data });
      }
      if (method === 'PUT' || method === 'POST') {
        if (typeof init?.body === 'string') await writeDbFile(init.body);
        return jsonResponse({ ok: true });
      }
    }

    if (path.startsWith('/api/attachments')) {
      return jsonResponse({ error: '手机版暂不支持附件' }, 404);
    }

    if (path.startsWith('/api/events')) {
      return jsonResponse({ ok: false }, 404);
    }

    return originalFetch(input, init);
  };
}
