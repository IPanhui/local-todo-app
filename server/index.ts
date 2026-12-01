import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TodoDatabase } from '../src/types/todo.js';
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
  queryTasks,
  resolveList,
  saveDbAtomic,
  uid,
  updateTaskInDb,
} from './todo-store.js';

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

function readCurrentDb(): TodoDatabase {
  return loadDb(storagePaths.dbFile);
}

function persistAndBroadcast(db: TodoDatabase, sourceClientId?: string): TodoDatabase {
  const saved = saveDbAtomic(storagePaths.dbFile, db);
  broadcastDbUpdate(saved, sourceClientId);
  return saved;
}

// Configure local file attachment storage (dynamically follows active Todo/attachments dir)
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(storagePaths.attachmentsDir, { recursive: true });
    cb(null, storagePaths.attachmentsDir);
  },
  filename: (_req, file, cb) => {
    const original = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const safeBase = original.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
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

// --- Custom Storage Directory Management ---
app.get('/api/storage', (_req, res) => {
  let attachmentCount = 0;
  try {
    if (fs.existsSync(storagePaths.attachmentsDir)) {
      attachmentCount = fs.readdirSync(storagePaths.attachmentsDir).length;
    }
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
    const db = exists ? readCurrentDb() : null;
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
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ error: '无效的数据格式' });
      return;
    }
    const clientId = req.header('X-Client-Id') || undefined;
    const saved = persistAndBroadcast(normalizeDb(payload), clientId);
    res.json({ ok: true, savedAt: saved.lastUpdated });
  } catch (err) {
    console.error('Failed to save local DB:', err);
    res.status(500).json({ error: '保存本地数据库失败' });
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
    persistAndBroadcast(nextDb);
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
app.post('/api/attachments', upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: '未收到文件' });
    return;
  }
  const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  res.json({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: originalName,
    storedName: req.file.filename,
    size: req.file.size,
    mimeType: req.file.mimetype || 'application/octet-stream',
    url: `/api/attachments/${encodeURIComponent(req.file.filename)}`,
    createdAt: new Date().toISOString(),
  });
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
  const target = path.join(storagePaths.attachmentsDir, safeName);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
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
});
