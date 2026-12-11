import express from 'express';
import cors from 'cors';
import multer from 'multer';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TaskAttachment, TodoDatabase, TodoTask } from '../src/types/todo.js';
import {
  getActiveStoragePaths,
  migrateOrSwitchStorageDir,
  resolveTodoFolder,
  STORAGE_CONFIG_FILE,
} from './storage-config.js';
import {
  completeTaskInDb,
  createListInDb,
  createTaskInDb,
  deleteTaskInDb,
  getSummary,
  loadDb,
  normalizeDb,
  purgeExpiredTrashInDb,
  queryTasks,
  resolveList,
  saveDbAtomic,
  uid,
  updateTaskInDb,
} from './todo-store.js';
import {
  confirmPendingAgentActions,
  handleAgentChatTurn,
  suggestTagsWithAi,
  polishTextWithAi,
  decomposeTasksWithAi,
  startTagSuggestionPrefetcher,
  loadAgentHistory,
  saveAgentHistory,
  scanLocalAgentClis,
  type AgentServerContext,
} from './agent-service.js';
import {
  getAgentLogPath,
  logAgent,
  logAgentBootSnapshot,
  readAgentLogTail,
} from './agent-log.js';

const currentDir =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(currentDir, '..');
const DIST_DIR = process.env.TODO_DIST_DIR || path.join(ROOT_DIR, 'dist');

let storagePaths = getActiveStoragePaths(ROOT_DIR);

const app = express();
const PORT = Number(process.env.PORT) || 3456;

app.use(cors());
app.use(express.json({ limit: '25mb' }));

// --- SSE Real-Time Sync Clients ---
const sseClients = new Set<express.Response>();

function broadcastDbUpdate(db: TodoDatabase, sourceClientId?: string) {
  const payload = JSON.stringify({
    lastUpdated: db.lastUpdated,
    sourceClientId: sourceClientId || null,
  });
  for (const res of sseClients) {
    res.write(`event: db-updated\ndata: ${payload}\n\n`);
  }
}

// --- External writer detection (CLI / MCP / other tools edit todo-db.json directly) ---
let lastSelfWriteAt = 0;
let dbWatchTarget = '';
let lastDbMtime = 0;
let lastDbSize = -1;

function primeDbWatcher(): void {
  dbWatchTarget = storagePaths.dbFile;
  try {
    const st = fs.statSync(dbWatchTarget);
    lastDbMtime = st.mtimeMs;
    lastDbSize = st.size;
  } catch {
    lastDbMtime = 0;
    lastDbSize = -1;
  }
}

function startDbFileWatcher(): void {
  primeDbWatcher();
  const timer = setInterval(() => {
    try {
      if (!dbWatchTarget || !fs.existsSync(dbWatchTarget)) return;
      const st = fs.statSync(dbWatchTarget);
      if (st.mtimeMs === lastDbMtime && st.size === lastDbSize) return;
      lastDbMtime = st.mtimeMs;
      lastDbSize = st.size;
      // Ignore changes caused by our own writes (they already broadcast).
      if (Date.now() - lastSelfWriteAt < 1500) return;
      const db = loadDb(dbWatchTarget);
      broadcastDbUpdate(db);
    } catch {
      // ignore transient watcher errors
    }
  }, 1000);
  timer.unref?.();
}

function readCurrentDb(): TodoDatabase {
  return loadDb(storagePaths.dbFile);
}

function persistAndBroadcast(db: TodoDatabase, sourceClientId?: string): TodoDatabase {
  lastSelfWriteAt = Date.now();
  const saved = saveDbAtomic(storagePaths.dbFile, db);
  broadcastDbUpdate(saved, sourceClientId);
  return saved;
}

function getTrashAttachmentsDir(): string {
  return path.join(storagePaths.todoDir, '.trash-attachments');
}

function sanitizeSegment(raw: string, fallback: string, maxLen = 60): string {
  const cleaned = (raw || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned.slice(0, maxLen).replace(/[. ]+$/g, '') || fallback;
}

function toPosixRel(relPath: string): string {
  return relPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

function buildAttachmentUrl(relPath: string): string {
  return `/api/attachments-file?path=${encodeURIComponent(toPosixRel(relPath))}`;
}

function resolveSafePathInDir(baseDir: string, relPath: string): string | null {
  const cleaned = toPosixRel(relPath);
  if (!cleaned || path.isAbsolute(cleaned)) return null;
  const segments = cleaned.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
    return null;
  }
  const baseAbs = path.resolve(baseDir);
  const targetAbs = path.resolve(baseAbs, ...segments);
  if (!targetAbs.startsWith(baseAbs + path.sep)) return null;
  return targetAbs;
}

function pruneEmptyParentSubdir(baseDir: string, targetFilePath: string): void {
  const baseAbs = path.resolve(baseDir);
  let dir = path.dirname(path.resolve(targetFilePath));
  while (dir.startsWith(baseAbs + path.sep)) {
    try {
      const entries = fs.readdirSync(dir);
      if (entries.length === 0) {
        fs.rmdirSync(dir);
        dir = path.dirname(dir);
      } else {
        break;
      }
    } catch {
      break;
    }
  }
}

function sleepSync(ms: number): void {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    // ignore if SharedArrayBuffer unavailable
  }
}

function scheduleUnlinkRetry(filePath: string, delays = [500, 1500, 4000]): void {
  const [next, ...rest] = delays;
  if (next === undefined) return;
  setTimeout(() => {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      scheduleUnlinkRetry(filePath, rest);
    }
  }, next);
}

function moveFileRobust(srcPath: string, destPath: string): void {
  if (path.resolve(srcPath).toLowerCase() === path.resolve(destPath).toLowerCase()) {
    return;
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  // On cloud-synced folders (iCloud Drive / OneDrive Cloud Files Filter), MoveFileExW/renameSync
  // into a newly created subfolder can be silently reverted back to the source path a second later.
  // Copying to a fresh destination file and unlinking the source avoids stale Cloud Files correlation.
  fs.copyFileSync(srcPath, destPath);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      if (fs.existsSync(srcPath)) fs.unlinkSync(srcPath);
      return;
    } catch {
      if (attempt < 4) sleepSync(100);
    }
  }
  scheduleUnlinkRetry(srcPath);
}

function ensureUniqueFileName(dir: string, fileName: string): string {
  if (!fs.existsSync(path.join(dir, fileName))) return fileName;
  const parsed = path.parse(fileName);
  let i = 2;
  while (fs.existsSync(path.join(dir, `${parsed.name}_${i}${parsed.ext}`))) {
    i += 1;
  }
  return `${parsed.name}_${i}${parsed.ext}`;
}

function moveAttachmentsBetweenRoots(
  attachments: TaskAttachment[],
  fromRoot: string,
  toRoot: string
): void {
  for (const att of attachments) {
    if (!att.storedName) continue;
    const src = resolveSafePathInDir(fromRoot, att.storedName);
    const dest = resolveSafePathInDir(toRoot, att.storedName);
    if (!src || !dest || !fs.existsSync(src)) continue;
    try {
      moveFileRobust(src, dest);
      pruneEmptyParentSubdir(fromRoot, src);
    } catch {
      // ignore individual move failure
    }
  }
}

function deleteAttachmentsFromDisk(attachments: TaskAttachment[]): void {
  const roots = [storagePaths.attachmentsDir, getTrashAttachmentsDir()];
  for (const att of attachments) {
    if (!att.storedName) continue;
    for (const root of roots) {
      const target = resolveSafePathInDir(root, att.storedName);
      if (!target || !fs.existsSync(target)) continue;
      try {
        fs.unlinkSync(target);
        pruneEmptyParentSubdir(root, target);
      } catch {
        // ignore individual delete failure
      }
    }
  }
}

function countFilesRecursive(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile()) total += 1;
    else if (entry.isDirectory()) total += countFilesRecursive(path.join(dir, entry.name));
  }
  return total;
}

function reconcileTrashAndAttachments(prevDb: TodoDatabase, incoming: TodoDatabase): TodoDatabase {
  const { db: purgedDb, purgedAttachments } = purgeExpiredTrashInDb(incoming);

  const activeNames = new Set(
    purgedDb.tasks.flatMap((t) => (t.attachments || []).map((a) => a.storedName).filter(Boolean))
  );
  const trashNames = new Set(
    (purgedDb.trash || []).flatMap((t) => (t.attachments || []).map((a) => a.storedName).filter(Boolean))
  );
  const stillReferenced = (storedName?: string) =>
    Boolean(storedName && (activeNames.has(storedName) || trashNames.has(storedName)));

  if (purgedAttachments.length > 0) {
    deleteAttachmentsFromDisk(purgedAttachments.filter((a) => !stillReferenced(a.storedName)));
  }

  const prevTaskMap = new Map(prevDb.tasks.map((t) => [t.id, t]));
  const prevTrashMap = new Map((prevDb.trash || []).map((t) => [t.id, t]));
  const nextTaskIds = new Set(purgedDb.tasks.map((t) => t.id));
  const nextTrashIds = new Set((purgedDb.trash || []).map((t) => t.id));

  for (const prevTask of prevTaskMap.values()) {
    if (!prevTask.attachments?.length) continue;
    if (!nextTaskIds.has(prevTask.id)) {
      if (nextTrashIds.has(prevTask.id)) {
        const toMove = prevTask.attachments.filter((a) => a.storedName && !activeNames.has(a.storedName));
        moveAttachmentsBetweenRoots(
          toMove,
          storagePaths.attachmentsDir,
          getTrashAttachmentsDir()
        );
      } else {
        deleteAttachmentsFromDisk(prevTask.attachments.filter((a) => !stillReferenced(a.storedName)));
      }
    }
  }

  for (const prevTrashed of prevTrashMap.values()) {
    if (!prevTrashed.attachments?.length) continue;
    if (!nextTrashIds.has(prevTrashed.id)) {
      if (nextTaskIds.has(prevTrashed.id)) {
        moveAttachmentsBetweenRoots(
          prevTrashed.attachments,
          getTrashAttachmentsDir(),
          storagePaths.attachmentsDir
        );
      } else {
        deleteAttachmentsFromDisk(prevTrashed.attachments.filter((a) => !stillReferenced(a.storedName)));
      }
    }
  }

  return purgedDb;
}

// Configure local file attachment staging storage in OS temp dir (keeps cloud-synced Todo folder clean)
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const tmpDir = path.join(os.tmpdir(), 'ms-todo-local-uploads');
    fs.mkdirSync(tmpDir, { recursive: true });
    cb(null, tmpDir);
  },
  filename: (_req, file, cb) => {
    const original = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const safeBase = sanitizeSegment(original, 'file');
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeBase}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mode: 'local-only',
    apiVersion: 'v1',
    todoDir: storagePaths.todoDir,
    dbPath: storagePaths.dbFile,
    attachmentsDir: storagePaths.attachmentsDir,
  });
});

app.post('/api/window/show', (_req, res) => {
  const showFn = (globalThis as unknown as { __TODO_SHOW_WINDOW__?: () => Promise<boolean> | boolean })
    .__TODO_SHOW_WINDOW__;
  if (typeof showFn === 'function') {
    Promise.resolve(showFn())
      .then((shown) => res.json({ ok: true, hasElectronWindow: true, shown: Boolean(shown) }))
      .catch((err) => res.status(500).json({ ok: false, error: (err as Error).message }));
    return;
  }
  res.json({ ok: true, hasElectronWindow: false, shown: false });
});

// --- Custom Storage Directory Management ---
app.get('/api/storage', (_req, res) => {
  let attachmentCount = 0;
  try {
    attachmentCount = countFilesRecursive(storagePaths.attachmentsDir);
  } catch {
    // ignore
  }
  res.json({
    ...storagePaths,
    attachmentCount,
  });
});

app.post('/api/storage/pick-folder', (_req, res) => {
  const psScript = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Windows.Forms',
    '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
    '$dlg.Description = "选择本地存放路径（将统一保存在该路径下的 Todo 文件夹中）"',
    '$dlg.ShowNewFolderButton = $true',
    '$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }',
    'if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }',
  ].join('; ');

  execFile(
    'powershell',
    ['-NoProfile', '-Sta', '-Command', psScript],
    { encoding: 'utf8', timeout: 120000 },
    (err, stdout) => {
      if (err) {
        res.status(500).json({ error: '打开文件夹选择器失败' });
        return;
      }
      const selectedPath = (stdout || '').trim();
      if (!selectedPath) {
        res.json({ cancelled: true });
        return;
      }
      res.json({
        cancelled: false,
        selectedPath,
        resolvedTodoDir: resolveTodoFolder(selectedPath),
      });
    }
  );
});

app.post('/api/storage/open-folder', (_req, res) => {
  try {
    fs.mkdirSync(storagePaths.todoDir, { recursive: true });
    spawn('explorer.exe', [storagePaths.todoDir], {
      detached: true,
      stdio: 'ignore',
    }).unref();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/storage/path', (req, res) => {
  try {
    const rawPath = String(req.body?.path || '').trim();
    if (!rawPath) {
      res.status(400).json({ error: '请提供有效的本地目录路径' });
      return;
    }
    const mode = req.body?.mode === 'use-existing' ? 'use-existing' : 'migrate';
    const result = migrateOrSwitchStorageDir({
      rawPath,
      currentPaths: storagePaths,
      mode,
      appRootHint: ROOT_DIR,
    });
    storagePaths = result.paths;
    primeDbWatcher();
    const db = readCurrentDb();
    broadcastDbUpdate(db);
    res.json({
      ok: true,
      ...result,
      dbPath: storagePaths.dbFile,
      todoDir: storagePaths.todoDir,
      attachmentsDir: storagePaths.attachmentsDir,
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/storage/reset', (_req, res) => {
  try {
    const prev = storagePaths;
    if (fs.existsSync(STORAGE_CONFIG_FILE)) {
      fs.unlinkSync(STORAGE_CONFIG_FILE);
    }
    const nextPaths = getActiveStoragePaths(ROOT_DIR);
    if (
      path.resolve(prev.todoDir).toLowerCase() !==
        path.resolve(nextPaths.todoDir).toLowerCase() &&
      fs.existsSync(prev.dbFile)
    ) {
      migrateOrSwitchStorageDir({
        rawPath: nextPaths.todoDir,
        currentPaths: prev,
        mode: 'migrate',
        appRootHint: ROOT_DIR,
      });
      if (fs.existsSync(STORAGE_CONFIG_FILE)) {
        fs.unlinkSync(STORAGE_CONFIG_FILE);
      }
    }
    storagePaths = getActiveStoragePaths(ROOT_DIR);
    primeDbWatcher();
    const db = readCurrentDb();
    broadcastDbUpdate(db);
    res.json({
      ok: true,
      todoDir: storagePaths.todoDir,
      dbPath: storagePaths.dbFile,
      attachmentsDir: storagePaths.attachmentsDir,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write('event: connected\ndata: {"ok":true}\n\n');
  sseClients.add(res);
  req.on('close', () => {
    sseClients.delete(res);
  });
});

// --- Full DB Endpoints (used by frontend store) ---
app.get('/api/db', (_req, res) => {
  try {
    const exists = fs.existsSync(storagePaths.dbFile);
    let db = exists ? readCurrentDb() : null;
    if (db) {
      const { db: purged, purgedAttachments } = purgeExpiredTrashInDb(db);
      if (purgedAttachments.length > 0) {
        deleteAttachmentsFromDisk(purgedAttachments);
        lastSelfWriteAt = Date.now();
        db = saveDbAtomic(storagePaths.dbFile, purged);
      }
    }
    res.json({
      exists,
      data: db,
      dbPath: storagePaths.dbFile,
      todoDir: storagePaths.todoDir,
      attachmentsDir: storagePaths.attachmentsDir,
    });
  } catch (err) {
    console.error('Failed to read local DB:', err);
    res.status(500).json({ error: '读取本地数据库失败' });
  }
});

app.put('/api/db', (req, res) => {
  try {
    const payload = req.body;
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      !Array.isArray(payload.lists) ||
      !Array.isArray(payload.tasks)
    ) {
      res.status(400).json({ error: '无效的数据格式：缺少 lists 或 tasks 数组' });
      return;
    }
    const clientId = req.header('X-Client-Id') || undefined;
    const prevDb = readCurrentDb();
    const reconciled = reconcileTrashAndAttachments(prevDb, normalizeDb(payload));
    const saved = persistAndBroadcast(reconciled, clientId);
    res.json({ ok: true, savedAt: saved.lastUpdated });
  } catch (err) {
    console.error('Failed to save local DB:', err);
    res.status(500).json({ error: '保存本地数据库失败' });
  }
});

app.post('/api/trash/purge-expired', (_req, res) => {
  try {
    const db = readCurrentDb();
    const { db: purged, purgedTasks, purgedAttachments } = purgeExpiredTrashInDb(db);
    if (purgedTasks.length > 0) {
      deleteAttachmentsFromDisk(purgedAttachments);
      persistAndBroadcast(purged);
    }
    res.json({ ok: true, purgedCount: purgedTasks.length });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// =========================================================================
// AI Agent REST API v1 (Read, Query, Create, Update, Complete, Delete)
// =========================================================================

app.use('/api/v1', (req, res, next) => {
  try {
    const db = readCurrentDb();
    if (db.settings.apiEnabled === false) {
      res.status(403).json({ error: 'HTTP API 已在“设置 → API 与 CLI”中关闭' });
      return;
    }
    const configuredKey = (db.settings.apiKey || '').trim();
    if (configuredKey) {
      const headerKey = req.header('x-api-key') || '';
      const authHeader = req.header('authorization') || '';
      const bearer = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      if (headerKey !== configuredKey && bearer !== configuredKey) {
        res.status(401).json({ error: 'API Key 无效或缺失（请在 Header 中传入 X-API-Key 或 Authorization: Bearer <key>）' });
        return;
      }
    }
    next();
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/v1/schema', (_req, res) => {
  res.json({
    name: 'Microsoft To Do Local API v1',
    baseUrl: `http://127.0.0.1:${PORT}/api/v1`,
    todoDir: storagePaths.todoDir,
    dbPath: storagePaths.dbFile,
    attachmentsDir: storagePaths.attachmentsDir,
    cli: 'todo (todo-cli)',
    endpoints: [
      { method: 'GET', path: '/api/v1/summary', desc: '获取今日概览、各状态统计与所有清单列表' },
      { method: 'GET', path: '/api/v1/all', desc: '读取完整 To Do 数据库（lists, groups, tasks, settings）' },
      { method: 'GET', path: '/api/v1/lists', desc: '获取所有清单与分组' },
      { method: 'POST', path: '/api/v1/lists', body: '{ displayName, emoji?, themeId?, groupId? }' },
      { method: 'PATCH', path: '/api/v1/lists/:id', body: '{ displayName?, emoji?, themeId?, groupId? }' },
      { method: 'DELETE', path: '/api/v1/lists/:id', desc: '删除自定义列表（不可删除默认“任务”列表）' },
      {
        method: 'GET',
        path: '/api/v1/tasks',
        query: 'listId, listName, status(notStarted|completed|all), importance(high|normal), myDay(true|false), overdue(true), dueDate(YYYY-MM-DD), dueBefore, dueAfter, category, q',
      },
      { method: 'GET', path: '/api/v1/tasks/:id', desc: '获取单条任务完整详情' },
      {
        method: 'POST',
        path: '/api/v1/tasks',
        body: '{ title, listId?, listName?, dueDate?(today|tomorrow|YYYY-MM-DD), myDay?, important?, reminderDateTime?, recurrence?, categories?, body?/note?, steps?: string[] }',
      },
      {
        method: 'PATCH',
        path: '/api/v1/tasks/:id',
        body: '{ title?, listId?, listName?, status?, important?, importance?, myDay?, dueDate?, reminderDateTime?, recurrence?, categories?, body?/note? }',
      },
      { method: 'POST', path: '/api/v1/tasks/:id/complete', desc: '完成任务（循环任务会自动生成下一期）' },
      { method: 'POST', path: '/api/v1/tasks/:id/reopen', desc: '将已完成任务恢复为未完成' },
      { method: 'DELETE', path: '/api/v1/tasks/:id', desc: '删除任务' },
      { method: 'POST', path: '/api/v1/tasks/:id/steps', body: '{ displayName }' },
      { method: 'PATCH', path: '/api/v1/tasks/:id/steps/:stepId', body: '{ displayName?, isChecked? }' },
      { method: 'DELETE', path: '/api/v1/tasks/:id/steps/:stepId', desc: '删除步骤' },
    ],
  });
});

app.get('/api/v1/summary', (_req, res) => {
  try {
    const db = readCurrentDb();
    res.json(getSummary(db));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/v1/all', (_req, res) => {
  try {
    res.json(readCurrentDb());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- Lists API ---
app.get('/api/v1/lists', (_req, res) => {
  try {
    const db = readCurrentDb();
    res.json({ lists: db.lists, groups: db.groups });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/v1/lists', (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, list } = createListInDb(db, req.body || {});
    persistAndBroadcast(nextDb);
    res.status(201).json({ list });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.patch('/api/v1/lists/:id', (req, res) => {
  try {
    const db = readCurrentDb();
    const target = resolveList(db, req.params.id);
    const patch = req.body || {};
    const updated = {
      ...target,
      ...(patch.displayName !== undefined ? { displayName: String(patch.displayName).trim() } : {}),
      ...(patch.emoji !== undefined ? { emoji: patch.emoji } : {}),
      ...(patch.themeId !== undefined ? { themeId: patch.themeId } : {}),
      ...(patch.groupId !== undefined ? { groupId: patch.groupId } : {}),
    };
    const nextDb: TodoDatabase = {
      ...db,
      lists: db.lists.map((l) => (l.id === target.id ? updated : l)),
    };
    persistAndBroadcast(nextDb);
    res.json({ list: updated });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/v1/lists/:id', (req, res) => {
  try {
    const db = readCurrentDb();
    const target = resolveList(db, req.params.id);
    if (target.isDefault) {
      res.status(400).json({ error: '不能删除默认“任务”列表' });
      return;
    }
    const nextDb: TodoDatabase = {
      ...db,
      lists: db.lists.filter((l) => l.id !== target.id),
      tasks: db.tasks.filter((t) => t.listId !== target.id),
    };
    persistAndBroadcast(nextDb);
    res.json({ ok: true, deletedList: target });
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

// --- Tasks API ---
app.get('/api/v1/tasks', (req, res) => {
  try {
    const db = readCurrentDb();
    const q = req.query;
    const tasks = queryTasks(db, {
      listId: typeof q.listId === 'string' ? q.listId : undefined,
      listName: typeof q.listName === 'string' ? q.listName : undefined,
      status:
        q.status === 'notStarted' || q.status === 'completed' || q.status === 'all'
          ? q.status
          : undefined,
      importance: q.importance === 'high' || q.importance === 'normal' ? q.importance : undefined,
      myDay: q.myDay === 'true' ? true : q.myDay === 'false' ? false : undefined,
      overdue: q.overdue === 'true' ? true : undefined,
      dueDate: typeof q.dueDate === 'string' ? q.dueDate : undefined,
      dueBefore: typeof q.dueBefore === 'string' ? q.dueBefore : undefined,
      dueAfter: typeof q.dueAfter === 'string' ? q.dueAfter : undefined,
      category: typeof q.category === 'string' ? (q.category as never) : undefined,
      q: typeof q.q === 'string' ? q.q : undefined,
    });
    const listMap = new Map(db.lists.map((l) => [l.id, l.displayName]));
    res.json({
      count: tasks.length,
      tasks: tasks.map((t) => ({
        ...t,
        listName: listMap.get(t.listId) || '任务',
      })),
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/v1/tasks/:id', (req, res) => {
  try {
    const db = readCurrentDb();
    const task = db.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: `未找到任务: ${req.params.id}` });
      return;
    }
    const list = db.lists.find((l) => l.id === task.listId);
    res.json({ task: { ...task, listName: list?.displayName || '任务' } });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/v1/tasks', (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, task } = createTaskInDb(db, req.body || {});
    persistAndBroadcast(nextDb);
    res.status(201).json({ task });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.patch('/api/v1/tasks/:id', (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, task } = updateTaskInDb(db, req.params.id, req.body || {});
    persistAndBroadcast(nextDb);
    res.json({ task });
  } catch (err) {
    const msg = (err as Error).message;
    res.status(msg.includes('未找到') ? 404 : 400).json({ error: msg });
  }
});

app.post('/api/v1/tasks/:id/complete', (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, task, nextOccurrence } = completeTaskInDb(db, req.params.id);
    persistAndBroadcast(nextDb);
    res.json({ task, nextOccurrence });
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

app.post('/api/v1/tasks/:id/reopen', (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, task } = updateTaskInDb(db, req.params.id, { status: 'notStarted' });
    persistAndBroadcast(nextDb);
    res.json({ task });
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

app.delete('/api/v1/tasks/:id', (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, deleted } = deleteTaskInDb(db, req.params.id);
    const reconciled = reconcileTrashAndAttachments(db, nextDb);
    persistAndBroadcast(reconciled);
    res.json({ ok: true, deleted });
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

// --- Checklist Steps API ---
app.post('/api/v1/tasks/:id/steps', (req, res) => {
  try {
    const db = readCurrentDb();
    const target = db.tasks.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: `未找到任务: ${req.params.id}` });
      return;
    }
    const displayName = String(req.body?.displayName || req.body?.title || '').trim();
    if (!displayName) {
      res.status(400).json({ error: '步骤内容 displayName 不能为空' });
      return;
    }
    const step = {
      id: uid('step'),
      displayName,
      isChecked: Boolean(req.body?.isChecked),
      createdDateTime: new Date().toISOString(),
    };
    const nextDb: TodoDatabase = {
      ...db,
      tasks: db.tasks.map((t) =>
        t.id === target.id ? { ...t, checklistItems: [...t.checklistItems, step] } : t
      ),
    };
    persistAndBroadcast(nextDb);
    res.status(201).json({ step });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.patch('/api/v1/tasks/:id/steps/:stepId', (req, res) => {
  try {
    const db = readCurrentDb();
    const target = db.tasks.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: `未找到任务: ${req.params.id}` });
      return;
    }
    const step = target.checklistItems.find((s) => s.id === req.params.stepId);
    if (!step) {
      res.status(404).json({ error: `未找到步骤: ${req.params.stepId}` });
      return;
    }
    const updatedStep = {
      ...step,
      ...(req.body?.displayName !== undefined
        ? { displayName: String(req.body.displayName) }
        : {}),
      ...(req.body?.isChecked !== undefined
        ? { isChecked: Boolean(req.body.isChecked) }
        : {}),
    };
    const nextDb: TodoDatabase = {
      ...db,
      tasks: db.tasks.map((t) =>
        t.id === target.id
          ? {
              ...t,
              checklistItems: t.checklistItems.map((s) =>
                s.id === step.id ? updatedStep : s
              ),
            }
          : t
      ),
    };
    persistAndBroadcast(nextDb);
    res.json({ step: updatedStep });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/v1/tasks/:id/steps/:stepId', (req, res) => {
  try {
    const db = readCurrentDb();
    const target = db.tasks.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: `未找到任务: ${req.params.id}` });
      return;
    }
    const nextDb: TodoDatabase = {
      ...db,
      tasks: db.tasks.map((t) =>
        t.id === target.id
          ? {
              ...t,
              checklistItems: t.checklistItems.filter((s) => s.id !== req.params.stepId),
            }
          : t
      ),
    };
    persistAndBroadcast(nextDb);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// --- Local File Attachments API ---
app.post('/api/attachments', upload.any(), (req, res) => {
  const uploadedFiles = Array.isArray(req.files)
    ? req.files
    : req.file
    ? [req.file]
    : [];

  if (uploadedFiles.length === 0) {
    res.status(400).json({ error: '未收到文件' });
    return;
  }

  try {
    fs.mkdirSync(storagePaths.attachmentsDir, { recursive: true });
    const db = readCurrentDb();
    const taskId = typeof req.body?.taskId === 'string' ? req.body.taskId.trim() : '';
    const rawTitle = typeof req.body?.taskTitle === 'string' ? req.body.taskTitle : '';
    const safeTitle = sanitizeSegment(rawTitle, '未命名任务', 48);

    let parsedClientExisting: TaskAttachment[] = [];
    if (typeof req.body?.existingAttachments === 'string') {
      try {
        const parsed = JSON.parse(req.body.existingAttachments);
        if (Array.isArray(parsed)) parsedClientExisting = parsed;
      } catch {
        // ignore parse failure
      }
    }
    const dbTask = taskId ? db.tasks.find((t) => t.id === taskId) : undefined;
    const dbExisting = dbTask?.attachments || [];

    // Merge client-supplied attachments with disk DB attachments (preserving order & deduplicating by id)
    const mergedExistingMap = new Map<string, TaskAttachment>();
    for (const att of [...dbExisting, ...parsedClientExisting]) {
      if (att && att.id) mergedExistingMap.set(att.id, att);
    }
    const existingAttachments: TaskAttachment[] = Array.from(mergedExistingMap.values());

    const totalCount = existingAttachments.length + uploadedFiles.length;
    // Prefer one dedicated folder per task so the "打开文件夹" button lands in the right place.
    const useSubfolder = Boolean(taskId) || totalCount >= 2;
    let folderName = '';

    if (useSubfolder && taskId) {
      // Reuse the task's existing folder, or a title-named folder (never create one for an empty task).
      const existingFolders = dbTask ? taskAttachmentFolders(dbTask) : [];
      folderName = existingFolders[0] || (dbTask ? resolveTaskFolderName(dbTask, db) : sanitizeSegment(safeTitle, 'task', 48));
      fs.mkdirSync(path.join(storagePaths.attachmentsDir, folderName), { recursive: true });
    } else if (useSubfolder) {
      const existingInDir = existingAttachments.find(
        (a) => a.storedName && toPosixRel(a.storedName).includes('/')
      );
      if (existingInDir) {
        folderName = toPosixRel(existingInDir.storedName).split('/')[0];
      } else {
        const usedByOtherTask = [...db.tasks, ...(db.trash || [])].some(
          (t) =>
            t.id !== taskId &&
            (t.attachments || []).some(
              (a) => a.storedName && toPosixRel(a.storedName).split('/')[0] === safeTitle
            )
        );
        let candidate = usedByOtherTask && taskId ? `${safeTitle}_${taskId.slice(-4)}` : safeTitle;
        if (fs.existsSync(path.join(storagePaths.attachmentsDir, candidate))) {
          if (usedByOtherTask) {
            let n = 2;
            while (fs.existsSync(path.join(storagePaths.attachmentsDir, `${safeTitle}_${n}`))) {
              n += 1;
            }
            candidate = `${safeTitle}_${n}`;
          }
        }
        folderName = candidate;
      }
      fs.mkdirSync(path.join(storagePaths.attachmentsDir, folderName), { recursive: true });
    }

    // If switching from 1 flat attachment to 2+ attachments in a subfolder, move existing flat attachment(s) into the folder
    const updatedExisting: TaskAttachment[] = [];
    let movedAnyExisting = false;
    if (useSubfolder && folderName) {
      for (const att of existingAttachments) {
        if (!att.storedName) {
          updatedExisting.push(att);
          continue;
        }
        const rel = toPosixRel(att.storedName);
        if (rel.includes('/')) {
          updatedExisting.push(att);
          continue;
        }
        const src = resolveSafePathInDir(storagePaths.attachmentsDir, rel);
        if (!src || !fs.existsSync(src)) {
          updatedExisting.push(att);
          continue;
        }
        const targetFolderAbs = path.join(storagePaths.attachmentsDir, folderName);
        const cleanBase = sanitizeSegment(
          path.basename(src).replace(/^\d{10,}-[a-z0-9]{4,8}-/i, ''),
          'file',
          100
        );
        const desiredBase = cleanBase.startsWith(`${safeTitle}_`)
          ? cleanBase
          : `${safeTitle}_${cleanBase}`;
        const destFileName = ensureUniqueFileName(targetFolderAbs, desiredBase);
        const destRel = `${folderName}/${destFileName}`;
        const destAbs = path.join(targetFolderAbs, destFileName);
        moveFileRobust(src, destAbs);
        movedAnyExisting = true;
        updatedExisting.push({
          ...att,
          storedName: destRel,
          url: buildAttachmentUrl(destRel),
        });
      }
    }

    const targetDirAbs = useSubfolder
      ? path.join(storagePaths.attachmentsDir, folderName)
      : storagePaths.attachmentsDir;

    const added: TaskAttachment[] = [];
    for (const file of uploadedFiles) {
      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const safeOrig = sanitizeSegment(originalName, 'file', 100);
      const prefixedName = safeOrig.startsWith(`${safeTitle}_`)
        ? safeOrig
        : `${safeTitle}_${safeOrig}`;
      const finalFileName = ensureUniqueFileName(targetDirAbs, prefixedName);
      const destAbs = path.join(targetDirAbs, finalFileName);
      moveFileRobust(file.path, destAbs);

      const storedRel = useSubfolder ? `${folderName}/${finalFileName}` : finalFileName;
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: originalName,
        storedName: storedRel,
        size: file.size,
        mimeType: file.mimetype || 'application/octet-stream',
        url: buildAttachmentUrl(storedRel),
        createdAt: new Date().toISOString(),
      });
    }

    // Persist migrated + added attachments immediately if task exists in disk DB so disk DB and disk files stay consistent
    if (taskId && dbTask && (movedAnyExisting || added.length > 0)) {
      const updatedMap = new Map(updatedExisting.map((a) => [a.id, a]));
      const nextAtts = [
        ...(dbTask.attachments || []).map((a) => updatedMap.get(a.id) || a),
        ...added.filter((a) => !(dbTask.attachments || []).some((x) => x.id === a.id)),
      ];
      const nextDb: TodoDatabase = {
        ...db,
        tasks: db.tasks.map((t) => (t.id === taskId ? { ...t, attachments: nextAtts } : t)),
      };
      lastSelfWriteAt = Date.now();
      saveDbAtomic(storagePaths.dbFile, nextDb);
    }

    // Return array payload for multi/updated aware callers + flat fields for single-file backwards compatibility
    res.json({
      ...added[0],
      added,
      updatedExisting: updatedExisting.length > 0 ? updatedExisting : undefined,
    });
  } catch (err) {
    for (const file of uploadedFiles) {
      try {
        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      } catch {
        // ignore cleanup failure
      }
    }
    res.status(500).json({ error: `保存附件失败: ${(err as Error).message}` });
  }
});

// --- Per-task attachment folders (auto-sync from disk) ---

function guessMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.csv': 'text/csv',
    '.json': 'application/json',
    '.html': 'text/html',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.zip': 'application/zip',
    '.rar': 'application/vnd.rar',
    '.7z': 'application/x-7z-compressed',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.avi': 'video/x-msvideo',
  };
  return map[ext] || 'application/octet-stream';
}

/** Folders (relative to attachmentsDir) that hold this task's attachments. */
function taskAttachmentFolders(task: TodoTask): string[] {
  const folders = new Set<string>();
  for (const att of task.attachments || []) {
    if (!att.storedName) continue;
    const rel = toPosixRel(att.storedName);
    if (rel.includes('/')) folders.add(rel.split('/')[0]);
  }
  return Array.from(folders);
}

/**
 * Folder name for a task's attachments: reuse an existing one, otherwise the task title
 * (with a suffix when the title is already used by another task).
 */
function resolveTaskFolderName(task: TodoTask, db: TodoDatabase): string {
  // A folder named after the task id is legacy; prefer a title-named folder instead.
  const existing = taskAttachmentFolders(task).filter((folder) => folder !== task.id);
  if (existing.length > 0) return existing[0];

  const base = sanitizeSegment(task.title, '未命名任务', 48);
  const referencedByOther = (name: string) =>
    [...db.tasks, ...(db.trash || [])].some(
      (t) =>
        t.id !== task.id &&
        (t.attachments || []).some(
          (a) => a.storedName && toPosixRel(a.storedName).split('/')[0] === name
        )
    );
  const folderExists = (name: string) =>
    fs.existsSync(path.join(storagePaths.attachmentsDir, name));

  if (!referencedByOther(base) && !folderExists(base)) return base;

  const suffix = task.id.slice(-4);
  let candidate = `${base}_${suffix}`;
  let n = 2;
  while (referencedByOther(candidate) || folderExists(candidate)) {
    candidate = `${base}_${suffix}_${n}`;
    n += 1;
  }
  return candidate;
}

/** Reconcile one folder's files with the attachments scoped to that folder. */
/** id -> when the file was first seen missing (deletions need a short grace period). */
const attachmentMissingSince = new Map<string, number>();
const ATTACHMENT_DELETE_GRACE_MS = 4000;

/** Reconcile one folder's files with the attachments scoped to that folder. */
function reconcileAttachmentFolder(
  folder: string,
  attachments: TaskAttachment[]
): { attachments: TaskAttachment[]; changed: boolean } {
  const folderAbs = path.join(storagePaths.attachmentsDir, folder);
  if (!fs.existsSync(folderAbs)) return { attachments, changed: false };

  let fileNames: string[];
  try {
    fileNames = fs
      .readdirSync(folderAbs, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => e.name);
  } catch {
    return { attachments, changed: false };
  }

  const prefix = `${folder}/`;
  const scoped = attachments.filter((a) => a.storedName && toPosixRel(a.storedName).startsWith(prefix));
  const others = attachments.filter((a) => !(a.storedName && toPosixRel(a.storedName).startsWith(prefix)));

  const unmatched = new Map<string, TaskAttachment>();
  for (const att of scoped) unmatched.set(toPosixRel(att.storedName).slice(prefix.length), att);

  let changed = false;
  const nextScoped: TaskAttachment[] = [];
  const matchedIds = new Set<string>();
  const newFiles: string[] = [];

  for (const fileName of fileNames) {
    const existing = unmatched.get(fileName);
    if (!existing) {
      newFiles.push(fileName);
      continue;
    }
    unmatched.delete(fileName);
    matchedIds.add(existing.id);
    attachmentMissingSince.delete(existing.id);
    let size = existing.size;
    try {
      size = fs.statSync(path.join(folderAbs, fileName)).size;
    } catch {
      // keep known size
    }
    if (size !== existing.size) changed = true;
    nextScoped.push(size === existing.size ? existing : { ...existing, size });
  }

  for (const fileName of newFiles) {
    let size = 0;
    try {
      size = fs.statSync(path.join(folderAbs, fileName)).size;
    } catch {
      continue;
    }
    const storedName = `${folder}/${fileName}`;
    const renameCandidate = Array.from(unmatched.entries()).find(([, att]) => att.size === size);
    if (renameCandidate) {
      const [oldName, att] = renameCandidate;
      unmatched.delete(oldName);
      matchedIds.add(att.id);
      nextScoped.push({ ...att, name: fileName, storedName, size, url: buildAttachmentUrl(storedName) });
    } else {
      nextScoped.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: fileName,
        storedName,
        size,
        mimeType: guessMimeType(fileName),
        url: buildAttachmentUrl(storedName),
        createdAt: new Date().toISOString(),
      });
    }
    changed = true;
  }

  // Files missing from disk: keep the record for a short grace period, then drop it.
  const now = Date.now();
  const kept: TaskAttachment[] = [];
  for (const att of scoped) {
    if (matchedIds.has(att.id)) continue;
    const since = attachmentMissingSince.get(att.id) ?? now;
    if (!attachmentMissingSince.has(att.id)) attachmentMissingSince.set(att.id, since);
    if (now - since >= ATTACHMENT_DELETE_GRACE_MS) {
      attachmentMissingSince.delete(att.id);
      changed = true;
    } else {
      kept.push(att);
    }
  }

  return { attachments: [...others, ...nextScoped, ...kept], changed };
}
function syncTaskAttachmentFolders(): void {
  try {
    if (!fs.existsSync(storagePaths.attachmentsDir)) return;
    const db = readCurrentDb();
    let changed = false;
    const referenced = new Set<string>();

    const nextTasks = db.tasks.map((task) => {
      let folders = taskAttachmentFolders(task);
      const taskFolderAbs = path.join(storagePaths.attachmentsDir, task.id);
      if (folders.length === 0 && fs.existsSync(taskFolderAbs)) folders = [task.id];
      if (folders.length === 0) return task;

      let attachments = task.attachments || [];
      let taskChanged = false;
      for (const folder of folders) {
        referenced.add(folder);
        const result = reconcileAttachmentFolder(folder, attachments);
        attachments = result.attachments;
        if (result.changed) taskChanged = true;
      }
      // Keep the folder name in sync with the task title (rename in place).
      if (folders.length === 1) {
        const current = folders[0];
        const desired = sanitizeSegment(task.title, '未命名任务', 48);
        if (desired && current !== desired) {
          const oldAbs = path.join(storagePaths.attachmentsDir, current);
          const newAbs = path.join(storagePaths.attachmentsDir, desired);
          if (fs.existsSync(oldAbs) && !fs.existsSync(newAbs)) {
            try {
              fs.renameSync(oldAbs, newAbs);
              attachments = attachments.map((att) => {
                if (!att.storedName) return att;
                const rel = toPosixRel(att.storedName);
                if (!rel.startsWith(`${current}/`)) return att;
                const storedName = `${desired}/${rel.slice(current.length + 1)}`;
                return { ...att, storedName, url: buildAttachmentUrl(storedName) };
              });
              taskChanged = true;
            } catch {
              // keep the old folder name when renaming fails
            }
          }
        }
      }

      if (!taskChanged) return task;
      changed = true;
      return { ...task, attachments };
    });

    for (const trashed of db.trash || []) {
      for (const folder of taskAttachmentFolders(trashed)) referenced.add(folder);
    }

    // Remove empty folders that no task/trash references (e.g. left by deleted tasks).
    try {
      for (const entry of fs.readdirSync(storagePaths.attachmentsDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || referenced.has(entry.name)) continue;
        const dirAbs = path.join(storagePaths.attachmentsDir, entry.name);
        try {
          if (fs.readdirSync(dirAbs).length === 0) fs.rmdirSync(dirAbs);
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }

    if (!changed) return;
    persistAndBroadcast({ ...db, tasks: nextTasks });
  } catch {
    // background sync: ignore failures
  }
}

app.post('/api/v1/tasks/:id/attachments/folder', (req, res) => {
  try {
    const db = readCurrentDb();
    const task = db.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: '未找到任务' });
      return;
    }

    const attachments = task.attachments || [];
    if (attachments.length === 0) {
      // Never create a folder for a task without attachments.
      res.json({ ok: false, error: '该任务还没有附件，先用「添加文件」上传' });
      return;
    }

    const folders = taskAttachmentFolders(task);
    // Open the folder that actually holds the files (no file moving involved).
    const folderAbs =
      folders.length > 0
        ? path.join(storagePaths.attachmentsDir, folders[0])
        : storagePaths.attachmentsDir;

    fs.mkdirSync(folderAbs, { recursive: true });
    try {
      spawn('explorer.exe', [folderAbs], { detached: true, stdio: 'ignore' }).unref();
    } catch {
      // opening the folder is best effort
    }
    res.json({ ok: true, folder: folderAbs });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Attachments may live in the main folder or (after deletion) in the trash folder.
function resolveExistingAttachment(rel: string): string | null {
  for (const root of [storagePaths.attachmentsDir, getTrashAttachmentsDir()]) {
    const target = resolveSafePathInDir(root, rel);
    if (target && fs.existsSync(target)) return target;
  }
  return null;
}

app.get('/api/attachments-file', (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  const target = resolveExistingAttachment(rel);
  if (!target) {
    res.status(404).json({ error: '附件不存在' });
    return;
  }
  // dotfiles: 'allow' so files inside the dot-directory `.trash-attachments` can be served.
  res.sendFile(target, { dotfiles: 'allow' });
});

app.get('/api/attachments-text', (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  const target = resolveExistingAttachment(rel);
  if (!target) {
    res.status(404).json({ error: '附件不存在' });
    return;
  }
  const stat = fs.statSync(target);
  if (stat.size > 1024 * 1024) {
    res.status(400).json({ error: '文件过大，请下载后查看' });
    return;
  }
  const content = fs.readFileSync(target, 'utf8');
  res.json({ content });
});

app.get('/api/attachments-preview', async (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  const target = resolveExistingAttachment(rel);
  if (!target) {
    res.status(404).json({ error: '附件不存在' });
    return;
  }

  try {
    const stat = fs.statSync(target);
    if (stat.size > 15 * 1024 * 1024) {
      res.status(400).json({ error: '文件超过 15MB，请点击右上角下载后查看' });
      return;
    }

    const ext = path.extname(target).toLowerCase();
    if (['.xlsx', '.xls', '.xlsm', '.xlsb', '.ods', '.csv'].includes(ext)) {
      const workbook =
        ext === '.csv'
          ? XLSX.read(fs.readFileSync(target, 'utf8'), { type: 'string' })
          : XLSX.read(fs.readFileSync(target), { type: 'buffer', cellDates: true });

      const MAX_ROWS = 500;
      const MAX_COLS = 40;
      const sheets = workbook.SheetNames.slice(0, 20).map((name) => {
        const sheet = workbook.Sheets[name];
        const rawRows = XLSX.utils.sheet_to_json(sheet, {
          header: 1,
          raw: false,
          defval: '',
        }) as unknown[][];
        const slicedRows = rawRows.slice(0, MAX_ROWS).map((row) =>
          (Array.isArray(row) ? row : []).slice(0, MAX_COLS).map((cell) => {
            if (cell === null || cell === undefined) return '';
            if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
              return cell.toLocaleDateString('zh-CN');
            }
            return String(cell);
          })
        );
        const colCount = slicedRows.reduce((m, r) => Math.max(m, r.length), 0);
        const normalizedRows = slicedRows.map((r) => {
          if (r.length >= colCount) return r;
          return [...r, ...Array.from({ length: colCount - r.length }, () => '')];
        });
        return {
          name,
          rows: normalizedRows,
          totalRows: rawRows.length,
          truncated: rawRows.length > MAX_ROWS,
        };
      });

      res.json({ kind: 'excel', sheets });
      return;
    }

    if (ext === '.docx') {
      const result = await mammoth.convertToHtml({ buffer: fs.readFileSync(target) });
      const safeHtml = (result.value || '').replace(/<script[\s\S]*?<\/script>/gi, '');
      res.json({ kind: 'word', html: safeHtml });
      return;
    }

    if (ext === '.doc') {
      res.json({
        kind: 'unsupported',
        message: '旧版 .doc 二进制格式暂不支持直接内嵌预览，请点击右上角下载或在 Word / WPS 中另存为 .docx 后预览。',
      });
      return;
    }

    res.json({ kind: 'unsupported', message: '该文件类型暂不支持结构化预览，请下载后查看。' });
  } catch (err) {
    res.status(500).json({ error: `解析附件预览失败: ${(err as Error).message}` });
  }
});

app.delete('/api/attachments-file', (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  for (const root of [storagePaths.attachmentsDir, getTrashAttachmentsDir()]) {
    const target = resolveSafePathInDir(root, rel);
    if (target && fs.existsSync(target)) {
      fs.unlinkSync(target);
      pruneEmptyParentSubdir(root, target);
    }
  }
  res.json({ ok: true });
});

app.get('/api/attachments/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const target = path.join(storagePaths.attachmentsDir, safeName);
  if (!fs.existsSync(target)) {
    res.status(404).json({ error: '附件不存在' });
    return;
  }
  res.sendFile(target);
});

app.get('/api/attachments/:filename/text', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const target = path.join(storagePaths.attachmentsDir, safeName);
  if (!fs.existsSync(target)) {
    res.status(404).json({ error: '附件不存在' });
    return;
  }
  const stat = fs.statSync(target);
  if (stat.size > 1024 * 1024) {
    res.status(400).json({ error: '文件过大，请下载后查看' });
    return;
  }
  const content = fs.readFileSync(target, 'utf8');
  res.json({ content });
});

app.delete('/api/attachments/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  for (const root of [storagePaths.attachmentsDir, getTrashAttachmentsDir()]) {
    const target = path.join(root, safeName);
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  }
  res.json({ ok: true });
});

// --- Custom List Wallpapers API (stored inside <TodoDir>/wallpapers) ---
const wallpaperStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(storagePaths.todoDir, 'wallpapers');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `bg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`);
  },
});

const uploadWallpaper = multer({
  storage: wallpaperStorage,
  limits: { fileSize: 20 * 1024 * 1024 },
});

app.post('/api/wallpapers', uploadWallpaper.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: '未收到图片文件' });
    return;
  }
  res.json({
    url: `/api/wallpapers/${encodeURIComponent(req.file.filename)}`,
    filename: req.file.filename,
  });
});

app.get('/api/wallpapers/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const target = path.join(storagePaths.todoDir, 'wallpapers', safeName);
  if (!fs.existsSync(target)) {
    res.status(404).json({ error: '壁纸不存在' });
    return;
  }
  res.sendFile(target);
});

// --- Local AI Agent & CLI Bridge API ---
const agentContext: AgentServerContext = {
  getStoragePaths: () => storagePaths,
  readCurrentDb,
  persistAndBroadcast,
  reconcileTrashAndAttachments,
  deleteAttachmentsFromDisk,
  resolveSafePathInDir,
  getTrashAttachmentsDir,
};

app.post('/api/agent/polish', async (req, res) => {
  try {
    const result = await polishTextWithAi(agentContext, req.body || {});
    res.json(result);
  } catch (err) {
    res.json({ available: false, text: '', error: (err as Error).message });
  }
});

app.post('/api/agent/decompose', async (req, res) => {
  try {
    const result = await decomposeTasksWithAi(agentContext, req.body || {});
    res.json(result);
  } catch (err) {
    res.json({ available: false, tasks: [], error: (err as Error).message });
  }
});

app.post('/api/agent/suggest-tags', async (req, res) => {
  try {
    const result = await suggestTagsWithAi(agentContext, req.body || {});
    res.json(result);
  } catch (err) {
    res.json({ available: false, tags: [], error: (err as Error).message });
  }
});

app.get('/api/agent/scan-clis', async (_req, res) => {
  try {
    const db = readCurrentDb();
    const clis = await scanLocalAgentClis(db.settings?.agentCliOrder);
    logAgent('info', 'scan-clis', {
      found: clis.map((c) => ({ engine: c.engineType, name: c.name, exe: c.executable, ok: c.available })),
    });
    res.json({ clis, scannedAt: new Date().toISOString() });
  } catch (err) {
    logAgent('error', 'scan-clis failed', { message: (err as Error).message });
    res.status(500).json({ error: `扫描本机 CLI 失败: ${(err as Error).message}` });
  }
});

/** AI agent diagnostics: where the log lives + its tail (for in-app viewing). */
app.get('/api/agent/log', (_req, res) => {
  try {
    res.json({ path: getAgentLogPath(), tail: readAgentLogTail() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/** Download the whole AI agent log file. */
app.get('/api/agent/log/download', (_req, res) => {
  try {
    const file = getAgentLogPath();
    if (!fs.existsSync(file)) {
      res.status(404).json({ error: '日志文件还不存在：还没有调用过 AI 助手。' });
      return;
    }
    res.download(file, 'ai-agent.log');
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/agent/history', (_req, res) => {
  try {
    const db = readCurrentDb();
    // Task-linked conversations always show their task's current title.
    const conversations = loadAgentHistory(storagePaths.todoDir).map((conv) => {
      if (!conv.taskId) return conv;
      const task = db.tasks.find((t) => t.id === conv.taskId);
      return task ? { ...conv, title: task.title.slice(0, 40) } : conv;
    });
    res.json({ conversations });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.delete('/api/agent/history/:id', (req, res) => {
  try {
    const id = req.params.id;
    const history = loadAgentHistory(storagePaths.todoDir);
    const next = id === 'all' ? [] : history.filter((c) => c.id !== id);
    saveAgentHistory(storagePaths.todoDir, next);
    res.json({ ok: true, conversations: next });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/agent/history/batch-delete', (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const removeSet = new Set(ids);
    const history = loadAgentHistory(storagePaths.todoDir);
    const next = history.filter((c) => !removeSet.has(c.id));
    saveAgentHistory(storagePaths.todoDir, next);
    res.json({ ok: true, conversations: next });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/agent/chat', async (req, res) => {
  try {
    const result = await handleAgentChatTurn(
      agentContext,
      {
        conversationId:
          typeof req.body?.conversationId === 'string' ? req.body.conversationId : undefined,
        message: String(req.body?.message || ''),
        focusedTaskId:
          typeof req.body?.focusedTaskId === 'string' ? req.body.focusedTaskId : null,
        includeAttachments: req.body?.includeAttachments !== false,
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : undefined,
      },
      () => {}
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/agent/chat/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await handleAgentChatTurn(
      agentContext,
      {
        conversationId:
          typeof req.body?.conversationId === 'string' ? req.body.conversationId : undefined,
        message: String(req.body?.message || ''),
        focusedTaskId:
          typeof req.body?.focusedTaskId === 'string' ? req.body.focusedTaskId : null,
        includeAttachments: req.body?.includeAttachments !== false,
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : undefined,
      },
      (stage) => sendEvent('progress', { stage })
    );
    sendEvent('done', result);
  } catch (err) {
    logAgent('error', 'chat turn failed', {
      message: (err as Error).message,
      stack: (err as Error).stack?.slice(0, 1200),
    });
    sendEvent('error', { error: (err as Error).message });
  } finally {
    res.end();
  }
});

app.post('/api/agent/test-api', async (req, res) => {
  try {
    const baseUrl = String(req.body?.baseUrl || '').trim();
    const apiKey = String(req.body?.apiKey || '').trim();
    const model = String(req.body?.model || '').trim() || 'gpt-4o-mini';
    if (!baseUrl) {
      res.status(400).json({ ok: false, error: '请填写 API Base URL' });
      return;
    }
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const chatRes = await fetch(`${cleanBase}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: '回复：连接成功' }],
        max_tokens: 16,
        temperature: 0,
      }),
    });
    if (!chatRes.ok) {
      const errText = await chatRes.text();
      res.status(400).json({ ok: false, error: `HTTP ${chatRes.status}: ${errText.slice(0, 180)}` });
      return;
    }
    res.json({ ok: true, message: `连接成功（模型：${model}）` });
  } catch (err) {
    res.status(400).json({ ok: false, error: `连接失败：${(err as Error).message}` });
  }
});

app.post('/api/agent/actions/confirm', (req, res) => {
  try {
    const result = confirmPendingAgentActions(agentContext, {
      conversationId: String(req.body?.conversationId || ''),
      messageId: String(req.body?.messageId || ''),
      actionIds: Array.isArray(req.body?.actionIds) ? req.body.actionIds.map(String) : undefined,
      decision: req.body?.decision === 'cancel' ? 'cancel' : 'confirm',
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Serve built frontend in production / standalone mode
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[Local To Do] Server listening on http://127.0.0.1:${PORT}`);
  console.log(`[Local To Do] Todo folder: ${storagePaths.todoDir}`);
  startDbFileWatcher();
  // Warm AI tag suggestions for upcoming incomplete tasks in the background.
  startTagSuggestionPrefetcher(agentContext);
  // Keep per-task attachment folders and the database in sync.
  const attachmentSyncTimer = setInterval(syncTaskAttachmentFolders, 2000);
  attachmentSyncTimer.unref?.();

  // Heal any attachment whose DB storedName is in a subfolder while the file is still sitting at attachments root
  try {
    if (fs.existsSync(storagePaths.dbFile)) {
      const db = readCurrentDb();
      for (const task of db.tasks) {
        for (const att of task.attachments || []) {
          if (!att.storedName) continue;
          const rel = toPosixRel(att.storedName);
          if (!rel.includes('/')) continue;
          const expectedDest = resolveSafePathInDir(storagePaths.attachmentsDir, rel);
          const rootFallback = resolveSafePathInDir(
            storagePaths.attachmentsDir,
            path.posix.basename(rel)
          );
          if (expectedDest && rootFallback && !fs.existsSync(expectedDest) && fs.existsSync(rootFallback)) {
            moveFileRobust(rootFallback, expectedDest);
            console.log(`[Local To Do] Healed attachment into folder: ${rel}`);
          }
        }
      }
    }
  } catch (err) {
    console.error('[Local To Do] Attachment heal error:', err);
  }

  // Run trash expiry purge on startup and every 30 minutes
  const runAutoPurge = () => {
    try {
      if (!fs.existsSync(storagePaths.dbFile)) return;
      const db = readCurrentDb();
      const { db: purged, purgedTasks, purgedAttachments } = purgeExpiredTrashInDb(db);
      if (purgedTasks.length > 0) {
        deleteAttachmentsFromDisk(purgedAttachments);
        persistAndBroadcast(purged);
        console.log(`[Local To Do] Auto-purged ${purgedTasks.length} expired task(s) from trash.`);
      }
    } catch (err) {
      console.error('[Local To Do] Trash auto-purge error:', err);
    }
  };
  runAutoPurge();
  setInterval(runAutoPurge, 30 * 60 * 1000);

  // Cloud-sync folders turn every atomic save into a "todo-db N.json" conflict copy.
  // Keep the todo folder from ballooning: drop copies older than a few minutes.
  const pruneDbClutter = () => {
    try {
      const dir = storagePaths.todoDir;
      const mainName = path.basename(storagePaths.dbFile);
      const stem = mainName.replace(/\.json$/i, '');
      const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const conflictRe = new RegExp(`^${escapeRe(stem)}( ?\\(\\d+\\)| \\d+)\\.json$`, 'i');
      const now = Date.now();
      let removed = 0;
      let freed = 0;
      for (const name of fs.readdirSync(dir)) {
        if (name === mainName) continue;
        const isTemp = name.startsWith(`${mainName}.tmp.`);
        if (!isTemp && !conflictRe.test(name)) continue;
        const full = path.join(dir, name);
        try {
          const stat = fs.statSync(full);
          if (!stat.isFile()) continue;
          // `.tmp.*` files may be mid-write, so leave very fresh ones alone.
          // Conflict copies are never written by the app, so they can go right away.
          if (isTemp && now - stat.mtimeMs < 5 * 60 * 1000) continue;
          freed += stat.size;
          fs.unlinkSync(full);
          removed += 1;
        } catch {
          // ignore individual failures
        }
      }
      if (removed > 0) {
        console.log(
          `[Local To Do] Cleaned ${removed} sync conflict copy(ies), freed ${(freed / 1024 / 1024).toFixed(1)} MB.`
        );
      }
    } catch (err) {
      console.error('[Local To Do] DB cleanup error:', err);
    }
  };
  pruneDbClutter();
  setInterval(pruneDbClutter, 2 * 60 * 1000);

  // Self-contained header for AI diagnostics reports.
  try {
    const db = readCurrentDb();
    logAgentBootSnapshot({
      appVersion: (() => {
        try {
          return JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')).version;
        } catch {
          return 'unknown';
        }
      })(),
      todoDir: storagePaths.todoDir,
      agentEngine: db.settings?.agentEngine || 'auto',
      agentCliOrder: db.settings?.agentCliOrder || [],
      agentModel: db.settings?.agentModel || '',
      aiEnabled: db.settings?.aiEnabled !== false,
    });
    logAgent('info', 'reminder/AI settings', {
      notificationsEnabled: db.settings?.notificationsEnabled !== false,
      agentConfirmMode: db.settings?.agentConfirmMode || 'high-risk',
    });
  } catch (err) {
    logAgent('warn', 'boot snapshot failed', { message: (err as Error).message });
  }
});
