#!/usr/bin/env node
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

// cli/todo-cli.ts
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
    } else if (entry.isDirectory()) {
      count += copyDirContents(srcPath, destPath);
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
    trash: [],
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
      trashRetentionDays: 30,
      apiEnabled: true,
      apiKey: "",
      aiEnabled: true,
      agentEngine: "auto",
      agentCliOrder: ["codex", "codebuddy", "claude", "dsh", "antigravity"],
      agentConfirmMode: "high-risk"
    },
    smartListPrefs: {
      myDay: { themeId: "sky", showCompleted: true, sortBy: "manual", sortDir: "asc" },
      important: { themeId: "pink", showCompleted: false, sortBy: "createdDateTime", sortDir: "desc" },
      planned: { themeId: "teal", showCompleted: true, sortBy: "dueDate", sortDir: "asc" },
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
    version: typeof raw.version === "number" ? raw.version : base.version,
    groups: Array.isArray(raw.groups) ? raw.groups : base.groups,
    lists: Array.isArray(raw.lists) && raw.lists.length > 0 ? raw.lists : base.lists,
    tasks: Array.isArray(raw.tasks) ? raw.tasks : base.tasks,
    trash: Array.isArray(raw.trash) ? raw.trash : [],
    settings: { ...base.settings, ...raw.settings || {} },
    smartListPrefs: {
      ...base.smartListPrefs,
      ...raw.smartListPrefs || {}
    },
    lastUpdated: typeof raw.lastUpdated === "string" ? raw.lastUpdated : base.lastUpdated
  };
}
function recoverDbFileIfMissing(dbFile) {
  try {
    if (import_node_fs2.default.existsSync(dbFile)) return false;
    const dir = import_node_path2.default.dirname(dbFile);
    if (!import_node_fs2.default.existsSync(dir)) return false;
    const base = import_node_path2.default.basename(dbFile);
    const stem = base.replace(/\.json$/i, "");
    const isCandidate = (name) => name.startsWith(`${base}.tmp.`) || new RegExp(`^${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( \\d+)?\\.json$`, "i").test(name);
    const candidates = import_node_fs2.default.readdirSync(dir).filter((name) => isCandidate(name)).map((name) => {
      let mtime = 0;
      try {
        mtime = import_node_fs2.default.statSync(import_node_path2.default.join(dir, name)).mtimeMs;
      } catch {
      }
      return { name, mtime };
    }).sort((a, b) => b.mtime - a.mtime);
    for (const candidate of candidates) {
      const full = import_node_path2.default.join(dir, candidate.name);
      try {
        const parsed = JSON.parse(import_node_fs2.default.readFileSync(full, "utf8"));
        if (!parsed || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.lists)) continue;
        import_node_fs2.default.copyFileSync(full, dbFile);
        return true;
      } catch {
      }
    }
    return false;
  } catch {
    return false;
  }
}
function loadDb(dbFile) {
  if (!import_node_fs2.default.existsSync(dbFile) && !recoverDbFileIfMissing(dbFile)) {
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
  try {
    import_node_fs2.default.renameSync(tmpFile, dbFile);
  } catch {
    import_node_fs2.default.copyFileSync(tmpFile, dbFile);
    try {
      import_node_fs2.default.unlinkSync(tmpFile);
    } catch {
    }
  }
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
    attachments: Array.isArray(input.attachments) ? input.attachments : [],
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
  const retentionDays = typeof db.settings.trashRetentionDays === "number" ? db.settings.trashRetentionDays : 30;
  const listName = db.lists.find((l) => l.id === target.listId)?.displayName || "\u4EFB\u52A1";
  const currentTrash = Array.isArray(db.trash) ? db.trash : [];
  const nextTrash = retentionDays > 0 ? [
    {
      ...target,
      deletedAt: (/* @__PURE__ */ new Date()).toISOString(),
      originalListName: listName
    },
    ...currentTrash.filter((t) => t.id !== target.id)
  ] : currentTrash;
  return {
    db: {
      ...db,
      tasks: db.tasks.filter((t) => t.id !== taskId),
      trash: nextTrash
    },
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

// cli/todo-cli.ts
var import_meta = {};
var currentDir = typeof __dirname !== "undefined" ? __dirname : import_node_path3.default.dirname((0, import_node_url.fileURLToPath)(import_meta.url));
var DEFAULT_DB_FILE = process.env.TODO_DB_FILE || getActiveStoragePaths(import_node_path3.default.resolve(currentDir, "..")).dbFile;
var API_BASE = process.env.TODO_API_URL || "http://127.0.0.1:3456";
function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx !== -1) {
        const k = arg.slice(2, eqIdx);
        const v = arg.slice(eqIdx + 1);
        appendFlag(flags, k, v);
      } else {
        const k = arg.slice(2);
        const next = argv[i + 1];
        if (next !== void 0 && !next.startsWith("--")) {
          appendFlag(flags, k, next);
          i++;
        } else {
          flags[k] = true;
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else if (arg === "-j") {
      flags.json = true;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}
function appendFlag(flags, key, val) {
  const prev = flags[key];
  if (prev === void 0) {
    flags[key] = val;
  } else if (Array.isArray(prev)) {
    prev.push(val);
  } else if (typeof prev === "string") {
    flags[key] = [prev, val];
  } else {
    flags[key] = val;
  }
}
function strFlag(flags, key) {
  const v = flags[key];
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v[0];
  return void 0;
}
function arrFlag(flags, key) {
  const v = flags[key];
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return [v];
  return [];
}
function boolFlag(flags, key) {
  const v = flags[key];
  if (v === void 0) return void 0;
  if (typeof v === "boolean") return v;
  const low = String(v).toLowerCase();
  if (low === "true" || low === "1" || low === "yes") return true;
  if (low === "false" || low === "0" || low === "no") return false;
  return void 0;
}
async function isServerAlive() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 500);
    const res = await fetch(`${API_BASE}/api/health`, { signal: ctrl.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}
function getConfiguredApiKey() {
  if (process.env.TODO_API_KEY) return process.env.TODO_API_KEY.trim();
  try {
    const db = loadDb(DEFAULT_DB_FILE);
    return (db.settings.apiKey || "").trim();
  } catch {
    return "";
  }
}
async function apiReq(method, endpoint, body) {
  const headers = {};
  if (body !== void 0) headers["Content-Type"] = "application/json";
  const apiKey = getConfiguredApiKey();
  if (apiKey) headers["X-API-Key"] = apiKey;
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: Object.keys(headers).length > 0 ? headers : void 0,
    body: body !== void 0 ? JSON.stringify(body) : void 0
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json;
}
function printHelp() {
  console.log(`Microsoft To Do (\u672C\u5730\u7248) CLI - \u7C7B\u4F3C Obsidian CLI\uFF0C\u4E13\u4E3A\u4E2A\u4EBA\u4E0E AI Agent \u8BBE\u8BA1

\u7528\u6CD5:
  todo <command> [\u53C2\u6570] [\u9009\u9879]

\u8BFB\u53D6\u4E0E\u67E5\u8BE2:
  todo summary [--json]                         \u67E5\u770B\u4ECA\u65E5\u6982\u89C8\u3001\u5404\u72B6\u6001\u8BA1\u6570\u4E0E\u6240\u6709\u6E05\u5355
  todo lists [--json]                           \u5217\u51FA\u6240\u6709\u6E05\u5355\u548C\u5206\u7EC4
  todo tasks [\u7B5B\u9009\u9009\u9879] [--json]                \u67E5\u8BE2\u5F85\u529E\u4E8B\u9879
      --list <\u540D\u79F0|ID>                          \u6309\u6E05\u5355\u8FC7\u6EE4
      --status <notStarted|completed|all>       \u6309\u5B8C\u6210\u72B6\u6001\u8FC7\u6EE4
      --my-day                                  \u4EC5\u770B\u201C\u6211\u7684\u4E00\u5929\u201D
      --important                               \u4EC5\u770B\u91CD\u8981\u4EFB\u52A1
      --overdue                                 \u4EC5\u770B\u5DF2\u903E\u671F\u4EFB\u52A1
      --due <today|tomorrow|YYYY-MM-DD>         \u6309\u622A\u6B62\u65E5\u671F\u8FC7\u6EE4
      --search <\u5173\u952E\u8BCD>                         \u641C\u7D22\u6807\u9898/\u5907\u6CE8/\u6B65\u9AA4/\u6E05\u5355\u540D
      --category <blue|green|orange|purple|red|yellow>
  todo get <taskId> [--json]                    \u67E5\u770B\u5355\u6761\u4EFB\u52A1\u8BE6\u60C5\uFF08\u542B\u6B65\u9AA4\u4E0E\u5907\u6CE8\uFF09
  todo dump                                     \u8F93\u51FA\u5B8C\u6574\u539F\u59CB\u6570\u636E\u5E93 JSON

\u65B0\u589E\u4E0E\u4FEE\u6539:
  todo add <\u6807\u9898> [\u9009\u9879] [--json]               \u521B\u5EFA\u65B0\u5F85\u529E\u4E8B\u9879
      --list <\u540D\u79F0|ID>                          \u6307\u5B9A\u5217\u8868\uFF08\u9ED8\u8BA4\u201C\u4EFB\u52A1\u201D\uFF09
      --due <today|tomorrow|YYYY-MM-DD>         \u8BBE\u7F6E\u622A\u6B62\u65E5\u671F
      --my-day                                  \u52A0\u5165\u201C\u6211\u7684\u4E00\u5929\u201D
      --important                               \u6807\u8BB0\u4E3A\u91CD\u8981
      --note <\u6587\u672C>                             \u6DFB\u52A0\u5907\u6CE8
      --step <\u6587\u672C>                             \u6DFB\u52A0\u6B65\u9AA4\uFF08\u53EF\u591A\u6B21\u4F20\u5165\uFF09
      --category <\u989C\u8272>                         \u6DFB\u52A0\u7C7B\u522B\u6807\u7B7E\uFF08\u53EF\u591A\u6B21\u4F20\u5165\uFF09
      --repeat <daily|weekdays|weekly|monthly|yearly>
      --reminder <YYYY-MM-DDTHH:mm>             \u8BBE\u7F6E\u63D0\u9192\u65F6\u95F4
  todo update <taskId> [\u9009\u9879] [--json]          \u4FEE\u6539\u4EFB\u52A1\u5C5E\u6027\uFF08--due none \u53EF\u6E05\u9664\u65E5\u671F\uFF09
  todo complete <taskId> [--json]               \u5B8C\u6210\u4EFB\u52A1\uFF08\u5FAA\u73AF\u4EFB\u52A1\u81EA\u52A8\u751F\u6210\u4E0B\u4E00\u671F\uFF09
  todo reopen <taskId> [--json]                 \u6062\u590D\u4E3A\u672A\u5B8C\u6210
  todo delete <taskId> [--json]                 \u5220\u9664\u4EFB\u52A1

\u6B65\u9AA4\u4E0E\u5217\u8868\u7BA1\u7406:
  todo step-add <taskId> <\u6B65\u9AA4\u6587\u672C> [--json]    \u6DFB\u52A0\u5B50\u6B65\u9AA4
  todo step-toggle <taskId> <stepId> [--json]   \u5207\u6362\u6B65\u9AA4\u5B8C\u6210\u72B6\u6001
  todo step-delete <taskId> <stepId> [--json]   \u5220\u9664\u5B50\u6B65\u9AA4
  todo list-create <\u540D\u79F0> [--emoji \u{1F4BC}] [--json] \u521B\u5EFA\u65B0\u6E05\u5355
  todo list-delete <\u540D\u79F0|ID> [--json]           \u5220\u9664\u81EA\u5B9A\u4E49\u6E05\u5355

\u63D0\u793A:
  - \u9ED8\u8BA4\u4F18\u5148\u8FDE\u63A5\u8FD0\u884C\u4E2D\u7684\u684C\u9762/Web\u670D\u52A1 (${API_BASE})\uFF0C\u4FEE\u6539\u540E\u754C\u9762\u5B9E\u65F6\u81EA\u52A8\u5237\u65B0\uFF1B
  - \u82E5\u670D\u52A1\u672A\u542F\u52A8\uFF0C\u81EA\u52A8\u76F4\u63A5\u8BFB\u5199\u672C\u5730\u6570\u636E\u6587\u4EF6: ${DEFAULT_DB_FILE}
  - \u6240\u6709\u547D\u4EE4\u5747\u652F\u6301 --json \u8F93\u51FA\u7ED3\u6784\u5316\u6570\u636E\u4F9B AI Agent \u89E3\u6790\u3002`);
}
function printTasksHuman(tasks) {
  if (tasks.length === 0) {
    console.log("\uFF08\u65E0\u5339\u914D\u4EFB\u52A1\uFF09");
    return;
  }
  for (const t of tasks) {
    const chk = t.status === "completed" ? "[\u2713]" : "[ ]";
    const star = t.importance === "high" ? "\u2605 " : "";
    const meta = [];
    if (t.listName) meta.push(t.listName);
    if (t.dueDate) meta.push(`\u622A\u6B62:${t.dueDate}`);
    if (t.myDayDate) meta.push(`\u6211\u7684\u4E00\u5929:${t.myDayDate}`);
    if (t.checklistItems && t.checklistItems.length > 0) {
      const done = t.checklistItems.filter((s) => s.isChecked).length;
      meta.push(`\u6B65\u9AA4:${done}/${t.checklistItems.length}`);
    }
    const metaStr = meta.length > 0 ? ` (${meta.join(" | ")})` : "";
    console.log(`${chk} ${star}${t.title}${metaStr}  [id:${t.id}]`);
  }
}
async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  const asJson = Boolean(flags.json);
  if (!cmd || cmd === "help" || flags.help) {
    printHelp();
    return;
  }
  const online = await isServerAlive();
  switch (cmd) {
    case "summary": {
      const data = online ? await apiReq("GET", "/api/v1/summary") : getSummary(loadDb(DEFAULT_DB_FILE));
      if (asJson) {
        console.log(JSON.stringify(data, null, 2));
      } else {
        const s = data;
        console.log(`\u{1F4C5} \u65E5\u671F: ${s.today}`);
        console.log(
          `\u{1F4CA} \u672A\u5B8C\u6210: ${s.counts.notStarted} | \u6211\u7684\u4E00\u5929: ${s.counts.myDay} | \u91CD\u8981: ${s.counts.important} | \u4ECA\u65E5\u5230\u671F: ${s.counts.dueToday} | \u5DF2\u903E\u671F: ${s.counts.overdue} | \u5DF2\u5B8C\u6210: ${s.counts.completed}`
        );
        console.log("\n\u{1F4CB} \u6E05\u5355:");
        for (const l of s.lists) {
          console.log(`  - ${l.emoji ? l.emoji + " " : ""}${l.displayName}: ${l.incompleteCount} \u9879\u672A\u5B8C\u6210  [id:${l.id}]`);
        }
      }
      break;
    }
    case "dump": {
      const data = online ? await apiReq("GET", "/api/v1/all") : loadDb(DEFAULT_DB_FILE);
      console.log(JSON.stringify(data, null, 2));
      break;
    }
    case "lists": {
      const data = online ? await apiReq(
        "GET",
        "/api/v1/lists"
      ) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        return { lists: db.lists, groups: db.groups };
      })();
      if (asJson) {
        console.log(JSON.stringify(data, null, 2));
      } else {
        for (const l of data.lists) {
          console.log(`- ${l.emoji ? l.emoji + " " : ""}${l.displayName}${l.isDefault ? " (\u9ED8\u8BA4)" : ""}  [id:${l.id}]`);
        }
      }
      break;
    }
    case "list-create": {
      const name = positional.slice(1).join(" ").trim();
      if (!name) throw new Error("\u8BF7\u63D0\u4F9B\u5217\u8868\u540D\u79F0: todo list-create <\u540D\u79F0>");
      const body = {
        displayName: name,
        emoji: strFlag(flags, "emoji"),
        themeId: strFlag(flags, "theme")
      };
      const res = online ? await apiReq("POST", "/api/v1/lists", body) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const r = createListInDb(db, body);
        saveDbAtomic(DEFAULT_DB_FILE, r.db);
        return { list: r.list };
      })();
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`\u5DF2\u521B\u5EFA\u5217\u8868: ${res.list.displayName} [id:${res.list.id}]`);
      }
      break;
    }
    case "list-delete": {
      const target = positional.slice(1).join(" ").trim();
      if (!target) throw new Error("\u8BF7\u63D0\u4F9B\u5217\u8868\u540D\u79F0\u6216 ID");
      const res = online ? await apiReq("DELETE", `/api/v1/lists/${encodeURIComponent(target)}`) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const found = resolveList(db, target);
        if (found.isDefault) throw new Error("\u4E0D\u80FD\u5220\u9664\u9ED8\u8BA4\u201C\u4EFB\u52A1\u201D\u5217\u8868");
        const nextDb = {
          ...db,
          lists: db.lists.filter((l) => l.id !== found.id),
          tasks: db.tasks.filter((t) => t.listId !== found.id)
        };
        saveDbAtomic(DEFAULT_DB_FILE, nextDb);
        return { ok: true, deletedList: found };
      })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `\u5DF2\u5220\u9664\u5217\u8868: ${target}`);
      break;
    }
    case "tasks": {
      const list = strFlag(flags, "list");
      const status = strFlag(flags, "status");
      const important = boolFlag(flags, "important");
      const myDay = boolFlag(flags, "my-day");
      const overdue = boolFlag(flags, "overdue");
      const dueRaw = strFlag(flags, "due");
      const dueDate = dueRaw ? normalizeDateInput(dueRaw) ?? void 0 : void 0;
      const q = strFlag(flags, "search") ?? strFlag(flags, "q");
      const category = strFlag(flags, "category");
      let result;
      if (online) {
        const qs = new URLSearchParams();
        if (list) qs.set("listName", list);
        if (status) qs.set("status", status);
        if (important) qs.set("importance", "high");
        if (myDay !== void 0) qs.set("myDay", String(myDay));
        if (overdue) qs.set("overdue", "true");
        if (dueDate) qs.set("dueDate", dueDate);
        if (q) qs.set("q", q);
        if (category) qs.set("category", category);
        result = await apiReq("GET", `/api/v1/tasks?${qs.toString()}`);
      } else {
        const db = loadDb(DEFAULT_DB_FILE);
        const listMap = new Map(db.lists.map((l) => [l.id, l.displayName]));
        const items = queryTasks(db, {
          listName: list,
          status,
          importance: important ? "high" : void 0,
          myDay,
          overdue,
          dueDate,
          q,
          category
        });
        result = {
          count: items.length,
          tasks: items.map((t) => ({ ...t, listName: listMap.get(t.listId) || "\u4EFB\u52A1" }))
        };
      }
      if (asJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        printTasksHuman(result.tasks);
      }
      break;
    }
    case "get": {
      const id = positional[1];
      if (!id) throw new Error("\u8BF7\u63D0\u4F9B\u4EFB\u52A1 ID");
      const res = online ? await apiReq(
        "GET",
        `/api/v1/tasks/${encodeURIComponent(id)}`
      ) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const t = db.tasks.find((x) => x.id === id);
        if (!t) throw new Error(`\u672A\u627E\u5230\u4EFB\u52A1: ${id}`);
        const l = db.lists.find((x) => x.id === t.listId);
        return { task: { ...t, listName: l?.displayName || "\u4EFB\u52A1" } };
      })();
      console.log(JSON.stringify(res.task, null, 2));
      break;
    }
    case "add": {
      const title = positional.slice(1).join(" ").trim();
      if (!title) throw new Error('\u8BF7\u63D0\u4F9B\u4EFB\u52A1\u6807\u9898: todo add "\u4EFB\u52A1\u5185\u5BB9"');
      const repeatType = strFlag(flags, "repeat");
      const body = {
        title,
        listName: strFlag(flags, "list"),
        dueDate: strFlag(flags, "due"),
        myDay: boolFlag(flags, "my-day"),
        important: boolFlag(flags, "important"),
        note: strFlag(flags, "note") ?? strFlag(flags, "body"),
        steps: arrFlag(flags, "step"),
        categories: arrFlag(flags, "category"),
        reminderDateTime: strFlag(flags, "reminder"),
        recurrence: repeatType ? { type: repeatType, interval: 1 } : void 0
      };
      const res = online ? await apiReq("POST", "/api/v1/tasks", body) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const r = createTaskInDb(db, body);
        saveDbAtomic(DEFAULT_DB_FILE, r.db);
        return { task: r.task };
      })();
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`\u5DF2\u6DFB\u52A0\u4EFB\u52A1: ${res.task.title} [id:${res.task.id}]`);
      }
      break;
    }
    case "update": {
      const id = positional[1];
      if (!id) throw new Error("\u8BF7\u63D0\u4F9B\u4EFB\u52A1 ID");
      const repeatRaw = strFlag(flags, "repeat");
      const remRaw = strFlag(flags, "reminder");
      const patch = {
        title: strFlag(flags, "title"),
        listName: strFlag(flags, "list"),
        dueDate: strFlag(flags, "due"),
        myDay: boolFlag(flags, "my-day"),
        important: boolFlag(flags, "important"),
        note: strFlag(flags, "note") ?? strFlag(flags, "body"),
        reminderDateTime: remRaw === "none" || remRaw === "null" ? null : remRaw,
        recurrence: repeatRaw === "none" || repeatRaw === "null" ? null : repeatRaw ? { type: repeatRaw, interval: 1 } : void 0
      };
      const res = online ? await apiReq(
        "PATCH",
        `/api/v1/tasks/${encodeURIComponent(id)}`,
        patch
      ) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const r = updateTaskInDb(db, id, patch);
        saveDbAtomic(DEFAULT_DB_FILE, r.db);
        return { task: r.task };
      })();
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`\u5DF2\u66F4\u65B0\u4EFB\u52A1: ${res.task.title} [id:${res.task.id}]`);
      }
      break;
    }
    case "complete": {
      const id = positional[1];
      if (!id) throw new Error("\u8BF7\u63D0\u4F9B\u4EFB\u52A1 ID");
      const res = online ? await apiReq(
        "POST",
        `/api/v1/tasks/${encodeURIComponent(id)}/complete`
      ) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const r = completeTaskInDb(db, id);
        saveDbAtomic(DEFAULT_DB_FILE, r.db);
        return { task: r.task, nextOccurrence: r.nextOccurrence };
      })();
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`\u5DF2\u5B8C\u6210: ${res.task.title}`);
        if (res.nextOccurrence) {
          console.log(`\u5DF2\u81EA\u52A8\u751F\u6210\u4E0B\u4E00\u671F\u5FAA\u73AF\u4EFB\u52A1: ${res.nextOccurrence.dueDate} [id:${res.nextOccurrence.id}]`);
        }
      }
      break;
    }
    case "reopen": {
      const id = positional[1];
      if (!id) throw new Error("\u8BF7\u63D0\u4F9B\u4EFB\u52A1 ID");
      const res = online ? await apiReq(
        "POST",
        `/api/v1/tasks/${encodeURIComponent(id)}/reopen`
      ) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const r = updateTaskInDb(db, id, { status: "notStarted" });
        saveDbAtomic(DEFAULT_DB_FILE, r.db);
        return { task: r.task };
      })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `\u5DF2\u6062\u590D\u4E3A\u672A\u5B8C\u6210: ${res.task.title}`);
      break;
    }
    case "delete": {
      const id = positional[1];
      if (!id) throw new Error("\u8BF7\u63D0\u4F9B\u4EFB\u52A1 ID");
      const res = online ? await apiReq(
        "DELETE",
        `/api/v1/tasks/${encodeURIComponent(id)}`
      ) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const r = deleteTaskInDb(db, id);
        saveDbAtomic(DEFAULT_DB_FILE, r.db);
        return { ok: true, deleted: r.deleted };
      })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `\u5DF2\u5220\u9664\u4EFB\u52A1: ${res.deleted.title}`);
      break;
    }
    case "step-add": {
      const taskId = positional[1];
      const text = positional.slice(2).join(" ").trim();
      if (!taskId || !text) throw new Error("\u7528\u6CD5: todo step-add <taskId> <\u6B65\u9AA4\u5185\u5BB9>");
      const res = online ? await apiReq("POST", `/api/v1/tasks/${encodeURIComponent(taskId)}/steps`, {
        displayName: text
      }) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const target = db.tasks.find((t) => t.id === taskId);
        if (!target) throw new Error(`\u672A\u627E\u5230\u4EFB\u52A1: ${taskId}`);
        const step = {
          id: uid("step"),
          displayName: text,
          isChecked: false,
          createdDateTime: (/* @__PURE__ */ new Date()).toISOString()
        };
        const nextDb = {
          ...db,
          tasks: db.tasks.map(
            (t) => t.id === taskId ? { ...t, checklistItems: [...t.checklistItems, step] } : t
          )
        };
        saveDbAtomic(DEFAULT_DB_FILE, nextDb);
        return { step };
      })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `\u5DF2\u6DFB\u52A0\u6B65\u9AA4: ${text}`);
      break;
    }
    case "step-toggle": {
      const taskId = positional[1];
      const stepId = positional[2];
      if (!taskId || !stepId) throw new Error("\u7528\u6CD5: todo step-toggle <taskId> <stepId>");
      const explicit = boolFlag(flags, "checked");
      let result;
      if (online) {
        const cur = await apiReq(
          "GET",
          `/api/v1/tasks/${encodeURIComponent(taskId)}`
        );
        const step = cur.task.checklistItems.find((s) => s.id === stepId);
        if (!step) throw new Error(`\u672A\u627E\u5230\u6B65\u9AA4: ${stepId}`);
        result = await apiReq(
          "PATCH",
          `/api/v1/tasks/${encodeURIComponent(taskId)}/steps/${encodeURIComponent(stepId)}`,
          { isChecked: explicit ?? !step.isChecked }
        );
      } else {
        const db = loadDb(DEFAULT_DB_FILE);
        const target = db.tasks.find((t) => t.id === taskId);
        if (!target) throw new Error(`\u672A\u627E\u5230\u4EFB\u52A1: ${taskId}`);
        const step = target.checklistItems.find((s) => s.id === stepId);
        if (!step) throw new Error(`\u672A\u627E\u5230\u6B65\u9AA4: ${stepId}`);
        const updatedStep = { ...step, isChecked: explicit ?? !step.isChecked };
        const nextDb = {
          ...db,
          tasks: db.tasks.map(
            (t) => t.id === taskId ? {
              ...t,
              checklistItems: t.checklistItems.map(
                (s) => s.id === stepId ? updatedStep : s
              )
            } : t
          )
        };
        saveDbAtomic(DEFAULT_DB_FILE, nextDb);
        result = { step: updatedStep };
      }
      console.log(JSON.stringify(result, null, 2));
      break;
    }
    case "step-delete": {
      const taskId = positional[1];
      const stepId = positional[2];
      if (!taskId || !stepId) throw new Error("\u7528\u6CD5: todo step-delete <taskId> <stepId>");
      const res = online ? await apiReq(
        "DELETE",
        `/api/v1/tasks/${encodeURIComponent(taskId)}/steps/${encodeURIComponent(stepId)}`
      ) : (() => {
        const db = loadDb(DEFAULT_DB_FILE);
        const target = db.tasks.find((t) => t.id === taskId);
        if (!target) throw new Error(`\u672A\u627E\u5230\u4EFB\u52A1: ${taskId}`);
        const nextDb = {
          ...db,
          tasks: db.tasks.map(
            (t) => t.id === taskId ? { ...t, checklistItems: t.checklistItems.filter((s) => s.id !== stepId) } : t
          )
        };
        saveDbAtomic(DEFAULT_DB_FILE, nextDb);
        return { ok: true };
      })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `\u5DF2\u5220\u9664\u6B65\u9AA4: ${stepId}`);
      break;
    }
    default:
      throw new Error(`\u672A\u77E5\u547D\u4EE4: ${cmd}\uFF0C\u8BF7\u8FD0\u884C "todo help" \u67E5\u770B\u5E2E\u52A9`);
  }
}
main().catch((err) => {
  console.error(`\u9519\u8BEF: ${err.message}`);
  process.exit(1);
});
