"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server/index.ts
var import_express = __toESM(require("express"), 1);
var import_cors = __toESM(require("cors"), 1);
var import_multer = __toESM(require("multer"), 1);
var import_node_child_process = require("node:child_process");
var import_node_fs3 = __toESM(require("node:fs"), 1);
var import_node_path3 = __toESM(require("node:path"), 1);
var import_node_url = require("node:url");

// server/storage-config.ts
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var GLOBAL_CONFIG_DIR = import_node_path.default.join(import_node_os.default.homedir(), ".microsoft-todo-local");
var STORAGE_CONFIG_FILE = import_node_path.default.join(GLOBAL_CONFIG_DIR, "storage-config.json");
var KNOWN_WORKSPACE_APP_ROOT = "C:\\Users\\Panhui\\OneDrive\\Desktop\\Ai\\Antigravity\\Microsoft todo\\local-todo-app";
function resolveTodoFolder(rawPath) {
  const trimmed = rawPath.trim().replace(/^["']|["']$/g, "");
  if (!trimmed) {
    throw new Error("\u8DEF\u5F84\u4E0D\u80FD\u4E3A\u7A7A");
  }
  const abs = import_node_path.default.resolve(trimmed);
  if (import_node_path.default.basename(abs).toLowerCase() === "todo") {
    return abs;
  }
  return import_node_path.default.join(abs, "Todo");
}
function copyDirContents(srcDir, destDir) {
  if (!import_node_fs.default.existsSync(srcDir)) return 0;
  import_node_fs.default.mkdirSync(destDir, { recursive: true });
  let count = 0;
  for (const entry of import_node_fs.default.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = import_node_path.default.join(srcDir, entry.name);
    const destPath = import_node_path.default.join(destDir, entry.name);
    if (entry.isFile()) {
      import_node_fs.default.copyFileSync(srcPath, destPath);
      count++;
    }
  }
  return count;
}
function readStorageConfig() {
  if (!import_node_fs.default.existsSync(STORAGE_CONFIG_FILE)) return null;
  try {
    const raw = import_node_fs.default.readFileSync(STORAGE_CONFIG_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.todoDir === "string" && parsed.todoDir.trim()) {
      return parsed;
    }
  } catch {
  }
  return null;
}
function writeStorageConfig(todoDir) {
  import_node_fs.default.mkdirSync(GLOBAL_CONFIG_DIR, { recursive: true });
  const payload = {
    todoDir,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const tmp = `${STORAGE_CONFIG_FILE}.tmp.${process.pid}.${Date.now()}`;
  import_node_fs.default.writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf8");
  import_node_fs.default.renameSync(tmp, STORAGE_CONFIG_FILE);
}
function isUsableRealDir(p) {
  if (!p) return false;
  if (p.toLowerCase().includes(".asar")) return false;
  try {
    return import_node_fs.default.existsSync(p) && import_node_fs.default.statSync(p).isDirectory();
  } catch {
    return false;
  }
}
function getActiveStoragePaths(appRootHint) {
  const appRoot = isUsableRealDir(appRootHint) ? appRootHint : isUsableRealDir(KNOWN_WORKSPACE_APP_ROOT) ? KNOWN_WORKSPACE_APP_ROOT : import_node_path.default.join(import_node_os.default.homedir(), "Documents");
  const defaultTodoDir = import_node_path.default.join(appRoot, "Todo");
  const saved = readStorageConfig();
  let todoDir = defaultTodoDir;
  let isCustom = false;
  if (process.env.TODO_DATA_DIR && process.env.TODO_DATA_DIR.trim()) {
    todoDir = resolveTodoFolder(process.env.TODO_DATA_DIR);
    isCustom = todoDir.toLowerCase() !== defaultTodoDir.toLowerCase();
  } else if (saved) {
    todoDir = resolveTodoFolder(saved.todoDir);
    isCustom = todoDir.toLowerCase() !== defaultTodoDir.toLowerCase();
  }
  const dbFile = import_node_path.default.join(todoDir, "todo-db.json");
  const attachmentsDir = import_node_path.default.join(todoDir, "attachments");
  import_node_fs.default.mkdirSync(todoDir, { recursive: true });
  import_node_fs.default.mkdirSync(attachmentsDir, { recursive: true });
  if (!isCustom && !import_node_fs.default.existsSync(dbFile)) {
    const legacyDir = import_node_path.default.join(appRoot, "data");
    const legacyDb = import_node_path.default.join(legacyDir, "todo-db.json");
    if (import_node_fs.default.existsSync(legacyDb)) {
      import_node_fs.default.copyFileSync(legacyDb, dbFile);
      copyDirContents(import_node_path.default.join(legacyDir, "attachments"), attachmentsDir);
    }
  }
  return {
    todoDir,
    dbFile,
    attachmentsDir,
    isCustom,
    configFile: STORAGE_CONFIG_FILE
  };
}
function migrateOrSwitchStorageDir(params) {
  const targetTodoDir = resolveTodoFolder(params.rawPath);
  const targetDb = import_node_path.default.join(targetTodoDir, "todo-db.json");
  const targetAtt = import_node_path.default.join(targetTodoDir, "attachments");
  const targetHadDb = import_node_fs.default.existsSync(targetDb);
  import_node_fs.default.mkdirSync(targetTodoDir, { recursive: true });
  import_node_fs.default.mkdirSync(targetAtt, { recursive: true });
  let copiedAttachments = 0;
  const sameDir = import_node_path.default.resolve(targetTodoDir).toLowerCase() === import_node_path.default.resolve(params.currentPaths.todoDir).toLowerCase();
  if (!sameDir && params.mode !== "use-existing") {
    if (import_node_fs.default.existsSync(params.currentPaths.dbFile)) {
      import_node_fs.default.copyFileSync(params.currentPaths.dbFile, targetDb);
    }
    copiedAttachments = copyDirContents(params.currentPaths.attachmentsDir, targetAtt);
  }
  writeStorageConfig(targetTodoDir);
  const nextPaths = getActiveStoragePaths(params.appRootHint);
  return {
    paths: nextPaths,
    targetHadDb,
    copiedAttachments
  };
}

// server/todo-store.ts
var import_node_fs2 = __toESM(require("node:fs"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);
function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
function getTodayStr() {
  const now = /* @__PURE__ */ new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}
function addDaysStr(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}
function normalizeDateInput(val) {
  if (val === void 0) return void 0;
  if (val === null || val === "" || val === "none" || val === "null") return null;
  const lower = val.trim().toLowerCase();
  if (lower === "today" || val === "\u4ECA\u5929") return getTodayStr();
  if (lower === "tomorrow" || val === "\u660E\u5929") return addDaysStr(getTodayStr(), 1);
  if (lower === "yesterday" || val === "\u6628\u5929") return addDaysStr(getTodayStr(), -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  throw new Error(`\u65E0\u6548\u7684\u65E5\u671F\u683C\u5F0F: ${val}\uFF08\u652F\u6301 today/tomorrow/YYYY-MM-DD \u6216 null\uFF09`);
}
function computeNextDueDate(currentDue, rec) {
  const base = currentDue || getTodayStr();
  const [y, m, d] = base.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const interval = Math.max(1, rec.interval || 1);
  switch (rec.type) {
    case "daily":
      dt.setDate(dt.getDate() + interval);
      break;
    case "weekdays":
      do {
        dt.setDate(dt.getDate() + 1);
      } while (dt.getDay() === 0 || dt.getDay() === 6);
      break;
    case "weekly":
      dt.setDate(dt.getDate() + 7 * interval);
      break;
    case "monthly":
      dt.setMonth(dt.getMonth() + interval);
      break;
    case "yearly":
      dt.setFullYear(dt.getFullYear() + interval);
      break;
  }
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}
function createEmptyDatabase() {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  return {
    version: 1,
    groups: [],
    lists: [
      {
        id: "list_default_tasks",
        displayName: "\u4EFB\u52A1",
        isDefault: true,
        groupId: null,
        themeId: "blue",
        showCompleted: true,
        sortBy: "manual",
        sortDir: "asc",
        order: 0,
        createdDateTime: nowIso
      }
    ],
    tasks: [],
    settings: {
      darkMode: false,
      completionSound: true,
      notificationsEnabled: true,
      minimizeToTray: true,
      smartDateRecognition: true,
      confirmBeforeDelete: false,
      addNewTasksOnTop: true,
      moveStarredToTop: true,
      showAllSmartList: true,
      showCompletedSmartList: true,
      compactMode: false,
      apiEnabled: true,
      apiKey: ""
    },
    smartListPrefs: {
      myDay: { themeId: "sky", showCompleted: true, sortBy: "manual", sortDir: "asc" },
      important: { themeId: "pink", showCompleted: false, sortBy: "createdDateTime", sortDir: "desc" },
      planned: { themeId: "teal", showCompleted: false, sortBy: "dueDate", sortDir: "asc" },
      calendar: { themeId: "blue", showCompleted: true, sortBy: "dueDate", sortDir: "asc" },
      all: { themeId: "purple", showCompleted: false, sortBy: "createdDateTime", sortDir: "desc" },
      completed: { themeId: "green", showCompleted: true, sortBy: "createdDateTime", sortDir: "desc" }
    },
    lastUpdated: nowIso
  };
}
function normalizeDb(raw) {
  const base = createEmptyDatabase();
  return {
    ...base,
    ...raw,
    lists: Array.isArray(raw.lists) && raw.lists.length > 0 ? raw.lists : base.lists,
    groups: Array.isArray(raw.groups) ? raw.groups : base.groups,
    tasks: Array.isArray(raw.tasks) ? raw.tasks : base.tasks,
    settings: { ...base.settings, ...raw.settings || {} },
    smartListPrefs: {
      ...base.smartListPrefs,
      ...raw.smartListPrefs || {}
    }
  };
}
function loadDb(dbFile) {
  if (!import_node_fs2.default.existsSync(dbFile)) {
    return createEmptyDatabase();
  }
  const raw = import_node_fs2.default.readFileSync(dbFile, "utf8");
  return normalizeDb(JSON.parse(raw));
}
function saveDbAtomic(dbFile, db) {
  import_node_fs2.default.mkdirSync(import_node_path2.default.dirname(dbFile), { recursive: true });
  const updated = {
    ...db,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  };
  const tmpFile = `${dbFile}.tmp.${process.pid}.${Date.now()}`;
  import_node_fs2.default.writeFileSync(tmpFile, JSON.stringify(updated, null, 2), "utf8");
  import_node_fs2.default.renameSync(tmpFile, dbFile);
  return updated;
}
function resolveList(db, listIdOrName) {
  const defaultList = db.lists.find((l) => l.isDefault) || db.lists[0];
  if (!listIdOrName || !listIdOrName.trim()) {
    return defaultList;
  }
  const key = listIdOrName.trim();
  const byId = db.lists.find((l) => l.id === key);
  if (byId) return byId;
  const byExactName = db.lists.find((l) => l.displayName.toLowerCase() === key.toLowerCase());
  if (byExactName) return byExactName;
  const byPartial = db.lists.find((l) => l.displayName.toLowerCase().includes(key.toLowerCase()));
  if (byPartial) return byPartial;
  throw new Error(`\u672A\u627E\u5230\u5217\u8868: ${listIdOrName}`);
}
function queryTasks(db, filters = {}) {
  const today = getTodayStr();
  const listMap = new Map(db.lists.map((l) => [l.id, l]));
  let targetListId = filters.listId;
  if (!targetListId && filters.listName) {
    targetListId = resolveList(db, filters.listName).id;
  }
  return db.tasks.filter((t) => {
    if (targetListId && t.listId !== targetListId) return false;
    if (filters.status && filters.status !== "all" && t.status !== filters.status) return false;
    if (filters.importance && t.importance !== filters.importance) return false;
    if (filters.myDay === true && t.myDayDate !== today) return false;
    if (filters.myDay === false && t.myDayDate === today) return false;
    if (filters.overdue === true && !(t.status !== "completed" && t.dueDate && t.dueDate < today)) {
      return false;
    }
    if (filters.dueDate && t.dueDate !== filters.dueDate) return false;
    if (filters.dueBefore && !(t.dueDate && t.dueDate <= filters.dueBefore)) return false;
    if (filters.dueAfter && !(t.dueDate && t.dueDate >= filters.dueAfter)) return false;
    if (filters.category && !t.categories.includes(filters.category)) return false;
    if (filters.q) {
      const q = filters.q.toLowerCase();
      const listName = listMap.get(t.listId)?.displayName.toLowerCase() || "";
      const matched = t.title.toLowerCase().includes(q) || t.body.toLowerCase().includes(q) || listName.includes(q) || t.checklistItems.some((s) => s.displayName.toLowerCase().includes(q));
      if (!matched) return false;
    }
    return true;
  });
}
function getSummary(db) {
  const today = getTodayStr();
  const incomplete = db.tasks.filter((t) => t.status !== "completed");
  const completed = db.tasks.filter((t) => t.status === "completed");
  return {
    today,
    counts: {
      total: db.tasks.length,
      notStarted: incomplete.length,
      completed: completed.length,
      myDay: incomplete.filter((t) => t.myDayDate === today).length,
      important: incomplete.filter((t) => t.importance === "high").length,
      planned: incomplete.filter((t) => Boolean(t.dueDate)).length,
      overdue: incomplete.filter((t) => Boolean(t.dueDate && t.dueDate < today)).length,
      dueToday: incomplete.filter((t) => t.dueDate === today).length
    },
    lists: db.lists.map((l) => ({
      id: l.id,
      displayName: l.displayName,
      emoji: l.emoji || null,
      isDefault: Boolean(l.isDefault),
      incompleteCount: incomplete.filter((t) => t.listId === l.id).length,
      totalCount: db.tasks.filter((t) => t.listId === l.id).length
    })),
    groups: db.groups
  };
}
function createTaskInDb(db, input) {
  const title = (input.title || "").trim();
  if (!title) {
    throw new Error("\u4EFB\u52A1\u6807\u9898 title \u4E0D\u80FD\u4E3A\u7A7A");
  }
  const targetList = resolveList(db, input.listId || input.listName);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const today = getTodayStr();
  const parsedDue = normalizeDateInput(input.dueDate);
  const bodyText = input.body ?? input.note ?? "";
  const importance = input.importance ?? (input.important ? "high" : "normal");
  const checklistItems = (input.steps || []).map((s) => s.trim()).filter(Boolean).map((displayName) => ({
    id: uid("step"),
    displayName,
    isChecked: false,
    createdDateTime: nowIso
  }));
  const minOrder = db.tasks.reduce((m, t) => Math.min(m, t.order), 0);
  const maxOrder = db.tasks.reduce((m, t) => Math.max(m, t.order), 0);
  const task = {
    id: uid("task"),
    listId: targetList.id,
    title,
    status: "notStarted",
    importance,
    myDayDate: input.myDay ? today : null,
    dueDate: parsedDue ?? null,
    reminderDateTime: input.reminderDateTime ?? null,
    recurrence: input.recurrence ? { type: input.recurrence.type, interval: input.recurrence.interval || 1 } : null,
    categories: Array.isArray(input.categories) ? input.categories : [],
    body: bodyText,
    bodyLastModifiedDateTime: bodyText ? nowIso : null,
    checklistItems,
    attachments: [],
    order: db.settings.addNewTasksOnTop ? minOrder - 1 : maxOrder + 1,
    createdDateTime: nowIso,
    completedDateTime: null
  };
  const nextDb = {
    ...db,
    tasks: db.settings.addNewTasksOnTop ? [task, ...db.tasks] : [...db.tasks, task]
  };
  return { db: nextDb, task };
}
function updateTaskInDb(db, taskId, patch) {
  const existing = db.tasks.find((t) => t.id === taskId);
  if (!existing) {
    throw new Error(`\u672A\u627E\u5230\u4EFB\u52A1: ${taskId}`);
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const today = getTodayStr();
  let updatedTask = { ...existing };
  if (patch.title !== void 0) {
    const t = patch.title.trim();
    if (!t) throw new Error("\u4EFB\u52A1\u6807\u9898\u4E0D\u80FD\u4E3A\u7A7A");
    updatedTask.title = t;
  }
  if (patch.listId !== void 0 || patch.listName !== void 0) {
    updatedTask.listId = resolveList(db, patch.listId || patch.listName).id;
  }
  if (patch.importance !== void 0) {
    updatedTask.importance = patch.importance;
  } else if (patch.important !== void 0) {
    updatedTask.importance = patch.important ? "high" : "normal";
  }
  if (patch.myDay !== void 0) {
    updatedTask.myDayDate = patch.myDay ? today : null;
  } else if (patch.myDayDate !== void 0) {
    updatedTask.myDayDate = normalizeDateInput(patch.myDayDate) ?? null;
  }
  if (patch.dueDate !== void 0) {
    updatedTask.dueDate = normalizeDateInput(patch.dueDate) ?? null;
  }
  if (patch.reminderDateTime !== void 0) {
    updatedTask.reminderDateTime = patch.reminderDateTime;
  }
  if (patch.recurrence !== void 0) {
    updatedTask.recurrence = patch.recurrence;
  }
  if (patch.categories !== void 0) {
    updatedTask.categories = patch.categories;
  }
  const newBody = patch.body ?? patch.note;
  if (newBody !== void 0 && newBody !== existing.body) {
    updatedTask.body = newBody;
    updatedTask.bodyLastModifiedDateTime = nowIso;
  }
  if (patch.status !== void 0) {
    updatedTask.status = patch.status;
    updatedTask.completedDateTime = patch.status === "completed" ? nowIso : null;
  }
  const nextDb = {
    ...db,
    tasks: db.tasks.map((t) => t.id === taskId ? updatedTask : t)
  };
  return { db: nextDb, task: updatedTask };
}
function completeTaskInDb(db, taskId) {
  const target = db.tasks.find((t) => t.id === taskId);
  if (!target) {
    throw new Error(`\u672A\u627E\u5230\u4EFB\u52A1: ${taskId}`);
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const completedTask = {
    ...target,
    status: "completed",
    completedDateTime: nowIso
  };
  let tasks = db.tasks.map((t) => t.id === taskId ? completedTask : t);
  let nextOccurrence = null;
  if (target.status !== "completed" && target.recurrence) {
    const nextDue = computeNextDueDate(target.dueDate, target.recurrence);
    const minOrder = tasks.reduce((m, t) => Math.min(m, t.order), 0);
    nextOccurrence = {
      ...target,
      id: uid("task"),
      status: "notStarted",
      dueDate: nextDue,
      myDayDate: null,
      reminderDateTime: null,
      completedDateTime: null,
      createdDateTime: nowIso,
      order: minOrder - 1,
      checklistItems: target.checklistItems.map((c) => ({
        ...c,
        id: uid("step"),
        isChecked: false
      }))
    };
    tasks = [nextOccurrence, ...tasks];
  }
  return {
    db: { ...db, tasks },
    task: completedTask,
    nextOccurrence
  };
}
function deleteTaskInDb(db, taskId) {
  const target = db.tasks.find((t) => t.id === taskId);
  if (!target) {
    throw new Error(`\u672A\u627E\u5230\u4EFB\u52A1: ${taskId}`);
  }
  return {
    db: { ...db, tasks: db.tasks.filter((t) => t.id !== taskId) },
    deleted: target
  };
}
function createListInDb(db, input) {
  const name = (input.displayName || "").trim();
  if (!name) throw new Error("\u5217\u8868\u540D\u79F0\u4E0D\u80FD\u4E3A\u7A7A");
  const list = {
    id: uid("list"),
    displayName: name,
    emoji: input.emoji,
    groupId: input.groupId ?? null,
    themeId: input.themeId ?? "blue",
    showCompleted: true,
    sortBy: "manual",
    sortDir: "asc",
    order: Date.now(),
    createdDateTime: (/* @__PURE__ */ new Date()).toISOString()
  };
  return {
    db: { ...db, lists: [...db.lists, list] },
    list
  };
}

// server/index.ts
var import_meta = {};
var currentDir = typeof __dirname !== "undefined" ? __dirname : import_node_path3.default.dirname((0, import_node_url.fileURLToPath)(import_meta.url));
var ROOT_DIR = import_node_path3.default.resolve(currentDir, "..");
var DIST_DIR = process.env.TODO_DIST_DIR || import_node_path3.default.join(ROOT_DIR, "dist");
var storagePaths = getActiveStoragePaths(ROOT_DIR);
var app = (0, import_express.default)();
var PORT = Number(process.env.PORT) || 3456;
app.use((0, import_cors.default)());
app.use(import_express.default.json({ limit: "25mb" }));
var sseClients = /* @__PURE__ */ new Set();
function broadcastDbUpdate(db, sourceClientId) {
  const payload = JSON.stringify({
    lastUpdated: db.lastUpdated,
    sourceClientId: sourceClientId || null
  });
  for (const res of sseClients) {
    res.write(`event: db-updated
data: ${payload}

`);
  }
}
function readCurrentDb() {
  return loadDb(storagePaths.dbFile);
}
function persistAndBroadcast(db, sourceClientId) {
  const saved = saveDbAtomic(storagePaths.dbFile, db);
  broadcastDbUpdate(saved, sourceClientId);
  return saved;
}
var storage = import_multer.default.diskStorage({
  destination: (_req, _file, cb) => {
    import_node_fs3.default.mkdirSync(storagePaths.attachmentsDir, { recursive: true });
    cb(null, storagePaths.attachmentsDir);
  },
  filename: (_req, file, cb) => {
    const original = Buffer.from(file.originalname, "latin1").toString("utf8");
    const safeBase = original.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeBase}`;
    cb(null, unique);
  }
});
var upload = (0, import_multer.default)({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }
});
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    mode: "local-only",
    apiVersion: "v1",
    todoDir: storagePaths.todoDir,
    dbPath: storagePaths.dbFile,
    attachmentsDir: storagePaths.attachmentsDir
  });
});
app.get("/api/storage", (_req, res) => {
  let attachmentCount = 0;
  try {
    if (import_node_fs3.default.existsSync(storagePaths.attachmentsDir)) {
      attachmentCount = import_node_fs3.default.readdirSync(storagePaths.attachmentsDir).length;
    }
  } catch {
  }
  res.json({
    ...storagePaths,
    attachmentCount
  });
});
app.post("/api/storage/pick-folder", (_req, res) => {
  const psScript = [
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "Add-Type -AssemblyName System.Windows.Forms",
    "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog",
    '$dlg.Description = "\u9009\u62E9\u672C\u5730\u5B58\u653E\u8DEF\u5F84\uFF08\u5C06\u7EDF\u4E00\u4FDD\u5B58\u5728\u8BE5\u8DEF\u5F84\u4E0B\u7684 Todo \u6587\u4EF6\u5939\u4E2D\uFF09"',
    "$dlg.ShowNewFolderButton = $true",
    "$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }",
    "if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }"
  ].join("; ");
  (0, import_node_child_process.execFile)(
    "powershell",
    ["-NoProfile", "-Sta", "-Command", psScript],
    { encoding: "utf8", timeout: 12e4 },
    (err, stdout) => {
      if (err) {
        res.status(500).json({ error: "\u6253\u5F00\u6587\u4EF6\u5939\u9009\u62E9\u5668\u5931\u8D25" });
        return;
      }
      const selectedPath = (stdout || "").trim();
      if (!selectedPath) {
        res.json({ cancelled: true });
        return;
      }
      res.json({
        cancelled: false,
        selectedPath,
        resolvedTodoDir: resolveTodoFolder(selectedPath)
      });
    }
  );
});
app.post("/api/storage/open-folder", (_req, res) => {
  try {
    import_node_fs3.default.mkdirSync(storagePaths.todoDir, { recursive: true });
    (0, import_node_child_process.spawn)("explorer.exe", [storagePaths.todoDir], {
      detached: true,
      stdio: "ignore"
    }).unref();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.post("/api/storage/path", (req, res) => {
  try {
    const rawPath = String(req.body?.path || "").trim();
    if (!rawPath) {
      res.status(400).json({ error: "\u8BF7\u63D0\u4F9B\u6709\u6548\u7684\u672C\u5730\u76EE\u5F55\u8DEF\u5F84" });
      return;
    }
    const mode = req.body?.mode === "use-existing" ? "use-existing" : "migrate";
    const result = migrateOrSwitchStorageDir({
      rawPath,
      currentPaths: storagePaths,
      mode,
      appRootHint: ROOT_DIR
    });
    storagePaths = result.paths;
    const db = readCurrentDb();
    broadcastDbUpdate(db);
    res.json({
      ok: true,
      ...result,
      dbPath: storagePaths.dbFile,
      todoDir: storagePaths.todoDir,
      attachmentsDir: storagePaths.attachmentsDir
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post("/api/storage/reset", (_req, res) => {
  try {
    const prev = storagePaths;
    if (import_node_fs3.default.existsSync(STORAGE_CONFIG_FILE)) {
      import_node_fs3.default.unlinkSync(STORAGE_CONFIG_FILE);
    }
    const nextPaths = getActiveStoragePaths(ROOT_DIR);
    if (import_node_path3.default.resolve(prev.todoDir).toLowerCase() !== import_node_path3.default.resolve(nextPaths.todoDir).toLowerCase() && import_node_fs3.default.existsSync(prev.dbFile)) {
      migrateOrSwitchStorageDir({
        rawPath: nextPaths.todoDir,
        currentPaths: prev,
        mode: "migrate",
        appRootHint: ROOT_DIR
      });
      if (import_node_fs3.default.existsSync(STORAGE_CONFIG_FILE)) {
        import_node_fs3.default.unlinkSync(STORAGE_CONFIG_FILE);
      }
    }
    storagePaths = getActiveStoragePaths(ROOT_DIR);
    const db = readCurrentDb();
    broadcastDbUpdate(db);
    res.json({
      ok: true,
      todoDir: storagePaths.todoDir,
      dbPath: storagePaths.dbFile,
      attachmentsDir: storagePaths.attachmentsDir
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write('event: connected\ndata: {"ok":true}\n\n');
  sseClients.add(res);
  req.on("close", () => {
    sseClients.delete(res);
  });
});
app.get("/api/db", (_req, res) => {
  try {
    const exists = import_node_fs3.default.existsSync(storagePaths.dbFile);
    const db = exists ? readCurrentDb() : null;
    res.json({
      exists,
      data: db,
      dbPath: storagePaths.dbFile,
      todoDir: storagePaths.todoDir,
      attachmentsDir: storagePaths.attachmentsDir
    });
  } catch (err) {
    console.error("Failed to read local DB:", err);
    res.status(500).json({ error: "\u8BFB\u53D6\u672C\u5730\u6570\u636E\u5E93\u5931\u8D25" });
  }
});
app.put("/api/db", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "\u65E0\u6548\u7684\u6570\u636E\u683C\u5F0F" });
      return;
    }
    const clientId = req.header("X-Client-Id") || void 0;
    const saved = persistAndBroadcast(normalizeDb(payload), clientId);
    res.json({ ok: true, savedAt: saved.lastUpdated });
  } catch (err) {
    console.error("Failed to save local DB:", err);
    res.status(500).json({ error: "\u4FDD\u5B58\u672C\u5730\u6570\u636E\u5E93\u5931\u8D25" });
  }
});
app.use("/api/v1", (req, res, next) => {
  try {
    const db = readCurrentDb();
    if (db.settings.apiEnabled === false) {
      res.status(403).json({ error: "HTTP API \u5DF2\u5728\u201C\u8BBE\u7F6E \u2192 API \u4E0E CLI\u201D\u4E2D\u5173\u95ED" });
      return;
    }
    const configuredKey = (db.settings.apiKey || "").trim();
    if (configuredKey) {
      const headerKey = req.header("x-api-key") || "";
      const authHeader = req.header("authorization") || "";
      const bearer = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
      if (headerKey !== configuredKey && bearer !== configuredKey) {
        res.status(401).json({ error: "API Key \u65E0\u6548\u6216\u7F3A\u5931\uFF08\u8BF7\u5728 Header \u4E2D\u4F20\u5165 X-API-Key \u6216 Authorization: Bearer <key>\uFF09" });
        return;
      }
    }
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.get("/api/v1/schema", (_req, res) => {
  res.json({
    name: "Microsoft To Do Local API v1",
    baseUrl: `http://127.0.0.1:${PORT}/api/v1`,
    todoDir: storagePaths.todoDir,
    dbPath: storagePaths.dbFile,
    attachmentsDir: storagePaths.attachmentsDir,
    cli: "todo (todo-cli)",
    endpoints: [
      { method: "GET", path: "/api/v1/summary", desc: "\u83B7\u53D6\u4ECA\u65E5\u6982\u89C8\u3001\u5404\u72B6\u6001\u7EDF\u8BA1\u4E0E\u6240\u6709\u6E05\u5355\u5217\u8868" },
      { method: "GET", path: "/api/v1/all", desc: "\u8BFB\u53D6\u5B8C\u6574 To Do \u6570\u636E\u5E93\uFF08lists, groups, tasks, settings\uFF09" },
      { method: "GET", path: "/api/v1/lists", desc: "\u83B7\u53D6\u6240\u6709\u6E05\u5355\u4E0E\u5206\u7EC4" },
      { method: "POST", path: "/api/v1/lists", body: "{ displayName, emoji?, themeId?, groupId? }" },
      { method: "PATCH", path: "/api/v1/lists/:id", body: "{ displayName?, emoji?, themeId?, groupId? }" },
      { method: "DELETE", path: "/api/v1/lists/:id", desc: "\u5220\u9664\u81EA\u5B9A\u4E49\u5217\u8868\uFF08\u4E0D\u53EF\u5220\u9664\u9ED8\u8BA4\u201C\u4EFB\u52A1\u201D\u5217\u8868\uFF09" },
      {
        method: "GET",
        path: "/api/v1/tasks",
        query: "listId, listName, status(notStarted|completed|all), importance(high|normal), myDay(true|false), overdue(true), dueDate(YYYY-MM-DD), dueBefore, dueAfter, category, q"
      },
      { method: "GET", path: "/api/v1/tasks/:id", desc: "\u83B7\u53D6\u5355\u6761\u4EFB\u52A1\u5B8C\u6574\u8BE6\u60C5" },
      {
        method: "POST",
        path: "/api/v1/tasks",
        body: "{ title, listId?, listName?, dueDate?(today|tomorrow|YYYY-MM-DD), myDay?, important?, reminderDateTime?, recurrence?, categories?, body?/note?, steps?: string[] }"
      },
      {
        method: "PATCH",
        path: "/api/v1/tasks/:id",
        body: "{ title?, listId?, listName?, status?, important?, importance?, myDay?, dueDate?, reminderDateTime?, recurrence?, categories?, body?/note? }"
      },
      { method: "POST", path: "/api/v1/tasks/:id/complete", desc: "\u5B8C\u6210\u4EFB\u52A1\uFF08\u5FAA\u73AF\u4EFB\u52A1\u4F1A\u81EA\u52A8\u751F\u6210\u4E0B\u4E00\u671F\uFF09" },
      { method: "POST", path: "/api/v1/tasks/:id/reopen", desc: "\u5C06\u5DF2\u5B8C\u6210\u4EFB\u52A1\u6062\u590D\u4E3A\u672A\u5B8C\u6210" },
      { method: "DELETE", path: "/api/v1/tasks/:id", desc: "\u5220\u9664\u4EFB\u52A1" },
      { method: "POST", path: "/api/v1/tasks/:id/steps", body: "{ displayName }" },
      { method: "PATCH", path: "/api/v1/tasks/:id/steps/:stepId", body: "{ displayName?, isChecked? }" },
      { method: "DELETE", path: "/api/v1/tasks/:id/steps/:stepId", desc: "\u5220\u9664\u6B65\u9AA4" }
    ]
  });
});
app.get("/api/v1/summary", (_req, res) => {
  try {
    const db = readCurrentDb();
    res.json(getSummary(db));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.get("/api/v1/all", (_req, res) => {
  try {
    res.json(readCurrentDb());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.get("/api/v1/lists", (_req, res) => {
  try {
    const db = readCurrentDb();
    res.json({ lists: db.lists, groups: db.groups });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.post("/api/v1/lists", (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, list } = createListInDb(db, req.body || {});
    persistAndBroadcast(nextDb);
    res.status(201).json({ list });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.patch("/api/v1/lists/:id", (req, res) => {
  try {
    const db = readCurrentDb();
    const target = resolveList(db, req.params.id);
    const patch = req.body || {};
    const updated = {
      ...target,
      ...patch.displayName !== void 0 ? { displayName: String(patch.displayName).trim() } : {},
      ...patch.emoji !== void 0 ? { emoji: patch.emoji } : {},
      ...patch.themeId !== void 0 ? { themeId: patch.themeId } : {},
      ...patch.groupId !== void 0 ? { groupId: patch.groupId } : {}
    };
    const nextDb = {
      ...db,
      lists: db.lists.map((l) => l.id === target.id ? updated : l)
    };
    persistAndBroadcast(nextDb);
    res.json({ list: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.delete("/api/v1/lists/:id", (req, res) => {
  try {
    const db = readCurrentDb();
    const target = resolveList(db, req.params.id);
    if (target.isDefault) {
      res.status(400).json({ error: "\u4E0D\u80FD\u5220\u9664\u9ED8\u8BA4\u201C\u4EFB\u52A1\u201D\u5217\u8868" });
      return;
    }
    const nextDb = {
      ...db,
      lists: db.lists.filter((l) => l.id !== target.id),
      tasks: db.tasks.filter((t) => t.listId !== target.id)
    };
    persistAndBroadcast(nextDb);
    res.json({ ok: true, deletedList: target });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});
app.get("/api/v1/tasks", (req, res) => {
  try {
    const db = readCurrentDb();
    const q = req.query;
    const tasks = queryTasks(db, {
      listId: typeof q.listId === "string" ? q.listId : void 0,
      listName: typeof q.listName === "string" ? q.listName : void 0,
      status: q.status === "notStarted" || q.status === "completed" || q.status === "all" ? q.status : void 0,
      importance: q.importance === "high" || q.importance === "normal" ? q.importance : void 0,
      myDay: q.myDay === "true" ? true : q.myDay === "false" ? false : void 0,
      overdue: q.overdue === "true" ? true : void 0,
      dueDate: typeof q.dueDate === "string" ? q.dueDate : void 0,
      dueBefore: typeof q.dueBefore === "string" ? q.dueBefore : void 0,
      dueAfter: typeof q.dueAfter === "string" ? q.dueAfter : void 0,
      category: typeof q.category === "string" ? q.category : void 0,
      q: typeof q.q === "string" ? q.q : void 0
    });
    const listMap = new Map(db.lists.map((l) => [l.id, l.displayName]));
    res.json({
      count: tasks.length,
      tasks: tasks.map((t) => ({
        ...t,
        listName: listMap.get(t.listId) || "\u4EFB\u52A1"
      }))
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.get("/api/v1/tasks/:id", (req, res) => {
  try {
    const db = readCurrentDb();
    const task = db.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: `\u672A\u627E\u5230\u4EFB\u52A1: ${req.params.id}` });
      return;
    }
    const list = db.lists.find((l) => l.id === task.listId);
    res.json({ task: { ...task, listName: list?.displayName || "\u4EFB\u52A1" } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.post("/api/v1/tasks", (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, task } = createTaskInDb(db, req.body || {});
    persistAndBroadcast(nextDb);
    res.status(201).json({ task });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.patch("/api/v1/tasks/:id", (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, task } = updateTaskInDb(db, req.params.id, req.body || {});
    persistAndBroadcast(nextDb);
    res.json({ task });
  } catch (err) {
    const msg = err.message;
    res.status(msg.includes("\u672A\u627E\u5230") ? 404 : 400).json({ error: msg });
  }
});
app.post("/api/v1/tasks/:id/complete", (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, task, nextOccurrence } = completeTaskInDb(db, req.params.id);
    persistAndBroadcast(nextDb);
    res.json({ task, nextOccurrence });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});
app.post("/api/v1/tasks/:id/reopen", (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, task } = updateTaskInDb(db, req.params.id, { status: "notStarted" });
    persistAndBroadcast(nextDb);
    res.json({ task });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});
app.delete("/api/v1/tasks/:id", (req, res) => {
  try {
    const db = readCurrentDb();
    const { db: nextDb, deleted } = deleteTaskInDb(db, req.params.id);
    persistAndBroadcast(nextDb);
    res.json({ ok: true, deleted });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});
app.post("/api/v1/tasks/:id/steps", (req, res) => {
  try {
    const db = readCurrentDb();
    const target = db.tasks.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: `\u672A\u627E\u5230\u4EFB\u52A1: ${req.params.id}` });
      return;
    }
    const displayName = String(req.body?.displayName || req.body?.title || "").trim();
    if (!displayName) {
      res.status(400).json({ error: "\u6B65\u9AA4\u5185\u5BB9 displayName \u4E0D\u80FD\u4E3A\u7A7A" });
      return;
    }
    const step = {
      id: uid("step"),
      displayName,
      isChecked: Boolean(req.body?.isChecked),
      createdDateTime: (/* @__PURE__ */ new Date()).toISOString()
    };
    const nextDb = {
      ...db,
      tasks: db.tasks.map(
        (t) => t.id === target.id ? { ...t, checklistItems: [...t.checklistItems, step] } : t
      )
    };
    persistAndBroadcast(nextDb);
    res.status(201).json({ step });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.patch("/api/v1/tasks/:id/steps/:stepId", (req, res) => {
  try {
    const db = readCurrentDb();
    const target = db.tasks.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: `\u672A\u627E\u5230\u4EFB\u52A1: ${req.params.id}` });
      return;
    }
    const step = target.checklistItems.find((s) => s.id === req.params.stepId);
    if (!step) {
      res.status(404).json({ error: `\u672A\u627E\u5230\u6B65\u9AA4: ${req.params.stepId}` });
      return;
    }
    const updatedStep = {
      ...step,
      ...req.body?.displayName !== void 0 ? { displayName: String(req.body.displayName) } : {},
      ...req.body?.isChecked !== void 0 ? { isChecked: Boolean(req.body.isChecked) } : {}
    };
    const nextDb = {
      ...db,
      tasks: db.tasks.map(
        (t) => t.id === target.id ? {
          ...t,
          checklistItems: t.checklistItems.map(
            (s) => s.id === step.id ? updatedStep : s
          )
        } : t
      )
    };
    persistAndBroadcast(nextDb);
    res.json({ step: updatedStep });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.delete("/api/v1/tasks/:id/steps/:stepId", (req, res) => {
  try {
    const db = readCurrentDb();
    const target = db.tasks.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: `\u672A\u627E\u5230\u4EFB\u52A1: ${req.params.id}` });
      return;
    }
    const nextDb = {
      ...db,
      tasks: db.tasks.map(
        (t) => t.id === target.id ? {
          ...t,
          checklistItems: t.checklistItems.filter((s) => s.id !== req.params.stepId)
        } : t
      )
    };
    persistAndBroadcast(nextDb);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post("/api/attachments", upload.single("file"), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "\u672A\u6536\u5230\u6587\u4EF6" });
    return;
  }
  const originalName = Buffer.from(req.file.originalname, "latin1").toString("utf8");
  res.json({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: originalName,
    storedName: req.file.filename,
    size: req.file.size,
    mimeType: req.file.mimetype || "application/octet-stream",
    url: `/api/attachments/${encodeURIComponent(req.file.filename)}`,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
});
app.get("/api/attachments/:filename", (req, res) => {
  const safeName = import_node_path3.default.basename(req.params.filename);
  const target = import_node_path3.default.join(storagePaths.attachmentsDir, safeName);
  if (!import_node_fs3.default.existsSync(target)) {
    res.status(404).json({ error: "\u9644\u4EF6\u4E0D\u5B58\u5728" });
    return;
  }
  res.sendFile(target);
});
app.get("/api/attachments/:filename/text", (req, res) => {
  const safeName = import_node_path3.default.basename(req.params.filename);
  const target = import_node_path3.default.join(storagePaths.attachmentsDir, safeName);
  if (!import_node_fs3.default.existsSync(target)) {
    res.status(404).json({ error: "\u9644\u4EF6\u4E0D\u5B58\u5728" });
    return;
  }
  const stat = import_node_fs3.default.statSync(target);
  if (stat.size > 1024 * 1024) {
    res.status(400).json({ error: "\u6587\u4EF6\u8FC7\u5927\uFF0C\u8BF7\u4E0B\u8F7D\u540E\u67E5\u770B" });
    return;
  }
  const content = import_node_fs3.default.readFileSync(target, "utf8");
  res.json({ content });
});
app.delete("/api/attachments/:filename", (req, res) => {
  const safeName = import_node_path3.default.basename(req.params.filename);
  const target = import_node_path3.default.join(storagePaths.attachmentsDir, safeName);
  if (import_node_fs3.default.existsSync(target)) {
    import_node_fs3.default.unlinkSync(target);
  }
  res.json({ ok: true });
});
var wallpaperStorage = import_multer.default.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = import_node_path3.default.join(storagePaths.todoDir, "wallpapers");
    import_node_fs3.default.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = import_node_path3.default.extname(file.originalname) || ".png";
    cb(null, `bg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`);
  }
});
var uploadWallpaper = (0, import_multer.default)({
  storage: wallpaperStorage,
  limits: { fileSize: 20 * 1024 * 1024 }
});
app.post("/api/wallpapers", uploadWallpaper.single("file"), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "\u672A\u6536\u5230\u56FE\u7247\u6587\u4EF6" });
    return;
  }
  res.json({
    url: `/api/wallpapers/${encodeURIComponent(req.file.filename)}`,
    filename: req.file.filename
  });
});
app.get("/api/wallpapers/:filename", (req, res) => {
  const safeName = import_node_path3.default.basename(req.params.filename);
  const target = import_node_path3.default.join(storagePaths.todoDir, "wallpapers", safeName);
  if (!import_node_fs3.default.existsSync(target)) {
    res.status(404).json({ error: "\u58C1\u7EB8\u4E0D\u5B58\u5728" });
    return;
  }
  res.sendFile(target);
});
if (import_node_fs3.default.existsSync(DIST_DIR)) {
  app.use(import_express.default.static(DIST_DIR));
  app.get("/{*splat}", (_req, res) => {
    res.sendFile(import_node_path3.default.join(DIST_DIR, "index.html"));
  });
}
app.listen(PORT, "127.0.0.1", () => {
  console.log(`[Local To Do] Server listening on http://127.0.0.1:${PORT}`);
  console.log(`[Local To Do] Todo folder: ${storagePaths.todoDir}`);
});
