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
var import_mammoth = __toESM(require("mammoth"), 1);
var XLSX = __toESM(require("xlsx"), 1);
var import_node_child_process2 = require("node:child_process");
var import_node_fs5 = __toESM(require("node:fs"), 1);
var import_node_os4 = __toESM(require("node:os"), 1);
var import_node_path5 = __toESM(require("node:path"), 1);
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
function purgeExpiredTrashInDb(db, nowMs = Date.now()) {
  const currentTrash = Array.isArray(db.trash) ? db.trash : [];
  if (currentTrash.length === 0) {
    return { db, purgedTasks: [], purgedAttachments: [] };
  }
  const retentionDays = typeof db.settings.trashRetentionDays === "number" ? db.settings.trashRetentionDays : 30;
  const maxAgeMs = Math.max(0, retentionDays) * 24 * 60 * 60 * 1e3;
  const kept = [];
  const purgedTasks = [];
  const purgedAttachments = [];
  for (const item of currentTrash) {
    const deletedMs = Date.parse(item.deletedAt);
    const expired = retentionDays <= 0 || Number.isNaN(deletedMs) || nowMs - deletedMs >= maxAgeMs;
    if (expired) {
      purgedTasks.push(item);
      if (Array.isArray(item.attachments)) {
        purgedAttachments.push(...item.attachments);
      }
    } else {
      kept.push(item);
    }
  }
  if (purgedTasks.length === 0) {
    return { db, purgedTasks: [], purgedAttachments: [] };
  }
  return {
    db: { ...db, trash: kept },
    purgedTasks,
    purgedAttachments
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

// server/agent-service.ts
var import_node_child_process = require("node:child_process");
var import_node_fs4 = __toESM(require("node:fs"), 1);
var import_node_os3 = __toESM(require("node:os"), 1);
var import_node_path4 = __toESM(require("node:path"), 1);

// server/agent-log.ts
var import_node_fs3 = __toESM(require("node:fs"), 1);
var import_node_os2 = __toESM(require("node:os"), 1);
var import_node_path3 = __toESM(require("node:path"), 1);
var LOG_DIR = import_node_path3.default.join(import_node_os2.default.homedir(), ".microsoft-todo-local");
var LOG_FILE = import_node_path3.default.join(LOG_DIR, "ai-agent.log");
var MAX_BYTES = 5 * 1024 * 1024;
var MAX_FIELD_CHARS = 3e3;
var knownSize = -1;
function getAgentLogPath() {
  return LOG_FILE;
}
function truncate(value) {
  if (value.length <= MAX_FIELD_CHARS) return value;
  return `${value.slice(0, MAX_FIELD_CHARS)}\u2026(\u622A\u65AD\uFF0C\u5171 ${value.length} \u5B57\u7B26)`;
}
function logAgent(level, message, extra) {
  try {
    import_node_fs3.default.mkdirSync(LOG_DIR, { recursive: true });
    if (knownSize < 0) {
      try {
        knownSize = import_node_fs3.default.statSync(LOG_FILE).size;
      } catch {
        knownSize = 0;
      }
    }
    if (knownSize > MAX_BYTES) {
      try {
        import_node_fs3.default.renameSync(LOG_FILE, `${LOG_FILE}.1`);
      } catch {
      }
      knownSize = 0;
    }
    let payload = "";
    if (extra !== void 0) {
      let text;
      try {
        text = typeof extra === "string" ? extra : JSON.stringify(extra);
      } catch {
        text = String(extra);
      }
      payload = ` ${truncate(text)}`;
    }
    const line = `[${(/* @__PURE__ */ new Date()).toISOString()}] [${level}] ${message}${payload}
`;
    import_node_fs3.default.appendFileSync(LOG_FILE, line, "utf8");
    knownSize += Buffer.byteLength(line, "utf8");
  } catch {
  }
}
function readAgentLogTail(maxBytes = 256 * 1024) {
  try {
    if (!import_node_fs3.default.existsSync(LOG_FILE)) return "";
    const stat = import_node_fs3.default.statSync(LOG_FILE);
    const start = Math.max(0, stat.size - maxBytes);
    const fd = import_node_fs3.default.openSync(LOG_FILE, "r");
    try {
      const buf = Buffer.alloc(stat.size - start);
      import_node_fs3.default.readSync(fd, buf, 0, buf.length, start);
      return buf.toString("utf8");
    } finally {
      import_node_fs3.default.closeSync(fd);
    }
  } catch {
    return "";
  }
}
function logAgentBootSnapshot(info) {
  logAgent("info", "=== AI agent log started ===", {
    ...info,
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    logFile: LOG_FILE
  });
}

// src/utils/text.ts
function stripMarkdownToPlainText(raw) {
  if (!raw) return "";
  let text = raw.replace(/\r\n/g, "\n");
  text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_m, inner) => inner.trimEnd());
  text = text.replace(/```/g, "");
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    (_m, label, url) => label.trim() === url.trim() ? url : `${label} (${url})`
  );
  text = text.replace(/`([^`\n]+)`/g, "$1");
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "$1");
  text = text.replace(/__([^_\n]+)__/g, "$1");
  text = text.replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, "$1$2");
  text = text.replace(/~~([^~\n]+)~~/g, "$1");
  const lines = text.split("\n").map((line) => {
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      return "";
    }
    let next = line.replace(/^\s{0,3}#{1,6}\s+/, "");
    next = next.replace(/^\s*>\s?/, "");
    next = next.replace(/^(\s*)[-*+]\s+/, "$1\u2022 ");
    return next;
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
var CLI_WHITELIST_ORDER = [
  "codex",
  "codebuddy",
  "claude",
  "dsh",
  "antigravity"
];
function normalizeCliOrder(order) {
  const validSet = new Set(CLI_WHITELIST_ORDER);
  const seen = /* @__PURE__ */ new Set();
  const normalized = [];
  if (Array.isArray(order)) {
    for (const item of order) {
      if (validSet.has(item) && !seen.has(item)) {
        seen.add(item);
        normalized.push(item);
      }
    }
  }
  for (const fallback of CLI_WHITELIST_ORDER) {
    if (!seen.has(fallback)) {
      normalized.push(fallback);
    }
  }
  return normalized;
}

// server/agent-service.ts
var HIGH_RISK_ACTION_TYPES = /* @__PURE__ */ new Set([
  "delete_task",
  "permanently_delete_task",
  "empty_trash",
  "delete_list",
  "batch_delete_tasks"
]);
var TEXT_ATTACHMENT_EXTS = /* @__PURE__ */ new Set([
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".yaml",
  ".yml",
  ".xml",
  ".html",
  ".htm",
  ".log",
  ".ini",
  ".conf",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".py",
  ".sql",
  ".css",
  ".sh",
  ".bat",
  ".ps1"
]);
function quoteCmdArg(arg) {
  if (arg === "") return '""';
  if (/[\s"&|<>^()!%]/.test(arg)) {
    return `"${arg.replace(/"/g, '\\"')}"`;
  }
  return arg;
}
function resolveWindowsSafeInvocation(executable, args) {
  const isBatch = process.platform === "win32" && /\.(cmd|bat)$/i.test(executable);
  if (!isBatch) {
    return { bin: executable, args, verbatim: false };
  }
  if (/doubao\.cmd$/i.test(executable)) {
    const dir = import_node_path4.default.dirname(executable);
    const nodeBin = import_node_path4.default.join(dir, "node.exe");
    const runCjs = import_node_path4.default.join(dir, "node_modules", "@bytedance", "doubao-cli", "scripts", "run.cjs");
    if (import_node_fs4.default.existsSync(nodeBin) && import_node_fs4.default.existsSync(runCjs)) {
      return { bin: nodeBin, args: [runCjs, ...args], verbatim: false };
    }
  }
  const quotedCmd = [`"${executable}"`, ...args.map(quoteCmdArg)].join(" ");
  return {
    bin: process.env.ComSpec || "cmd.exe",
    args: ["/d", "/s", "/c", `"${quotedCmd}"`],
    verbatim: true
  };
}
var nodeShimDir;
function ensureNodeShim() {
  if (nodeShimDir !== void 0) return nodeShimDir;
  try {
    const dir = import_node_path4.default.join(import_node_os3.default.tmpdir(), "todo-node-shim");
    import_node_fs4.default.mkdirSync(dir, { recursive: true });
    const shim = import_node_path4.default.join(dir, "node.cmd");
    const content = [
      "@echo off",
      "set ELECTRON_RUN_AS_NODE=1",
      'if "%TODO_CLI_NODE%"=="" exit /b 9009',
      '"%TODO_CLI_NODE%" %*',
      ""
    ].join("\r\n");
    let existing = "";
    try {
      existing = import_node_fs4.default.readFileSync(shim, "utf8");
    } catch {
    }
    if (existing !== content) import_node_fs4.default.writeFileSync(shim, content, "utf8");
    nodeShimDir = dir;
  } catch {
    nodeShimDir = null;
  }
  return nodeShimDir;
}
function collectNodeDirs(roots, maxDepth = 2) {
  const found = [];
  const walk = (dir, depth) => {
    if (depth < 0 || found.length > 8) return;
    try {
      if (import_node_fs4.default.existsSync(import_node_path4.default.join(dir, "node.exe"))) {
        found.push(dir);
        return;
      }
      for (const entry of import_node_fs4.default.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (/^(node_modules|\.git|Cache|CachedData|logs?)$/i.test(entry.name)) continue;
        walk(import_node_path4.default.join(dir, entry.name), depth - 1);
      }
    } catch {
    }
  };
  for (const root of roots) {
    if (root) walk(root, maxDepth);
  }
  return found;
}
function buildCliEnv(executable) {
  const env = { ...process.env };
  const exeDir = import_node_path4.default.dirname(executable);
  const localAppData = process.env.LOCALAPPDATA || "";
  const appData = process.env.APPDATA || "";
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const quickDirs = [
    exeDir,
    import_node_path4.default.join(exeDir, "bin"),
    import_node_path4.default.join(exeDir, "node"),
    localAppData ? import_node_path4.default.join(localAppData, "WorkBuddyCLI") : "",
    localAppData ? import_node_path4.default.join(localAppData, "Programs", "WorkBuddyCLI") : "",
    appData ? import_node_path4.default.join(appData, "npm") : "",
    import_node_path4.default.join(programFiles, "nodejs"),
    import_node_path4.default.join(programFilesX86, "nodejs"),
    localAppData ? import_node_path4.default.join(localAppData, "Programs", "nodejs") : "",
    localAppData ? import_node_path4.default.join(localAppData, "Volta") : ""
  ].filter(Boolean);
  let nodeDirs = [];
  for (const dir of quickDirs) {
    try {
      if (import_node_fs4.default.existsSync(import_node_path4.default.join(dir, "node.exe"))) nodeDirs.push(dir);
    } catch {
    }
  }
  if (nodeDirs.length === 0) {
    nodeDirs = collectNodeDirs(
      [exeDir, localAppData ? import_node_path4.default.join(localAppData, "WorkBuddyCLI") : ""].filter(Boolean),
      2
    );
  }
  const pathParts = [];
  if (nodeDirs.length > 0) {
    pathParts.push(...Array.from(new Set(nodeDirs)));
    logAgent("info", "cli env: using node dirs", { executable, nodeDirs: Array.from(new Set(nodeDirs)) });
  } else {
    const shim = ensureNodeShim();
    if (shim) {
      pathParts.push(shim);
      env.TODO_CLI_NODE = process.execPath;
      logAgent("warn", "cli env: node.exe not found, using electron-as-node shim", {
        executable,
        shim,
        nodeExe: process.execPath
      });
    }
  }
  if (pathParts.length > 0) {
    env.PATH = `${pathParts.join(import_node_path4.default.delimiter)}${import_node_path4.default.delimiter}${env.PATH || ""}`;
  }
  return env;
}
function cliFailureHint(stderr) {
  if (/不是内部或外部命令|is not recognized|command not found/i.test(stderr)) {
    return "\n\u63D0\u793A\uFF1A\u8FD9\u4E2A CLI \u4F9D\u8D56 Node.js\uFF0C\u4F46\u7CFB\u7EDF\u91CC\u627E\u4E0D\u5230 node.exe\u3002\u8BF7\u5B89\u88C5 Node.js\uFF08https://nodejs.org\uFF09\u6216\u5728\u300C\u8BBE\u7F6E \u2192 AI \u52A9\u624B\u300D\u91CC\u628A CLI \u8DEF\u5F84\u6307\u5411\u5B8C\u6574\u53EF\u6267\u884C\u6587\u4EF6\u3002";
  }
  return "";
}
function execFileAsync(file, args, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const inv = resolveWindowsSafeInvocation(file, args);
    (0, import_node_child_process.execFile)(
      inv.bin,
      inv.args,
      {
        timeout: timeoutMs,
        windowsHide: true,
        windowsVerbatimArguments: inv.verbatim,
        env: buildCliEnv(file)
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: String(stdout || "").trim(),
          stderr: String(stderr || "").trim()
        });
      }
    );
  });
}
var CODEBUDDY_MODELS = [
  "hy4flash-free",
  "hy4std",
  "deepseek-v4.1-flash",
  "glm-5.4",
  "kimi-k3.1-pro",
  "deepseek-v4-pro",
  "minimax-m3.1-flash"
];
function readWindowsRegistryPathSync() {
  if (process.platform !== "win32") return [];
  const paths = [];
  const keys = [
    ["HKCU\\Environment", "Path"],
    ["HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment", "Path"]
  ];
  for (const [key, val] of keys) {
    try {
      const out = (0, import_node_child_process.execFileSync)("reg", ["query", key, "/v", val], {
        timeout: 1200,
        windowsHide: true,
        encoding: "utf8"
      });
      const match = out.match(/Path\s+REG_(?:EXPAND_)?SZ\s+(.+)/i);
      if (match?.[1]) {
        for (const seg of match[1].trim().split(";")) {
          const clean = seg.trim().replace(/%([^%]+)%/g, (_, envName) => process.env[envName] || "");
          if (clean) paths.push(clean);
        }
      }
    } catch {
    }
  }
  return paths;
}
function getAllCliSearchDirs() {
  const home = import_node_os3.default.homedir();
  const localAppData = process.env.LOCALAPPDATA || import_node_path4.default.join(home, "AppData", "Local");
  const appData = process.env.APPDATA || import_node_path4.default.join(home, "AppData", "Roaming");
  const programData = process.env.ProgramData || "C:\\ProgramData";
  const seen = /* @__PURE__ */ new Set();
  const dirs = [];
  const addDir = (d) => {
    if (!d) return;
    const norm = import_node_path4.default.normalize(d);
    const key = norm.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      dirs.push(norm);
    }
  };
  for (const seg of (process.env.PATH || "").split(import_node_path4.default.delimiter)) addDir(seg);
  for (const seg of readWindowsRegistryPathSync()) addDir(seg);
  [
    import_node_path4.default.join(appData, "npm"),
    import_node_path4.default.join(localAppData, "pnpm"),
    import_node_path4.default.join(home, ".bun", "bin"),
    import_node_path4.default.join(home, ".local", "bin"),
    import_node_path4.default.join(home, "scoop", "shims"),
    import_node_path4.default.join(programData, "chocolatey", "bin"),
    import_node_path4.default.join(home, ".cargo", "bin"),
    import_node_path4.default.join(home, ".volta", "bin"),
    import_node_path4.default.join(localAppData, "Programs", "Ollama"),
    import_node_path4.default.join(localAppData, "OfficeCLI"),
    import_node_path4.default.join(home, ".gemini", "antigravity", "bin"),
    import_node_path4.default.join(localAppData, "Microsoft", "WindowsApps")
  ].forEach(addDir);
  try {
    const pyRoot = import_node_path4.default.join(localAppData, "Programs", "Python");
    if (import_node_fs4.default.existsSync(pyRoot)) {
      for (const entry of import_node_fs4.default.readdirSync(pyRoot, { withFileTypes: true })) {
        if (entry.isDirectory()) addDir(import_node_path4.default.join(pyRoot, entry.name, "Scripts"));
      }
    }
  } catch {
  }
  try {
    const nvmRoot = import_node_path4.default.join(home, ".nvm", "versions", "node");
    if (import_node_fs4.default.existsSync(nvmRoot)) {
      for (const entry of import_node_fs4.default.readdirSync(nvmRoot, { withFileTypes: true })) {
        if (entry.isDirectory()) addDir(import_node_path4.default.join(nvmRoot, entry.name, "bin"));
      }
    }
  } catch {
  }
  return dirs;
}
function findInSearchDirs(names, searchDirs) {
  for (const dir of searchDirs) {
    for (const name of names) {
      const candidate = import_node_path4.default.join(dir, name);
      try {
        if (import_node_fs4.default.existsSync(candidate) && import_node_fs4.default.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
      }
    }
  }
  return null;
}
function firstExistingFile(candidates) {
  for (const c of candidates) {
    if (!c) continue;
    try {
      if (import_node_fs4.default.existsSync(c) && import_node_fs4.default.statSync(c).isFile()) {
        return c;
      }
    } catch {
    }
  }
  return null;
}
function readCodexLocalModels(home) {
  const models = [];
  const seen = /* @__PURE__ */ new Set();
  const addModel = (m) => {
    const clean = (m || "").trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      models.push(clean);
    }
  };
  let defaultModel;
  let catalogPath = import_node_path4.default.join(home, ".codex", "models.json");
  try {
    const cfgPath = import_node_path4.default.join(home, ".codex", "config.toml");
    if (import_node_fs4.default.existsSync(cfgPath)) {
      const text = import_node_fs4.default.readFileSync(cfgPath, "utf8");
      const modelMatch = text.match(/^\s*model\s*=\s*["']([^"']+)["']/m);
      if (modelMatch?.[1]) {
        defaultModel = modelMatch[1].trim();
        addModel(defaultModel);
      }
      const catalogMatch = text.match(/^\s*model_catalog_json\s*=\s*["']([^"']+)["']/m);
      if (catalogMatch?.[1]) {
        catalogPath = catalogMatch[1].trim();
      }
    }
  } catch {
  }
  try {
    if (import_node_fs4.default.existsSync(catalogPath)) {
      const raw = JSON.parse(import_node_fs4.default.readFileSync(catalogPath, "utf8"));
      for (const m of raw.models || []) {
        addModel(m.slug || m.id);
      }
    }
  } catch {
  }
  return { defaultModel, models };
}
async function scanLocalAgentClis(cliOrder) {
  const home = import_node_os3.default.homedir();
  const localAppData = process.env.LOCALAPPDATA || import_node_path4.default.join(home, "AppData", "Local");
  const searchDirs = getAllCliSearchDirs();
  const probeTasks = [];
  probeTasks.push(
    (async () => {
      const codexExe = firstExistingFile([
        findInSearchDirs(["codex.exe", "codex.cmd", "codex"], searchDirs),
        import_node_path4.default.join(home, ".codex", ".sandbox-bin", "codex.exe"),
        import_node_path4.default.join(home, ".codex", "plugins", ".plugin-appserver", "codex.exe")
      ]);
      if (!codexExe) return null;
      const [verRes, loginRes] = await Promise.all([
        execFileAsync(codexExe, ["--version"], 2e3),
        execFileAsync(codexExe, ["login", "status"], 2500)
      ]);
      const loginOut = `${loginRes.stdout} ${loginRes.stderr}`;
      const isLoggedIn = /logged in/i.test(loginOut);
      const codexCatalog = readCodexLocalModels(home);
      return {
        id: "codex",
        name: "Codex CLI",
        engineType: "codex",
        executable: codexExe,
        version: verRes.stdout || void 0,
        available: true,
        supportsNativeTools: false,
        category: "chat-agent",
        models: codexCatalog.models.length > 0 ? codexCatalog.models : void 0,
        detail: `${isLoggedIn ? "\u5DF2\u767B\u5F55\u9A8C\u8BC1" : "\u5DF2\u5B89\u88C5\uFF0C\u8BF7\u786E\u8BA4 codex login \u72B6\u6001"}${codexCatalog.models.length > 0 ? ` \xB7 \u652F\u6301 ${codexCatalog.models.length} \u4E2A\u6A21\u578B` : ""}`
      };
    })()
  );
  probeTasks.push(
    (async () => {
      const claudeExe = firstExistingFile([
        findInSearchDirs(["claude.exe", "claude.cmd", "claude"], searchDirs),
        import_node_path4.default.join(home, ".claude", "local", "claude.exe")
      ]);
      if (!claudeExe) return null;
      const verRes = await execFileAsync(claudeExe, ["--version"], 2e3);
      return {
        id: "claude",
        name: "Claude Code CLI",
        engineType: "claude",
        executable: claudeExe,
        version: verRes.stdout || void 0,
        available: true,
        supportsNativeTools: false,
        category: "chat-agent",
        detail: "\u5DF2\u5B89\u88C5\uFF0C\u901A\u8FC7 claude -p \u975E\u4EA4\u4E92\u6A21\u5F0F\u8C03\u7528"
      };
    })()
  );
  probeTasks.push(
    (async () => {
      const agyCliExe = firstExistingFile([
        findInSearchDirs(["agy.exe", "agy.cmd", "agy", "antigravity.cmd", "antigravity"], searchDirs),
        import_node_path4.default.join(home, ".gemini", "antigravity", "bin", "agy.exe"),
        import_node_path4.default.join(home, ".gemini", "antigravity", "bin", "agy.cmd"),
        import_node_path4.default.join(localAppData, "Programs", "antigravity", "bin", "agy.cmd"),
        import_node_path4.default.join(localAppData, "Programs", "antigravity", "bin", "agy.exe")
      ]);
      if (agyCliExe) {
        const verRes = await execFileAsync(agyCliExe, ["--version"], 2e3);
        return {
          id: "antigravity",
          name: "Antigravity CLI",
          engineType: "antigravity",
          executable: agyCliExe,
          version: verRes.ok && verRes.stdout ? verRes.stdout.split(/\r?\n/)[0] : void 0,
          available: true,
          supportsNativeTools: false,
          category: "chat-agent",
          detail: "\u5DF2\u68C0\u6D4B\u5230 Antigravity CLI\uFF08agy\uFF09"
        };
      }
      const agyClientExe = firstExistingFile([
        import_node_path4.default.join(home, ".gemini", "antigravity", "bin", "agentapi.bat"),
        import_node_path4.default.join(localAppData, "Programs", "antigravity", "Antigravity.exe"),
        import_node_path4.default.join(localAppData, "Programs", "Antigravity", "Antigravity.exe")
      ]);
      if (!agyClientExe) return null;
      return {
        id: "antigravity",
        name: "Antigravity CLI",
        engineType: "antigravity",
        executable: agyClientExe,
        available: false,
        supportsNativeTools: false,
        category: "chat-agent",
        detail: "\u5DF2\u5B89\u88C5 Antigravity \u5BA2\u6237\u7AEF\uFF0C\u6682\u672A\u68C0\u6D4B\u5230\u72EC\u7ACB agy \u65E0\u5934 CLI\uFF08\u6216\u8BF7\u624B\u52A8\u586B\u5199 agy \u8DEF\u5F84\uFF09"
      };
    })()
  );
  probeTasks.push(
    (async () => {
      const cbExe = firstExistingFile([
        findInSearchDirs(["codebuddy.cmd", "codebuddy.exe", "codebuddy", "cbc.cmd", "cbc"], searchDirs)
      ]);
      if (!cbExe) return null;
      const verRes = await execFileAsync(cbExe, ["--version"], 2500);
      return {
        id: "codebuddy",
        name: "CodeBuddy CLI",
        engineType: "codebuddy",
        executable: cbExe,
        version: verRes.stdout || void 0,
        available: true,
        supportsNativeTools: false,
        category: "chat-agent",
        models: CODEBUDDY_MODELS,
        detail: `\u5DF2\u5C31\u7EEA\uFF08\u901A\u8FC7 -p \u6A21\u5F0F\u8C03\u7528\uFF0C\u652F\u6301 ${CODEBUDDY_MODELS.length} \u4E2A\u6A21\u578B\uFF09`
      };
    })()
  );
  probeTasks.push(
    (async () => {
      const dshExe = firstExistingFile([
        findInSearchDirs(["dsh.cmd", "dsh.exe", "dsh"], searchDirs),
        import_node_path4.default.join(
          localAppData,
          "Programs",
          "DeepSeek Harness",
          "resources",
          "runtime",
          "cli",
          "bin",
          "dsh.cmd"
        )
      ]);
      if (!dshExe) return null;
      const verRes = await execFileAsync(dshExe, ["--version"], 2500);
      return {
        id: "dsh",
        name: "DeepSeek Harness CLI",
        engineType: "dsh",
        executable: dshExe,
        version: verRes.stdout || void 0,
        available: true,
        supportsNativeTools: false,
        category: "chat-agent",
        detail: "\u5DF2\u5C31\u7EEA\uFF08\u901A\u8FC7 dsh --profile headless \u975E\u4EA4\u4E92\u6A21\u5F0F\u8C03\u7528\uFF09"
      };
    })()
  );
  const resolved = (await Promise.all(probeTasks)).filter(
    (item) => item !== null
  );
  const order = normalizeCliOrder(cliOrder);
  resolved.sort((a, b) => {
    const ia = order.indexOf(a.engineType);
    const ib = order.indexOf(b.engineType);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
  return resolved;
}
function getHistoryFilePath(todoDir) {
  return import_node_path4.default.join(todoDir, "agent-history.json");
}
function loadAgentHistory(todoDir) {
  const file = getHistoryFilePath(todoDir);
  if (!import_node_fs4.default.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(import_node_fs4.default.readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function saveAgentHistory(todoDir, conversations) {
  const file = getHistoryFilePath(todoDir);
  import_node_fs4.default.mkdirSync(import_node_path4.default.dirname(file), { recursive: true });
  const trimmed = conversations.slice(0, 50).map((c) => ({
    ...c,
    messages: c.messages.slice(-100)
  }));
  const tmpFile = `${file}.tmp.${process.pid}.${Date.now()}`;
  import_node_fs4.default.writeFileSync(tmpFile, JSON.stringify(trimmed, null, 2), "utf8");
  import_node_fs4.default.renameSync(tmpFile, file);
}
function extractDocxOrPdfWithPython(absPath) {
  const pyCode = [
    "import sys, os",
    "p = sys.argv[1]",
    "ext = os.path.splitext(p)[1].lower()",
    'out = ""',
    'if ext == ".docx":',
    "    import zipfile, xml.etree.ElementTree as ET",
    "    with zipfile.ZipFile(p) as z:",
    '        xml = z.read("word/document.xml")',
    "    root = ET.fromstring(xml)",
    '    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}',
    "    paras = []",
    '    for para in root.findall(".//w:p", ns):',
    '        texts = [t.text for t in para.findall(".//w:t", ns) if t.text]',
    '        if texts: paras.append("".join(texts))',
    '    out = "\\n".join(paras)',
    'elif ext == ".pdf":',
    "    try:",
    "        import fitz",
    "        doc = fitz.open(p)",
    '        out = "\\n".join(page.get_text() for page in doc[:15])',
    "    except Exception:",
    "        from markitdown import MarkItDown",
    "        out = MarkItDown().convert(p).text_content",
    "else:",
    "    from markitdown import MarkItDown",
    "    out = MarkItDown().convert(p).text_content",
    "print(out[:8000])"
  ].join("\n");
  return new Promise((resolve) => {
    const pyBin = process.platform === "win32" ? "python" : "python3";
    (0, import_node_child_process.execFile)(
      pyBin,
      ["-c", pyCode, absPath],
      { timeout: 5e3, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: "utf-8" } },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        const text = String(stdout || "").trim();
        resolve(text || null);
      }
    );
  });
}
var IMAGE_ATTACHMENT_EXTS = /* @__PURE__ */ new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"]);
function resolveAttachmentAbsPath(ctx, att) {
  if (!att.storedName) return null;
  const paths = ctx.getStoragePaths();
  const roots = [paths.attachmentsDir, ctx.getTrashAttachmentsDir()];
  for (const root of roots) {
    const resolved = ctx.resolveSafePathInDir(root, att.storedName);
    if (resolved && import_node_fs4.default.existsSync(resolved)) {
      return resolved;
    }
  }
  return null;
}
async function readTaskAttachmentText(ctx, att) {
  const absTarget = resolveAttachmentAbsPath(ctx, att);
  if (!absTarget) {
    return `[\u627E\u4E0D\u5230\u672C\u5730\u6587\u4EF6\uFF1A${att.name}]`;
  }
  const ext = import_node_path4.default.extname(att.name || att.storedName).toLowerCase();
  if (TEXT_ATTACHMENT_EXTS.has(ext) || att.mimeType.startsWith("text/")) {
    try {
      const stat = import_node_fs4.default.statSync(absTarget);
      if (stat.size > 512 * 1024) {
        const fd = import_node_fs4.default.openSync(absTarget, "r");
        const buf = Buffer.alloc(16384);
        const bytesRead = import_node_fs4.default.readSync(fd, buf, 0, 16384, 0);
        import_node_fs4.default.closeSync(fd);
        return buf.subarray(0, bytesRead).toString("utf8") + "\n...[\u6587\u4EF6\u8F83\u5927\uFF0C\u4EC5\u622A\u53D6\u524D 16KB]";
      }
      return import_node_fs4.default.readFileSync(absTarget, "utf8").slice(0, 16e3);
    } catch (err) {
      return `[\u8BFB\u53D6\u6587\u672C\u9644\u4EF6\u5931\u8D25\uFF1A${err.message}]`;
    }
  }
  if ([".pdf", ".docx", ".xlsx", ".pptx"].includes(ext)) {
    const extracted = await extractDocxOrPdfWithPython(absTarget);
    if (extracted) return extracted;
    return `[\u65E0\u6CD5\u63D0\u53D6\u6587\u6863\u6587\u672C\uFF08${ext}\uFF09\uFF0C\u53EF\u80FD\u662F\u626B\u63CF\u4EF6\u6216\u7F3A\u5C11\u89E3\u6790\u5E93]`;
  }
  return `[\u975E\u7EAF\u6587\u672C\u9644\u4EF6\uFF1A${att.name}\uFF08${att.mimeType || ext || "\u672A\u77E5\u683C\u5F0F"}\uFF0C${att.size} \u5B57\u8282\uFF09]`;
}
async function buildChatAttachmentsContext(ctx, attachments) {
  if (attachments.length === 0) {
    return { textSection: "", imagePaths: [], imageBase64s: [], imageDataUrls: [] };
  }
  const parts = [];
  const imagePaths = [];
  const imageBase64s = [];
  const imageDataUrls = [];
  for (const att of attachments.slice(0, 6)) {
    const ext = import_node_path4.default.extname(att.name || att.storedName || "").toLowerCase();
    const isImage = IMAGE_ATTACHMENT_EXTS.has(ext) || att.mimeType?.startsWith("image/");
    const absPath = resolveAttachmentAbsPath(ctx, att);
    if (isImage) {
      if (absPath) {
        imagePaths.push(absPath);
        try {
          const stat = import_node_fs4.default.statSync(absPath);
          if (stat.size <= 5 * 1024 * 1024) {
            const b64 = import_node_fs4.default.readFileSync(absPath).toString("base64");
            const mime = att.mimeType && att.mimeType.startsWith("image/") ? att.mimeType : `image/${ext.replace(".", "") || "png"}`;
            imageBase64s.push(b64);
            imageDataUrls.push(`data:${mime};base64,${b64}`);
          }
        } catch {
        }
      }
      parts.push(
        `- [\u56FE\u7247\u9644\u4EF6] ${att.name}\uFF08${att.mimeType || ext || "image"}\uFF0C${att.size} \u5B57\u8282${absPath ? `\uFF0C\u672C\u5730\u8DEF\u5F84\uFF1A${absPath}` : ""}\uFF09`
      );
      continue;
    }
    const extracted = await readTaskAttachmentText(ctx, att);
    parts.push(
      `--- \u9644\u4EF6\uFF1A${att.name} (${att.size} \u5B57\u8282) ---
${extracted.slice(0, 6e3)}`
    );
  }
  return {
    textSection: parts.length > 0 ? `\u3010\u7528\u6237\u968F\u672C\u6B21\u6D88\u606F\u4E0A\u4F20\u7684\u9644\u4EF6\uFF08\u5171 ${attachments.length} \u4E2A\uFF09\u3011
${parts.join("\n\n")}` : "",
    imagePaths,
    imageBase64s,
    imageDataUrls
  };
}
function resolveTaskFromDb(db, taskId, taskTitle) {
  if (typeof taskId === "string" && taskId.trim()) {
    const byId = db.tasks.find((t) => t.id === taskId.trim());
    if (byId) return byId;
  }
  if (typeof taskTitle === "string" && taskTitle.trim()) {
    const key = taskTitle.trim().toLowerCase();
    const exact = db.tasks.find((t) => t.title.trim().toLowerCase() === key);
    if (exact) return exact;
    const partial = db.tasks.find((t) => t.title.toLowerCase().includes(key));
    if (partial) return partial;
  }
  return null;
}
function isActionHighRisk(action) {
  if (HIGH_RISK_ACTION_TYPES.has(action.type)) return true;
  if (action.type === "batch_update_tasks") {
    const ids = Array.isArray(action.params.taskIds) ? action.params.taskIds : [];
    return ids.length >= 2;
  }
  return false;
}
function buildActionSummary(db, type, params) {
  const taskRef = resolveTaskFromDb(db, params.taskId, params.taskTitle);
  const targetLabel = taskRef ? `\u300C${taskRef.title}\u300D` : String(params.taskTitle || params.taskId || "\u76EE\u6807\u4EFB\u52A1");
  switch (type) {
    case "create_task": {
      const attCount = Array.isArray(params.attachments) ? params.attachments.length : 0;
      return `\u521B\u5EFA\u4EFB\u52A1\u300C${String(params.title || "\u65B0\u4EFB\u52A1")}\u300D${params.dueDate ? `\uFF08\u622A\u6B62 ${params.dueDate}\uFF09` : ""}${attCount > 0 ? `\uFF08\u542B ${attCount} \u4E2A\u9644\u4EF6\uFF09` : ""}`;
    }
    case "update_task":
      return `\u66F4\u65B0\u4EFB\u52A1${targetLabel}`;
    case "complete_task":
      return `\u6807\u8BB0\u5B8C\u6210\u4EFB\u52A1${targetLabel}`;
    case "reopen_task":
      return `\u91CD\u65B0\u6253\u5F00\u4EFB\u52A1${targetLabel}`;
    case "delete_task":
      return `\u5220\u9664\u4EFB\u52A1${targetLabel}\uFF08\u79FB\u5165\u56DE\u6536\u7AD9\uFF09`;
    case "permanently_delete_task": {
      const trashed = (db.trash || []).find(
        (t) => typeof params.taskId === "string" && t.id === params.taskId || typeof params.taskTitle === "string" && t.title.toLowerCase().includes(params.taskTitle.toLowerCase())
      );
      return `\u5F7B\u5E95\u5220\u9664\u4EFB\u52A1\u300C${trashed?.title || String(params.taskTitle || params.taskId || "")}\u300D\u53CA\u5BF9\u5E94\u9644\u4EF6`;
    }
    case "restore_task":
      return `\u4ECE\u56DE\u6536\u7AD9\u8FD8\u539F\u4EFB\u52A1`;
    case "empty_trash":
      return `\u5F7B\u5E95\u6E05\u7A7A\u56DE\u6536\u7AD9\uFF08\u5171 ${(db.trash || []).length} \u9879\u4EFB\u52A1\u53CA\u9644\u4EF6\uFF09`;
    case "add_step": {
      const steps = Array.isArray(params.steps) ? params.steps : [params.title];
      return `\u4E3A${targetLabel}\u6DFB\u52A0 ${steps.filter(Boolean).length} \u4E2A\u6B65\u9AA4`;
    }
    case "toggle_step":
      return `\u5207\u6362${targetLabel}\u7684\u6B65\u9AA4\u5B8C\u6210\u72B6\u6001`;
    case "delete_step":
      return `\u5220\u9664${targetLabel}\u4E2D\u7684\u6B65\u9AA4`;
    case "create_list":
      return `\u65B0\u5EFA\u6E05\u5355\u300C${String(params.displayName || params.name || "\u65B0\u6E05\u5355")}\u300D`;
    case "delete_list": {
      const list = db.lists.find(
        (l) => l.id === params.listId || typeof params.listName === "string" && l.displayName.toLowerCase() === params.listName.toLowerCase()
      );
      return `\u5220\u9664\u6E05\u5355\u300C${list?.displayName || String(params.listName || params.listId || "")}\u300D\u53CA\u5176\u4EFB\u52A1`;
    }
    case "move_task":
      return `\u79FB\u52A8\u4EFB\u52A1${targetLabel}\u81F3\u6E05\u5355\u300C${String(params.listName || params.listId || "")}\u300D`;
    case "batch_update_tasks": {
      const ids = Array.isArray(params.taskIds) ? params.taskIds : [];
      const titles = ids.map((id) => db.tasks.find((t) => t.id === id)?.title).filter(Boolean).slice(0, 3);
      return `\u6279\u91CF\u66F4\u65B0 ${ids.length} \u9879\u4EFB\u52A1${titles.length ? `\uFF08${titles.join("\u3001")}${ids.length > 3 ? "\u7B49" : ""}\uFF09` : ""}`;
    }
    case "batch_delete_tasks": {
      const ids = Array.isArray(params.taskIds) ? params.taskIds : [];
      return `\u6279\u91CF\u5220\u9664 ${ids.length} \u9879\u4EFB\u52A1`;
    }
    default:
      return `${type}`;
  }
}
function applySingleActionToDb(ctx, db, type, params) {
  const prevDb = db;
  switch (type) {
    case "create_task": {
      const { db: nextDb, task } = createTaskInDb(db, {
        title: String(params.title || "").trim(),
        listId: typeof params.listId === "string" ? params.listId : void 0,
        listName: typeof params.listName === "string" ? params.listName : void 0,
        dueDate: params.dueDate,
        myDay: typeof params.myDay === "boolean" ? params.myDay : void 0,
        important: typeof params.important === "boolean" ? params.important : void 0,
        importance: params.importance,
        reminderDateTime: typeof params.reminderDateTime === "string" || params.reminderDateTime === null ? params.reminderDateTime : void 0,
        body: typeof params.body === "string" ? params.body : void 0,
        steps: Array.isArray(params.steps) ? params.steps.map(String) : void 0,
        categories: Array.isArray(params.categories) ? params.categories : void 0,
        attachments: Array.isArray(params.attachments) ? params.attachments : void 0
      });
      return { nextDb, resultText: `\u5DF2\u521B\u5EFA\u4EFB\u52A1\u300C${task.title}\u300D(id: ${task.id})` };
    }
    case "update_task": {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1");
      let bodyPatch = typeof params.body === "string" ? params.body : void 0;
      if (typeof params.appendBody === "string" && params.appendBody.trim()) {
        bodyPatch = target.body ? `${target.body}
${params.appendBody.trim()}` : params.appendBody.trim();
      }
      const { db: nextDb, task } = updateTaskInDb(db, target.id, {
        title: typeof params.title === "string" ? params.title : void 0,
        listId: typeof params.listId === "string" ? params.listId : void 0,
        listName: typeof params.listName === "string" ? params.listName : void 0,
        status: params.status === "completed" || params.status === "notStarted" ? params.status : void 0,
        importance: params.importance,
        important: typeof params.important === "boolean" ? params.important : void 0,
        myDay: typeof params.myDay === "boolean" ? params.myDay : void 0,
        dueDate: params.dueDate,
        reminderDateTime: params.reminderDateTime !== void 0 ? params.reminderDateTime : void 0,
        recurrence: params.recurrence !== void 0 ? params.recurrence : void 0,
        categories: Array.isArray(params.categories) ? params.categories : void 0,
        body: bodyPatch
      });
      return { nextDb, resultText: `\u5DF2\u66F4\u65B0\u4EFB\u52A1\u300C${task.title}\u300D` };
    }
    case "complete_task": {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1");
      const { db: nextDb, task, nextOccurrence } = completeTaskInDb(db, target.id);
      return {
        nextDb,
        resultText: `\u5DF2\u5B8C\u6210\u300C${task.title}\u300D${nextOccurrence ? "\uFF0C\u5E76\u5DF2\u751F\u6210\u4E0B\u4E00\u5468\u671F\u4EFB\u52A1" : ""}`
      };
    }
    case "reopen_task": {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1");
      const { db: nextDb, task } = updateTaskInDb(db, target.id, { status: "notStarted" });
      return { nextDb, resultText: `\u5DF2\u91CD\u65B0\u5F00\u542F\u300C${task.title}\u300D` };
    }
    case "delete_task": {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1");
      const { db: deletedDb, deleted } = deleteTaskInDb(db, target.id);
      const nextDb = ctx.reconcileTrashAndAttachments(prevDb, deletedDb);
      return { nextDb, resultText: `\u5DF2\u5C06\u300C${deleted.title}\u300D\u79FB\u5165\u56DE\u6536\u7AD9` };
    }
    case "permanently_delete_task": {
      const trash = Array.isArray(db.trash) ? db.trash : [];
      const target = trash.find(
        (t) => typeof params.taskId === "string" && t.id === params.taskId || typeof params.taskTitle === "string" && t.title.toLowerCase().includes(params.taskTitle.toLowerCase())
      );
      if (!target) throw new Error("\u56DE\u6536\u7AD9\u4E2D\u672A\u627E\u5230\u8BE5\u4EFB\u52A1");
      const nextDb = ctx.reconcileTrashAndAttachments(prevDb, {
        ...db,
        trash: trash.filter((t) => t.id !== target.id)
      });
      return { nextDb, resultText: `\u5DF2\u5F7B\u5E95\u5220\u9664\u300C${target.title}\u300D\u53CA\u672C\u5730\u9644\u4EF6` };
    }
    case "restore_task": {
      const trash = Array.isArray(db.trash) ? db.trash : [];
      const target = trash.find(
        (t) => typeof params.taskId === "string" && t.id === params.taskId || typeof params.taskTitle === "string" && t.title.toLowerCase().includes(params.taskTitle.toLowerCase())
      );
      if (!target) throw new Error("\u56DE\u6536\u7AD9\u4E2D\u672A\u627E\u5230\u8BE5\u4EFB\u52A1");
      const { deletedAt: _d, originalListName: _o, ...restored } = target;
      const listExists = db.lists.some((l) => l.id === restored.listId);
      const defaultList = db.lists.find((l) => l.isDefault) || db.lists[0];
      const nextDb = ctx.reconcileTrashAndAttachments(prevDb, {
        ...db,
        tasks: [{ ...restored, listId: listExists ? restored.listId : defaultList.id }, ...db.tasks],
        trash: trash.filter((t) => t.id !== target.id)
      });
      return { nextDb, resultText: `\u5DF2\u4ECE\u56DE\u6536\u7AD9\u8FD8\u539F\u300C${target.title}\u300D` };
    }
    case "empty_trash": {
      const count = (db.trash || []).length;
      const nextDb = ctx.reconcileTrashAndAttachments(prevDb, {
        ...db,
        trash: []
      });
      return { nextDb, resultText: `\u5DF2\u6E05\u7A7A\u56DE\u6536\u7AD9\uFF08\u5171 ${count} \u9879\u4EFB\u52A1\u53CA\u5BF9\u5E94\u9644\u4EF6\uFF09` };
    }
    case "add_step": {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1");
      const rawSteps = Array.isArray(params.steps) ? params.steps.map(String) : [String(params.title || params.displayName || "")];
      const cleanSteps = rawSteps.map((s) => s.trim()).filter(Boolean);
      if (cleanSteps.length === 0) throw new Error("\u6B65\u9AA4\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const added = cleanSteps.map((displayName) => ({
        id: uid("step"),
        displayName,
        isChecked: false,
        createdDateTime: nowIso
      }));
      const nextDb = {
        ...db,
        tasks: db.tasks.map(
          (t) => t.id === target.id ? { ...t, checklistItems: [...t.checklistItems, ...added] } : t
        )
      };
      return {
        nextDb,
        resultText: `\u5DF2\u4E3A\u300C${target.title}\u300D\u6DFB\u52A0 ${added.length} \u4E2A\u6B65\u9AA4`
      };
    }
    case "toggle_step": {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1");
      const step = target.checklistItems.find(
        (s) => typeof params.stepId === "string" && s.id === params.stepId || typeof params.stepTitle === "string" && s.displayName.toLowerCase().includes(params.stepTitle.toLowerCase())
      );
      if (!step) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u6B65\u9AA4");
      const nextChecked = typeof params.isChecked === "boolean" ? params.isChecked : !step.isChecked;
      const nextDb = {
        ...db,
        tasks: db.tasks.map(
          (t) => t.id === target.id ? {
            ...t,
            checklistItems: t.checklistItems.map(
              (s) => s.id === step.id ? { ...s, isChecked: nextChecked } : s
            )
          } : t
        )
      };
      return {
        nextDb,
        resultText: `\u5DF2\u5C06\u6B65\u9AA4\u300C${step.displayName}\u300D\u8BBE\u4E3A${nextChecked ? "\u5DF2\u5B8C\u6210" : "\u672A\u5B8C\u6210"}`
      };
    }
    case "delete_step": {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1");
      const step = target.checklistItems.find(
        (s) => typeof params.stepId === "string" && s.id === params.stepId || typeof params.stepTitle === "string" && s.displayName.toLowerCase().includes(params.stepTitle.toLowerCase())
      );
      if (!step) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u6B65\u9AA4");
      const nextDb = {
        ...db,
        tasks: db.tasks.map(
          (t) => t.id === target.id ? { ...t, checklistItems: t.checklistItems.filter((s) => s.id !== step.id) } : t
        )
      };
      return { nextDb, resultText: `\u5DF2\u5220\u9664\u6B65\u9AA4\u300C${step.displayName}\u300D` };
    }
    case "create_list": {
      const displayName = String(params.displayName || params.name || "").trim();
      const { db: nextDb, list } = createListInDb(db, {
        displayName,
        emoji: typeof params.emoji === "string" ? params.emoji : void 0,
        themeId: typeof params.themeId === "string" ? params.themeId : void 0
      });
      return { nextDb, resultText: `\u5DF2\u521B\u5EFA\u6E05\u5355\u300C${list.displayName}\u300D` };
    }
    case "delete_list": {
      const targetList = db.lists.find(
        (l) => l.id === params.listId || typeof params.listName === "string" && l.displayName.toLowerCase() === params.listName.toLowerCase()
      );
      if (!targetList) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u6E05\u5355");
      if (targetList.isDefault) throw new Error("\u9ED8\u8BA4\u300C\u4EFB\u52A1\u300D\u6E05\u5355\u4E0D\u53EF\u5220\u9664");
      const removedAttachments = db.tasks.filter((t) => t.listId === targetList.id).flatMap((t) => t.attachments || []);
      const nextDb = {
        ...db,
        lists: db.lists.filter((l) => l.id !== targetList.id),
        tasks: db.tasks.filter((t) => t.listId !== targetList.id)
      };
      const reconciled = ctx.reconcileTrashAndAttachments(prevDb, nextDb);
      if (removedAttachments.length > 0) {
        ctx.deleteAttachmentsFromDisk(removedAttachments);
      }
      return { nextDb: reconciled, resultText: `\u5DF2\u5220\u9664\u6E05\u5355\u300C${targetList.displayName}\u300D` };
    }
    case "move_task": {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error("\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1");
      const destList = resolveList(
        db,
        typeof params.listId === "string" ? params.listId : String(params.listName || "")
      );
      const { db: nextDb } = updateTaskInDb(db, target.id, { listId: destList.id });
      return { nextDb, resultText: `\u5DF2\u5C06\u300C${target.title}\u300D\u79FB\u52A8\u5230\u300C${destList.displayName}\u300D` };
    }
    case "batch_update_tasks": {
      const ids = Array.isArray(params.taskIds) ? params.taskIds.map(String) : [];
      const patch = params.patch && typeof params.patch === "object" ? params.patch : params;
      let curDb = db;
      let count = 0;
      for (const id of ids) {
        if (!curDb.tasks.some((t) => t.id === id)) continue;
        const { db: uDb } = updateTaskInDb(curDb, id, {
          dueDate: patch.dueDate,
          myDay: typeof patch.myDay === "boolean" ? patch.myDay : void 0,
          important: typeof patch.important === "boolean" ? patch.important : void 0,
          importance: patch.importance,
          listId: typeof patch.listId === "string" ? patch.listId : void 0,
          listName: typeof patch.listName === "string" ? patch.listName : void 0,
          status: patch.status === "completed" || patch.status === "notStarted" ? patch.status : void 0
        });
        curDb = uDb;
        count += 1;
      }
      if (count === 0) throw new Error("\u6CA1\u6709\u5339\u914D\u7684\u53EF\u66F4\u65B0\u4EFB\u52A1");
      return { nextDb: curDb, resultText: `\u5DF2\u6279\u91CF\u66F4\u65B0 ${count} \u9879\u4EFB\u52A1` };
    }
    case "batch_delete_tasks": {
      const ids = Array.isArray(params.taskIds) ? params.taskIds.map(String) : [];
      let curDb = db;
      let count = 0;
      for (const id of ids) {
        if (!curDb.tasks.some((t) => t.id === id)) continue;
        const { db: delDb } = deleteTaskInDb(curDb, id);
        curDb = delDb;
        count += 1;
      }
      if (count === 0) throw new Error("\u6CA1\u6709\u5339\u914D\u7684\u53EF\u5220\u9664\u4EFB\u52A1");
      const reconciled = ctx.reconcileTrashAndAttachments(prevDb, curDb);
      return { nextDb: reconciled, resultText: `\u5DF2\u5C06 ${count} \u9879\u4EFB\u52A1\u79FB\u5165\u56DE\u6536\u7AD9` };
    }
    default:
      throw new Error(`\u4E0D\u652F\u6301\u7684\u64CD\u4F5C\u7C7B\u578B: ${type}`);
  }
}
function cloneAttachmentsForTask(attachments) {
  return attachments.map((att) => ({
    ...att,
    id: uid("att")
  }));
}
function processProposedActions(ctx, rawActions, confirmMode, defaultTaskAttachments) {
  let currentDb = ctx.readCurrentDb();
  let didMutateDb = false;
  const output = [];
  for (const item of rawActions) {
    if (!item || typeof item.type !== "string") continue;
    const rawParams = item.params && typeof item.params === "object" ? item.params : {};
    const params = item.type === "create_task" && defaultTaskAttachments && defaultTaskAttachments.length > 0 && !Array.isArray(rawParams.attachments) ? { ...rawParams, attachments: cloneAttachmentsForTask(defaultTaskAttachments) } : rawParams;
    const highRisk = isActionHighRisk({ type: item.type, params });
    const summary = buildActionSummary(currentDb, item.type, params);
    const shouldConfirm = confirmMode === "always" || confirmMode === "high-risk" && highRisk;
    if (shouldConfirm) {
      output.push({
        id: uid("act"),
        type: item.type,
        summary,
        highRisk,
        params,
        status: "pending"
      });
      continue;
    }
    try {
      const { nextDb, resultText } = applySingleActionToDb(ctx, currentDb, item.type, params);
      currentDb = nextDb;
      didMutateDb = true;
      output.push({
        id: uid("act"),
        type: item.type,
        summary,
        highRisk,
        params,
        status: "executed",
        resultText
      });
    } catch (err) {
      output.push({
        id: uid("act"),
        type: item.type,
        summary,
        highRisk,
        params,
        status: "failed",
        resultText: err.message
      });
    }
  }
  if (didMutateDb) {
    ctx.persistAndBroadcast(currentDb);
  }
  return { actions: output, didMutateDb };
}
async function buildTodoContextSnapshot(ctx, db, focusedTaskId, includeAttachmentText = true) {
  const summary = getSummary(db);
  const today = getTodayStr();
  const listMap = new Map(db.lists.map((l) => [l.id, l.displayName]));
  const orderedTasks = [
    ...db.tasks.filter((t) => t.status !== "completed"),
    ...db.tasks.filter((t) => t.status === "completed")
  ];
  const compactTasks = orderedTasks.slice(0, 80).map((t) => ({
    id: t.id,
    list: listMap.get(t.listId) || "\u4EFB\u52A1",
    title: t.title,
    status: t.status,
    important: t.importance === "high",
    myDay: t.myDayDate === today,
    dueDate: t.dueDate,
    reminderDateTime: t.reminderDateTime,
    categories: t.categories,
    steps: t.checklistItems.map((s) => ({
      id: s.id,
      title: s.displayName,
      done: s.isChecked
    })),
    attachments: (t.attachments || []).map((a) => ({ id: a.id, name: a.name })),
    bodyPreview: t.body ? t.body.slice(0, 220) : ""
  }));
  let focusedSection = "";
  if (focusedTaskId) {
    const focused = db.tasks.find((t) => t.id === focusedTaskId);
    if (focused) {
      let attachmentTexts = [];
      if (includeAttachmentText && focused.attachments?.length) {
        for (const att of focused.attachments.slice(0, 3)) {
          const text = await readTaskAttachmentText(ctx, att);
          attachmentTexts.push({ name: att.name, content: text.slice(0, 4e3) });
        }
      }
      focusedSection = `
\u3010\u5F53\u524D\u7528\u6237\u6B63\u5728\u67E5\u770B\u7684\u7126\u70B9\u4EFB\u52A1\u8BE6\u60C5\u3011
${JSON.stringify(
        {
          id: focused.id,
          list: listMap.get(focused.listId) || "\u4EFB\u52A1",
          title: focused.title,
          status: focused.status,
          importance: focused.importance,
          myDayDate: focused.myDayDate,
          dueDate: focused.dueDate,
          reminderDateTime: focused.reminderDateTime,
          recurrence: focused.recurrence,
          categories: focused.categories,
          body: focused.body,
          checklistItems: focused.checklistItems,
          attachments: focused.attachments.map((a) => ({ id: a.id, name: a.name, size: a.size })),
          attachmentContents: attachmentTexts
        },
        null,
        2
      )}`;
    }
  }
  const trashPreview = (db.trash || []).slice(0, 15).map((t) => ({
    id: t.id,
    title: t.title,
    deletedAt: t.deletedAt,
    originalListName: t.originalListName
  }));
  return [
    `\u5F53\u524D\u65E5\u671F\uFF1A${today}\uFF08\u670D\u52A1\u5668\u65F6\u95F4\uFF1A${(/* @__PURE__ */ new Date()).toLocaleString("zh-CN")}\uFF09`,
    `\u7EDF\u8BA1\u6982\u89C8\uFF1A${JSON.stringify(summary.counts)}`,
    `\u6E05\u5355\u5217\u8868\uFF1A${JSON.stringify(summary.lists)}`,
    `\u6D3B\u8DC3\u4EFB\u52A1\u5217\u8868\uFF08\u5171 ${db.tasks.length} \u6761\uFF0C\u5C55\u793A\u524D ${compactTasks.length} \u6761\uFF09\uFF1A
${JSON.stringify(compactTasks)}`,
    trashPreview.length > 0 ? `\u56DE\u6536\u7AD9\u6458\u8981\uFF08\u5171 ${(db.trash || []).length} \u6761\uFF09\uFF1A
${JSON.stringify(trashPreview)}` : "\u56DE\u6536\u7AD9\u5F53\u524D\u4E3A\u7A7A\u3002",
    focusedSection
  ].filter(Boolean).join("\n\n");
}
var OPENAI_TOOLS = [
  {
    type: "function",
    function: {
      name: "summarize_overview",
      description: "\u83B7\u53D6\u4ECA\u65E5\u7EDF\u8BA1\u6982\u89C8\uFF08\u603B\u6570\u3001\u6211\u7684\u4E00\u5929\u3001\u91CD\u8981\u3001\u5DF2\u903E\u671F\u3001\u4ECA\u65E5\u5230\u671F\u53CA\u6E05\u5355\u6570\u91CF\uFF09",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "query_tasks",
      description: "\u6309\u6761\u4EF6\u67E5\u8BE2\u672C\u5730\u5F85\u529E\u4EFB\u52A1\u5217\u8868",
      parameters: {
        type: "object",
        properties: {
          listName: { type: "string", description: "\u6E05\u5355\u540D\u79F0\u6216ID" },
          status: { type: "string", enum: ["notStarted", "completed", "all"] },
          myDay: { type: "boolean" },
          overdue: { type: "boolean" },
          dueDate: { type: "string", description: "YYYY-MM-DD / today / tomorrow" },
          q: { type: "string", description: "\u641C\u7D22\u5173\u952E\u8BCD" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_task_detail",
      description: "\u8BFB\u53D6\u5355\u6761\u4EFB\u52A1\u7684\u5B8C\u6574\u5907\u6CE8\u3001\u6B65\u9AA4\u4E0E\u9644\u4EF6\u5217\u8868",
      parameters: {
        type: "object",
        properties: {
          taskId: { type: "string" },
          taskTitle: { type: "string" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "read_attachment_content",
      description: "\u8BFB\u53D6\u6307\u5B9A\u4EFB\u52A1\u7684\u67D0\u4E2A\u672C\u5730\u9644\u4EF6\u7684\u6587\u672C\u5185\u5BB9\uFF08\u652F\u6301 txt/md/json/csv/docx/pdf \u7B49\uFF09",
      parameters: {
        type: "object",
        properties: {
          taskId: { type: "string" },
          taskTitle: { type: "string" },
          attachmentName: { type: "string", description: "\u9644\u4EF6\u6587\u4EF6\u540D\uFF08\u53EF\u6A21\u7CCA\u5339\u914D\uFF09" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "create_task",
      description: "\u521B\u5EFA\u65B0\u5F85\u529E\u4EFB\u52A1\uFF0C\u53EF\u540C\u65F6\u8BBE\u7F6E\u6E05\u5355\u3001\u622A\u6B62\u65E5\u671F\u3001\u6211\u7684\u4E00\u5929\u3001\u91CD\u8981\u6027\u3001\u5907\u6CE8\u548C\u5B50\u6B65\u9AA4",
      parameters: {
        type: "object",
        required: ["title"],
        properties: {
          title: { type: "string" },
          listName: { type: "string" },
          dueDate: { type: "string", description: "today / tomorrow / YYYY-MM-DD" },
          myDay: { type: "boolean" },
          important: { type: "boolean" },
          reminderDateTime: { type: "string", description: "YYYY-MM-DDTHH:mm" },
          body: { type: "string" },
          steps: { type: "array", items: { type: "string" } }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "update_task",
      description: "\u66F4\u65B0\u4EFB\u52A1\u6807\u9898\u3001\u622A\u6B62\u65E5\u671F\u3001\u6211\u7684\u4E00\u5929\u3001\u91CD\u8981\u7A0B\u5EA6\u3001\u63D0\u9192\u3001\u5907\u6CE8\u6216\u6240\u5C5E\u6E05\u5355",
      parameters: {
        type: "object",
        properties: {
          taskId: { type: "string" },
          taskTitle: { type: "string" },
          title: { type: "string" },
          listName: { type: "string" },
          dueDate: { type: "string", nullable: true },
          myDay: { type: "boolean" },
          important: { type: "boolean" },
          reminderDateTime: { type: "string", nullable: true },
          body: { type: "string" },
          appendBody: { type: "string" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "complete_task",
      description: "\u5C06\u6307\u5B9A\u4EFB\u52A1\u6807\u8BB0\u4E3A\u5DF2\u5B8C\u6210",
      parameters: {
        type: "object",
        properties: { taskId: { type: "string" }, taskTitle: { type: "string" } }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "add_step",
      description: "\u4E3A\u6307\u5B9A\u4EFB\u52A1\u6DFB\u52A0\u4E00\u4E2A\u6216\u591A\u4E2A\u5B50\u6B65\u9AA4",
      parameters: {
        type: "object",
        required: ["steps"],
        properties: {
          taskId: { type: "string" },
          taskTitle: { type: "string" },
          steps: { type: "array", items: { type: "string" } }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "toggle_step",
      description: "\u5207\u6362\u4EFB\u52A1\u4E2D\u67D0\u4E2A\u5B50\u6B65\u9AA4\u7684\u5B8C\u6210\u72B6\u6001",
      parameters: {
        type: "object",
        properties: {
          taskId: { type: "string" },
          taskTitle: { type: "string" },
          stepId: { type: "string" },
          stepTitle: { type: "string" },
          isChecked: { type: "boolean" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "create_list",
      description: "\u65B0\u5EFA\u4E00\u4E2A\u81EA\u5B9A\u4E49\u6E05\u5355",
      parameters: {
        type: "object",
        required: ["displayName"],
        properties: {
          displayName: { type: "string" },
          emoji: { type: "string" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "move_task",
      description: "\u79FB\u52A8\u4EFB\u52A1\u5230\u53E6\u4E00\u4E2A\u6E05\u5355",
      parameters: {
        type: "object",
        required: ["listName"],
        properties: {
          taskId: { type: "string" },
          taskTitle: { type: "string" },
          listName: { type: "string" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "restore_task",
      description: "\u4ECE\u56DE\u6536\u7AD9\u8FD8\u539F\u5DF2\u5220\u9664\u7684\u4EFB\u52A1",
      parameters: {
        type: "object",
        properties: { taskId: { type: "string" }, taskTitle: { type: "string" } }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "delete_task",
      description: "\u5220\u9664\u4EFB\u52A1\uFF08\u9AD8\u5371\u64CD\u4F5C\uFF0C\u4F1A\u5148\u8BF7\u7528\u6237\u5728\u786E\u8BA4\u5361\u7247\u4E2D\u786E\u8BA4\uFF09",
      parameters: {
        type: "object",
        properties: { taskId: { type: "string" }, taskTitle: { type: "string" } }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "batch_update_tasks",
      description: "\u6279\u91CF\u4FEE\u6539\u591A\u4E2A\u4EFB\u52A1\u7684\u622A\u6B62\u65E5\u671F\u3001\u6211\u7684\u4E00\u5929\u6216\u6E05\u5355\uFF08\u4FEE\u6539>=2\u6761\u65F6\u9AD8\u5371\uFF0C\u9700\u7528\u6237\u786E\u8BA4\uFF09",
      parameters: {
        type: "object",
        required: ["taskIds", "patch"],
        properties: {
          taskIds: { type: "array", items: { type: "string" } },
          patch: {
            type: "object",
            properties: {
              dueDate: { type: "string", nullable: true },
              myDay: { type: "boolean" },
              important: { type: "boolean" },
              listName: { type: "string" }
            }
          }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "empty_trash",
      description: "\u5F7B\u5E95\u6E05\u7A7A\u56DE\u6536\u7AD9\u53CA\u5176\u4E2D\u9644\u4EF6\uFF08\u9AD8\u5371\u64CD\u4F5C\uFF0C\u9700\u7528\u6237\u786E\u8BA4\uFF09",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "delete_list",
      description: "\u5220\u9664\u6307\u5B9A\u6E05\u5355\u53CA\u5176\u4E2D\u7684\u5168\u90E8\u4EFB\u52A1\uFF08\u9AD8\u5371\u64CD\u4F5C\uFF0C\u9700\u7528\u6237\u786E\u8BA4\uFF09",
      parameters: {
        type: "object",
        properties: { listId: { type: "string" }, listName: { type: "string" } }
      }
    }
  }
];
async function runToolCallLoop(ctx, mode, settings, historyMessages, userText, focusedTaskId, includeAttachments, onProgress, attachmentsCtx, defaultTaskAttachments) {
  const db = ctx.readCurrentDb();
  const snapshot = await buildTodoContextSnapshot(ctx, db, focusedTaskId, includeAttachments);
  const confirmMode = settings.agentConfirmMode || "high-risk";
  const modelName = settings.agentModel?.trim() || (mode === "ollama" ? "qwen3.6:27b" : "gpt-4o-mini");
  const baseUrl = settings.agentApiBaseUrl?.trim() || (mode === "ollama" ? "http://127.0.0.1:11434" : "https://api.openai.com/v1");
  const systemPrompt = [
    "\u4F60\u662F\u5185\u7F6E\u5728\u300CMicrosoft To Do \u672C\u5730\u7248\u300D\u4E2D\u7684\u667A\u80FD\u4EFB\u52A1\u52A9\u624B\u3002\u8BF7\u59CB\u7EC8\u7528\u6E05\u6670\u7B80\u6D01\u7684\u4E2D\u6587\u7EAF\u6587\u672C\u56DE\u7B54\u7528\u6237\uFF0C\u7981\u6B62\u4F7F\u7528 Markdown \u8BED\u6CD5\uFF08\u4E0D\u8981\u8F93\u51FA **\u52A0\u7C97**\u3001### \u6807\u9898\u3001\u53CD\u5F15\u53F7 `\u3001\u4EE3\u7801\u5757 ``` \u7B49\u683C\u5F0F\u7B26\uFF0C\u53EF\u76F4\u63A5\u7528\u666E\u901A\u6362\u884C\u548C\u201C1. / \u2022 \u201D\u5206\u6761\uFF09\u3002",
    "\u4F60\u53EF\u4EE5\u8C03\u7528\u5DE5\u5177\u67E5\u8BE2\u4EFB\u52A1\u3001\u8BFB\u53D6\u9644\u4EF6\u5185\u5BB9\u3001\u521B\u5EFA/\u66F4\u65B0/\u5B8C\u6210/\u62C6\u89E3\u6B65\u9AA4/\u79FB\u52A8\u4EFB\u52A1\uFF0C\u4EE5\u53CA\u63D0\u51FA\u5220\u9664/\u6E05\u7A7A/\u6279\u91CF\u6539\u671F\u8BF7\u6C42\u3002",
    "\u89C4\u5219\uFF1A",
    "1. \u521B\u5EFA\u6216\u4FEE\u6539\u540E\uFF0C\u7B80\u660E\u603B\u7ED3\u5DF2\u5B8C\u6210\u7684\u64CD\u4F5C\u7ED3\u679C\u3002",
    "2. \u6D89\u53CA\u5220\u9664\u4EFB\u52A1\u3001\u6E05\u7A7A\u56DE\u6536\u7AD9\u3001\u5220\u9664\u6E05\u5355\u6216\u6279\u91CF\u6539\u671F\u591A\u4E2A\u4EFB\u52A1\u65F6\uFF0C\u76F4\u63A5\u8C03\u7528\u5BF9\u5E94\u5DE5\u5177\u5373\u53EF\uFF0C\u7CFB\u7EDF\u4F1A\u81EA\u52A8\u5728\u804A\u5929\u533A\u5C55\u793A\u786E\u8BA4\u5361\u7247\u4F9B\u7528\u6237\u786E\u8BA4\u3002",
    "3. \u5F53\u7528\u6237\u8981\u6C42\u300C\u62C6\u89E3\u6B65\u9AA4\u300D\u300C\u6574\u7406\u9644\u4EF6\u300D\u300C\u603B\u7ED3\u6211\u7684\u4E00\u5929\u300D\u65F6\uFF0C\u4F18\u5148\u7ED3\u5408\u771F\u5B9E\u4EFB\u52A1\u6570\u636E\u4E0E\u9644\u4EF6\u6587\u672C\u7ED9\u51FA\u5177\u4F53\u53EF\u6267\u884C\u65B9\u6848\u3002",
    "4. \u5982\u679C\u7528\u6237\u672C\u6B21\u6216\u4E0A\u4E00\u6761\u6D88\u606F\u4E0A\u4F20\u4E86\u9644\u4EF6\u5E76\u8981\u6C42\u636E\u6B64\u521B\u5EFA\u4EFB\u52A1\uFF0C\u76F4\u63A5\u8C03\u7528 create_task \u5373\u53EF\uFF0C\u7CFB\u7EDF\u4F1A\u81EA\u52A8\u5C06\u4E0A\u4F20\u9644\u4EF6\u6DFB\u52A0\u5230\u65B0\u5EFA\u4EFB\u52A1\u7684\u9644\u4EF6\u5217\u8868\u4E2D\u3002",
    settings.agentSystemPrompt?.trim() ? `
\u7528\u6237\u81EA\u5B9A\u4E49\u9644\u52A0\u6307\u4EE4\uFF1A
${settings.agentSystemPrompt.trim()}` : "",
    `
\u5F53\u524D\u6570\u636E\u5E93\u5B9E\u65F6\u4E0A\u4E0B\u6587\uFF1A
${snapshot}`
  ].filter(Boolean).join("\n");
  const combinedUserText = attachmentsCtx?.textSection ? `${userText}

${attachmentsCtx.textSection}` : userText;
  const userMessageEntry = mode === "ollama" ? {
    role: "user",
    content: combinedUserText,
    ...attachmentsCtx && attachmentsCtx.imageBase64s.length > 0 ? { images: attachmentsCtx.imageBase64s } : {}
  } : attachmentsCtx && attachmentsCtx.imageDataUrls.length > 0 ? {
    role: "user",
    content: [
      { type: "text", text: combinedUserText },
      ...attachmentsCtx.imageDataUrls.map((url) => ({
        type: "image_url",
        image_url: { url }
      }))
    ]
  } : { role: "user", content: combinedUserText };
  const messages = [
    { role: "system", content: systemPrompt },
    ...historyMessages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content
    })),
    userMessageEntry
  ];
  const collectedActions = [];
  for (let round = 0; round < 6; round++) {
    onProgress(
      round === 0 ? `\u6B63\u5728\u8FDE\u63A5 ${mode === "ollama" ? `Ollama (${modelName})` : modelName}\u2026` : `\u6B63\u5728\u7EFC\u5408\u5DE5\u5177\u7ED3\u679C\u751F\u6210\u56DE\u590D\uFF08\u7B2C ${round + 1} \u8F6E\uFF09\u2026`
    );
    let assistantContent = "";
    let toolCalls = [];
    if (mode === "ollama") {
      const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: modelName,
          messages,
          tools: OPENAI_TOOLS,
          stream: false,
          think: false,
          options: { temperature: 0.2 }
        })
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Ollama \u8C03\u7528\u5931\u8D25 (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = await res.json();
      assistantContent = data.message?.content || "";
      toolCalls = (data.message?.tool_calls || []).map((tc) => ({
        id: tc.id || uid("call"),
        function: {
          name: tc.function.name,
          arguments: typeof tc.function.arguments === "string" ? JSON.parse(tc.function.arguments || "{}") : tc.function.arguments || {}
        }
      }));
    } else {
      const headers = { "Content-Type": "application/json" };
      if (settings.agentApiKey?.trim()) {
        headers.Authorization = `Bearer ${settings.agentApiKey.trim()}`;
      }
      const url = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: modelName,
          messages,
          tools: OPENAI_TOOLS,
          temperature: 0.2
        })
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`API \u8C03\u7528\u5931\u8D25 (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = await res.json();
      const msg = data.choices?.[0]?.message;
      assistantContent = msg?.content || "";
      toolCalls = (msg?.tool_calls || []).map((tc) => ({
        id: tc.id || uid("call"),
        function: {
          name: tc.function.name,
          arguments: JSON.parse(tc.function.arguments || "{}")
        }
      }));
    }
    if (toolCalls.length === 0) {
      return {
        reply: assistantContent.trim() || "\u5DF2\u5B8C\u6210\u5904\u7406\u3002",
        actions: collectedActions,
        engineLabel: mode === "ollama" ? `Ollama \xB7 ${modelName}` : `API \xB7 ${modelName}`
      };
    }
    messages.push({
      role: "assistant",
      content: assistantContent,
      tool_calls: toolCalls.map((tc) => ({
        id: tc.id,
        type: "function",
        function: {
          name: tc.function.name,
          arguments: mode === "ollama" ? tc.function.arguments : JSON.stringify(tc.function.arguments)
        }
      }))
    });
    for (const tc of toolCalls) {
      const fnName = tc.function.name;
      const args = tc.function.arguments || {};
      onProgress(`\u6B63\u5728\u6267\u884C\uFF1A${fnName}\u2026`);
      let toolResultStr = "";
      const liveDb = ctx.readCurrentDb();
      if (fnName === "summarize_overview") {
        toolResultStr = JSON.stringify(getSummary(liveDb));
      } else if (fnName === "query_tasks") {
        const listMatches = queryTasks(liveDb, {
          listName: typeof args.listName === "string" ? args.listName : void 0,
          status: args.status || void 0,
          myDay: typeof args.myDay === "boolean" ? args.myDay : void 0,
          overdue: typeof args.overdue === "boolean" ? args.overdue : void 0,
          dueDate: typeof args.dueDate === "string" ? normalizeDateInput(args.dueDate) || void 0 : void 0,
          q: typeof args.q === "string" ? args.q : void 0
        });
        toolResultStr = JSON.stringify(
          listMatches.slice(0, 30).map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            dueDate: t.dueDate,
            important: t.importance === "high",
            myDay: t.myDayDate === getTodayStr(),
            stepsCount: t.checklistItems.length,
            attachments: (t.attachments || []).map((a) => a.name)
          }))
        );
      } else if (fnName === "get_task_detail") {
        const found = resolveTaskFromDb(liveDb, args.taskId, args.taskTitle);
        toolResultStr = found ? JSON.stringify(found) : JSON.stringify({ error: "\u672A\u627E\u5230\u8BE5\u4EFB\u52A1" });
      } else if (fnName === "read_attachment_content") {
        const found = resolveTaskFromDb(liveDb, args.taskId, args.taskTitle);
        if (!found) {
          toolResultStr = JSON.stringify({ error: "\u672A\u627E\u5230\u76EE\u6807\u4EFB\u52A1" });
        } else {
          const attName = String(args.attachmentName || "").toLowerCase();
          const att = found.attachments.find((a) => a.name.toLowerCase().includes(attName)) || found.attachments[0];
          if (!att) {
            toolResultStr = JSON.stringify({ error: "\u8BE5\u4EFB\u52A1\u6CA1\u6709\u9644\u4EF6" });
          } else {
            const content = await readTaskAttachmentText(ctx, att);
            toolResultStr = JSON.stringify({ attachmentName: att.name, content });
          }
        }
      } else {
        const { actions } = processProposedActions(
          ctx,
          [{ type: fnName, params: args }],
          confirmMode,
          defaultTaskAttachments
        );
        collectedActions.push(...actions);
        const act = actions[0];
        if (act?.status === "pending") {
          toolResultStr = JSON.stringify({
            status: "pending_confirmation",
            message: `\u5DF2\u751F\u6210\u9AD8\u5371/\u654F\u611F\u64CD\u4F5C\u786E\u8BA4\u5361\u7247\uFF08${act.summary}\uFF09\uFF0C\u7B49\u5F85\u7528\u6237\u5728\u804A\u5929\u6846\u4E2D\u70B9\u51FB\u786E\u8BA4\u540E\u518D\u6267\u884C\u3002`
          });
        } else {
          toolResultStr = JSON.stringify(act || { ok: true });
        }
      }
      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        name: fnName,
        content: toolResultStr
      });
    }
  }
  return {
    reply: "\u5DF2\u5B8C\u6210\u76F8\u5173\u5DE5\u5177\u8C03\u7528\uFF0C\u8BF7\u67E5\u770B\u4E0A\u65B9\u64CD\u4F5C\u8BB0\u5F55\u3002",
    actions: collectedActions,
    engineLabel: mode === "ollama" ? `Ollama \xB7 ${modelName}` : `API \xB7 ${modelName}`
  };
}
function parseCliJsonOutput(rawText) {
  const trimmed = rawText.trim();
  const candidates = [];
  const fenced = trimmed.match(/```json\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) candidates.push(trimmed);
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }
  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      if (typeof parsed.reply === "string" || Array.isArray(parsed.actions)) {
        const actions = Array.isArray(parsed.actions) ? parsed.actions.filter((a) => a && typeof a.type === "string").map((a) => ({
          type: String(a.type),
          params: a.params && typeof a.params === "object" ? a.params : {}
        })) : [];
        return {
          reply: (parsed.reply || trimmed).trim(),
          actions
        };
      }
    } catch {
    }
  }
  return { reply: trimmed || "CLI \u6267\u884C\u5B8C\u6210\uFF0C\u4F46\u672A\u8FD4\u56DE\u6587\u672C\u7ED3\u679C\u3002", actions: [] };
}
function buildCliPrompt(snapshot, historyMessages, userText, customSystemPrompt, attachedTextSection) {
  const historyBlock = historyMessages.slice(-6).map((m) => `${m.role === "user" ? "\u7528\u6237" : "\u52A9\u624B"}: ${m.content}`).join("\n");
  return [
    "\u4F60\u662F\u300CMicrosoft To Do \u672C\u5730\u7248\u300D\u5185\u7F6E\u7684\u667A\u80FD\u4EFB\u52A1 Agent\u3002",
    "\u8BF7\u6839\u636E\u5F53\u524D\u4EFB\u52A1\u6570\u636E\u5E93\u4E0A\u4E0B\u6587\u548C\u7528\u6237\u6D88\u606F\uFF0C\u7ED9\u51FA\u7B80\u6D01\u6E05\u6670\u7684\u4E2D\u6587\u7EAF\u6587\u672C\u56DE\u590D\uFF0C\u5E76\u5728\u9700\u8981\u53D8\u66F4\u4EFB\u52A1/\u6E05\u5355/\u6B65\u9AA4\u65F6\u8FD4\u56DE\u7ED3\u6784\u5316 actions\u3002",
    "\u91CD\u8981\u683C\u5F0F\u8981\u6C42\uFF1Areply \u5B57\u6BB5\u5FC5\u987B\u4E3A\u7EAF\u51C0\u7EAF\u6587\u672C\uFF0C\u4E25\u7981\u5305\u542B\u4EFB\u4F55 Markdown \u7B26\u53F7\uFF08\u5982 **\u3001###\u3001```\u3001`\u3001---\u3001[\u94FE\u63A5](url) \u7B49\uFF09\uFF0C\u53EF\u7528\u5E38\u89C4\u6362\u884C\u3001\u6570\u5B57\u5E8F\u53F7\uFF081. 2.\uFF09\u6216\u9879\u76EE\u5706\u70B9\uFF08\u2022 \uFF09\u6392\u7248\u3002",
    "\u6CE8\u610F\uFF1A\u8BF7\u4E25\u683C\u8F93\u51FA\u4E00\u4E2A\u5408\u6CD5 JSON \u5BF9\u8C61\uFF08\u4E0D\u8981\u8F93\u51FA\u65E0\u5173\u524D\u540E\u7F00\uFF09\uFF0C\u683C\u5F0F\u5982\u4E0B\uFF1A",
    "{",
    '  "reply": "\u7ED9\u7528\u6237\u7684\u4E2D\u6587\u7EAF\u6587\u672C\u56DE\u590D\u8BF4\u660E\uFF08\u4E0D\u8981\u4EFB\u4F55 Markdown \u8BED\u6CD5\u7B26\u53F7\uFF09",',
    '  "actions": [',
    '    { "type": "create_task", "params": { "title": "...", "dueDate": "today", "important": true, "myDay": true, "steps": ["\u6B65\u9AA41"] } }',
    "  ]",
    "}",
    "",
    "\u53EF\u7528 action type \u4E0E\u5E38\u7528 params\uFF1A",
    '- create_task: { title, listName?, dueDate?("today"|"tomorrow"|"YYYY-MM-DD"), myDay?, important?, reminderDateTime?, body?, steps?: string[] }',
    "- update_task: { taskId? or taskTitle, title?, listName?, dueDate?, myDay?, important?, reminderDateTime?, body?, appendBody? }",
    "- complete_task: { taskId? or taskTitle }",
    "- reopen_task: { taskId? or taskTitle }",
    "- add_step: { taskId? or taskTitle, steps: string[] }",
    "- toggle_step: { taskId? or taskTitle, stepId? or stepTitle, isChecked? }",
    "- create_list: { displayName, emoji? }",
    "- move_task: { taskId? or taskTitle, listName }",
    "- restore_task: { taskId? or taskTitle }",
    "- delete_task: { taskId? or taskTitle }  \uFF08\u9AD8\u5371\uFF0C\u7CFB\u7EDF\u4F1A\u81EA\u52A8\u5F39\u7A97/\u5361\u7247\u786E\u8BA4\uFF09",
    "- batch_update_tasks: { taskIds: string[], patch: { dueDate?, myDay?, important?, listName? } } \uFF08\u4FEE\u6539>=2\u6761\u9AD8\u5371\uFF0C\u9700\u786E\u8BA4\uFF09",
    "- empty_trash: {} \uFF08\u9AD8\u5371\uFF0C\u9700\u786E\u8BA4\uFF09",
    "- delete_list: { listName or listId } \uFF08\u9AD8\u5371\uFF0C\u9700\u786E\u8BA4\uFF09",
    "\u5982\u679C\u7528\u6237\u672C\u6B21\u6216\u6700\u8FD1\u4E0A\u4F20\u4E86\u9644\u4EF6\u5E76\u8981\u6C42\u636E\u6B64\u521B\u5EFA\u4EFB\u52A1\uFF0C\u76F4\u63A5\u8FD4\u56DE create_task \u5373\u53EF\uFF0C\u7CFB\u7EDF\u4F1A\u81EA\u52A8\u628A\u4E0A\u4F20\u7684\u9644\u4EF6\u6DFB\u52A0\u5230\u8BE5\u65B0\u5EFA\u4EFB\u52A1\u4E2D\u3002",
    "\u5982\u679C\u53EA\u9700\u8981\u56DE\u7B54\u95EE\u9898\u3001\u603B\u7ED3\u4EFB\u52A1\u6216\u89E3\u8BFB\u9644\u4EF6\u5185\u5BB9\uFF08\u65E0\u9700\u4FEE\u6539\u6570\u636E\uFF09\uFF0Cactions \u8BBE\u4E3A [] \u5373\u53EF\u3002",
    customSystemPrompt?.trim() ? `
\u7528\u6237\u81EA\u5B9A\u4E49\u63D0\u793A\u8BCD\uFF1A
${customSystemPrompt.trim()}` : "",
    `
\u3010\u5B9E\u65F6\u6570\u636E\u5E93\u4E0E\u7126\u70B9\u4EFB\u52A1\u4E0A\u4E0B\u6587\u3011
${snapshot}`,
    historyBlock ? `
\u3010\u6700\u8FD1\u5BF9\u8BDD\u5386\u53F2\u3011
${historyBlock}` : "",
    attachedTextSection ? `
${attachedTextSection}` : "",
    `
\u3010\u7528\u6237\u5F53\u524D\u6307\u4EE4\u3011
${userText}`
  ].filter(Boolean).join("\n");
}
function runCodexCli(codexExe, prompt, model, cwd, onProgress, imagePaths) {
  return new Promise((resolve, reject) => {
    const outFile = import_node_path4.default.join(
      import_node_os3.default.tmpdir(),
      `todo-codex-last-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.txt`
    );
    const args = [
      "exec",
      "--json",
      "--skip-git-repo-check",
      "--ephemeral",
      "-s",
      "read-only",
      "-C",
      cwd,
      "-o",
      outFile
    ];
    if (model?.trim()) {
      args.push("-m", model.trim());
    }
    if (imagePaths && imagePaths.length > 0) {
      for (const imgPath of imagePaths) {
        args.push("-i", imgPath);
      }
    }
    args.push("-");
    const startedAt = Date.now();
    logAgent("info", "Codex CLI start", {
      exe: codexExe,
      args,
      cwd,
      model: model || "",
      promptChars: prompt.length,
      promptHead: prompt.slice(0, 400)
    });
    const child = (0, import_node_child_process.spawn)(codexExe, args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });
    let stdoutBuf = "";
    let stderrBuf = "";
    let lastAgentMsg = "";
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
      }
      logAgent("error", "Codex CLI timeout", { exe: codexExe, elapsedMs: Date.now() - startedAt });
      reject(new Error("Codex CLI \u54CD\u5E94\u8D85\u65F6\uFF0890\u79D2\uFF09"));
    }, 9e4);
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      stdoutBuf += text;
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const ev = JSON.parse(line);
          if (ev.type === "turn.started") {
            onProgress("Codex CLI \u6B63\u5728\u63A8\u7406\u4E0E\u5206\u6790\u4EFB\u52A1\u2026");
          } else if (ev.type === "item.completed" && ev.item?.type === "agent_message" && ev.item.text) {
            lastAgentMsg = ev.item.text;
          }
        } catch {
        }
      }
    });
    child.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      logAgent("error", "Codex CLI spawn error", { exe: codexExe, message: err.message });
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      let fileMsg = "";
      try {
        if (import_node_fs4.default.existsSync(outFile)) {
          fileMsg = import_node_fs4.default.readFileSync(outFile, "utf8").trim();
          import_node_fs4.default.unlinkSync(outFile);
        }
      } catch {
      }
      const finalMsg = fileMsg || lastAgentMsg;
      logAgent(finalMsg ? "info" : "warn", "Codex CLI close", {
        exe: codexExe,
        code,
        elapsedMs: Date.now() - startedAt,
        replyChars: finalMsg.length,
        stderrHead: stderrBuf.slice(0, 800),
        stdoutHead: finalMsg ? "" : stdoutBuf.slice(0, 400)
      });
      if (finalMsg) {
        resolve(finalMsg);
        return;
      }
      if (code !== 0) {
        reject(new Error(`Codex CLI \u9000\u51FA\u7801 ${code}: ${(stderrBuf || stdoutBuf).slice(0, 300)}`));
        return;
      }
      resolve(stdoutBuf.trim());
    });
    child.stdin.write(prompt, "utf8");
    child.stdin.end();
  });
}
function runGenericCli(executable, args, prompt, cwd, timeoutMs = 9e4) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const inv = resolveWindowsSafeInvocation(executable, args);
    logAgent("info", "CLI start", {
      executable,
      bin: inv.bin,
      args: inv.args,
      cwd,
      timeoutMs,
      promptChars: prompt.length,
      promptHead: prompt.slice(0, 400)
    });
    const child = (0, import_node_child_process.spawn)(inv.bin, inv.args, {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      windowsVerbatimArguments: inv.verbatim,
      env: buildCliEnv(executable)
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
      }
      logAgent("error", "CLI timeout", {
        executable,
        timeoutMs,
        elapsedMs: Date.now() - startedAt,
        stdoutChars: stdout.length,
        stderrHead: stderr.slice(0, 800)
      });
      reject(new Error(`\u5916\u90E8 CLI \u8C03\u7528\u8D85\u65F6\uFF08${Math.round(timeoutMs / 1e3)}\u79D2\uFF09`));
    }, timeoutMs);
    child.stdout.on("data", (c) => {
      stdout += c.toString("utf8");
    });
    child.stderr.on("data", (c) => {
      stderr += c.toString("utf8");
    });
    child.stdin.on("error", (err) => {
      logAgent("warn", "CLI stdin error", { executable, message: err.message });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      logAgent("error", "CLI spawn error", {
        executable,
        bin: inv.bin,
        args: inv.args,
        message: err.message
      });
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const elapsedMs = Date.now() - startedAt;
      if (stdout.trim()) {
        logAgent("info", "CLI done", {
          executable,
          code,
          elapsedMs,
          stdoutChars: stdout.length,
          stderrHead: stderr.slice(0, 600)
        });
        resolve(stdout.trim());
        return;
      }
      logAgent("error", "CLI failed (empty stdout)", {
        executable,
        code,
        elapsedMs,
        stdoutHead: stdout.slice(0, 400),
        stderrHead: stderr.slice(0, 1500),
        hint: cliFailureHint(stderr) || void 0
      });
      reject(
        new Error(`CLI \u9000\u51FA\u7801 ${code}: ${stderr.slice(0, 300)}${cliFailureHint(stderr)}`)
      );
    });
    child.stdin.write(prompt, "utf8");
    child.stdin.end();
  });
}
var TAG_SUGGEST_TIMEOUT_MS = 26e3;
var tagSuggestCliCache = null;
var TAG_SUGGEST_CACHE_TTL = 7 * 24 * 60 * 60 * 1e3;
var tagSuggestionCache = /* @__PURE__ */ new Map();
function tagSuggestionKey(title, body) {
  return `${(title || "").trim()}|${(body || "").trim().slice(0, 200)}`;
}
function collectTagNames(tasks) {
  const re = /(#[\w\u4e00-\u9fa5_-]+)/g;
  const seen = /* @__PURE__ */ new Map();
  for (const task of tasks) {
    for (const match of task.title.matchAll(re)) {
      const tag = match[1];
      if (tag && tag.length > 1 && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    }
  }
  return Array.from(seen.values());
}
var tagPrefetchStarted = false;
var tagPrefetchLastDay = "";
var tagPrefetchAfterOpenScheduled = false;
var TAG_PREFETCH_BUDGET_MS = 30 * 60 * 1e3;
function startTagSuggestionPrefetcher(ctx) {
  if (tagPrefetchStarted) return;
  tagPrefetchStarted = true;
  const runSweep = async () => {
    const db = ctx.readCurrentDb();
    const tagNames = collectTagNames(db.tasks);
    if (tagNames.length === 0) return;
    const startedAt = Date.now();
    const pending = db.tasks.filter((t) => t.status !== "completed").sort((a, b) => (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31"));
    for (const task of pending) {
      if (Date.now() - startedAt > TAG_PREFETCH_BUDGET_MS) break;
      const key = tagSuggestionKey(task.title, task.body);
      if (tagSuggestionCache.has(key)) continue;
      try {
        await suggestTagsWithAi(ctx, {
          title: task.title,
          body: task.body,
          listName: db.lists.find((l) => l.id === task.listId)?.displayName || "",
          existingTags: tagNames,
          limit: 5
        });
      } catch {
      }
    }
  };
  const tick = async () => {
    try {
      const db = ctx.readCurrentDb();
      if (db.settings.aiEnabled === false) return;
      const mode = db.settings.tagPrefetchMode === "afterOpen" ? "afterOpen" : "daily";
      if (mode === "afterOpen") {
        if (tagPrefetchAfterOpenScheduled) return;
        tagPrefetchAfterOpenScheduled = true;
        const minutes = Math.max(0, Math.min(1440, Number(db.settings.tagPrefetchAfterOpenMinutes ?? 5)));
        setTimeout(() => {
          void runSweep();
        }, minutes * 60 * 1e3).unref?.();
        return;
      }
      const target = (db.settings.tagPrefetchTime || "08:00").trim();
      if (!/^\d{1,2}:\d{2}$/.test(target)) return;
      const [th, tm] = target.split(":").map((n) => Number(n));
      const now = /* @__PURE__ */ new Date();
      const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const targetMinutes = th * 60 + tm;
      if (nowMinutes < targetMinutes) return;
      if (tagPrefetchLastDay === day) return;
      tagPrefetchLastDay = day;
      await runSweep();
    } catch {
    }
  };
  void tick();
  const interval = setInterval(() => {
    void tick();
  }, 30 * 1e3);
  interval.unref?.();
}
function normalizeTagKey(value) {
  return value.trim().replace(/^[-*•\d.、\s]+/, "").replace(/^#+/, "").trim().toLowerCase();
}
function parseSuggestedTags(text, existing, limit) {
  const known = new Map(existing.map((tag) => [normalizeTagKey(tag), tag]));
  const found = [];
  const pieces = text.split(/[\n\r,，、;；]+/);
  for (const piece of pieces) {
    const key = normalizeTagKey(piece);
    if (!key) continue;
    const hit = known.get(key);
    if (hit && !found.includes(hit)) found.push(hit);
    if (found.length >= limit) break;
  }
  return found;
}
async function suggestTagsWithAi(ctx, payload) {
  try {
    const paths = ctx.getStoragePaths();
    const db = ctx.readCurrentDb();
    const settings = db.settings;
    if (settings.aiEnabled === false) return { available: false, tags: [] };
    const existing = Array.from(
      new Set((payload.existingTags || []).map((t) => t.trim()).filter((t) => t.replace(/^#+/, "").length >= 1))
    );
    if (existing.length === 0) return { available: false, tags: [] };
    const title = (payload.title || "").trim();
    const body = (payload.body || "").trim();
    if (!title && !body) return { available: false, tags: [] };
    const cacheKey = tagSuggestionKey(title, body);
    const exclude = Array.isArray(payload.exclude) ? payload.exclude.filter((t) => typeof t === "string" && t.trim()) : [];
    if (exclude.length === 0) {
      const cached = tagSuggestionCache.get(cacheKey);
      if (cached && Date.now() - cached.at < TAG_SUGGEST_CACHE_TTL) {
        return { available: cached.tags.length > 0, tags: cached.tags };
      }
    }
    const limit = Math.min(Math.max(payload.limit ?? 5, 1), 8);
    const prompt = [
      "\u4F60\u662F\u4EFB\u52A1\u6807\u7B7E\u52A9\u624B\u3002\u8BF7\u4ECE\u300C\u5DF2\u6709\u6807\u7B7E\u300D\u4E2D\u6311\u9009\u4E0E\u4EFB\u52A1\u6700\u76F8\u5173\u7684\u6807\u7B7E\u3002",
      `\u5DF2\u6709\u6807\u7B7E\uFF1A${existing.join("\u3001")}`,
      `\u4EFB\u52A1\u6807\u9898\uFF1A${title}`,
      body ? `\u4EFB\u52A1\u5907\u6CE8\uFF1A${body.slice(0, 800)}` : "",
      payload.listName ? `\u6240\u5C5E\u5217\u8868\uFF1A${payload.listName}` : "",
      exclude.length > 0 ? `\u4E0D\u8981\u9009\u62E9\u8FD9\u4E9B\u5DF2\u7ECF\u7ED9\u8FC7\u7684\u6807\u7B7E\uFF1A${exclude.join("\u3001")}` : "",
      `\u8981\u6C42\uFF1A\u53EA\u4ECE\u300C\u5DF2\u6709\u6807\u7B7E\u300D\u4E2D\u9009\u62E9\u6700\u591A ${limit} \u4E2A\uFF0C\u6BCF\u884C\u8F93\u51FA\u4E00\u4E2A\u6807\u7B7E\uFF08\u4FDD\u6301\u539F\u6837\uFF0C\u5E26 #\uFF09\uFF0C\u4E0D\u8981\u8F93\u51FA\u89E3\u91CA\u3001\u7F16\u53F7\u6216\u5176\u4ED6\u4EFB\u4F55\u5185\u5BB9\u3002`
    ].filter(Boolean).join("\n");
    const result = await runOneShotPrompt(ctx, prompt, settings, TAG_SUGGEST_TIMEOUT_MS);
    if (!result.available) return { available: false, tags: [] };
    const tags = parseSuggestedTags(result.text, existing, limit).filter(
      (tag) => !exclude.some((x) => x.toLowerCase() === tag.toLowerCase())
    );
    if (tags.length > 0) {
      tagSuggestionCache.set(cacheKey, { at: Date.now(), tags });
    }
    return { available: tags.length > 0, engine: result.engine, tags };
  } catch {
    return { available: false, tags: [] };
  }
}
async function runOneShotPrompt(ctx, prompt, settings, timeoutMs) {
  try {
    const paths = ctx.getStoragePaths();
    const order = normalizeCliOrder(settings.agentCliOrder);
    let clis;
    if (tagSuggestCliCache && Date.now() - tagSuggestCliCache.at < 5 * 60 * 1e3) {
      clis = tagSuggestCliCache.clis;
    } else {
      clis = await scanLocalAgentClis(order);
      tagSuggestCliCache = { at: Date.now(), clis };
    }
    let engine = settings.agentEngine || "auto";
    if (engine === "auto") {
      if (settings.agentApiBaseUrl?.trim()) engine = "openai-api";
      else {
        const ready = order.map((eng) => clis.find((c) => c.engineType === eng && c.available)).find(Boolean);
        if (ready) engine = ready.engineType;
        else return { available: false, text: "" };
      }
    }
    let raw = "";
    if (engine === "openai-api" || engine === "ollama") {
      const baseUrl = (settings.agentApiBaseUrl?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
      const model = settings.agentModel?.trim() || (engine === "ollama" ? "qwen2.5" : "gpt-4o-mini");
      const headers = { "Content-Type": "application/json" };
      if (settings.agentApiKey?.trim()) headers.Authorization = `Bearer ${settings.agentApiKey.trim()}`;
      const url = engine === "ollama" ? `${baseUrl.replace(/\/v1$/, "")}/api/chat` : `${baseUrl}/chat/completions`;
      const res = await fetch(url, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify(
          engine === "ollama" ? { model, messages: [{ role: "user", content: prompt }], stream: false, options: { temperature: 0.2 } } : { model, messages: [{ role: "user", content: prompt }], temperature: 0.2 }
        )
      });
      if (!res.ok) return { available: false, text: "" };
      const data = await res.json();
      raw = (engine === "ollama" ? data?.message?.content : data?.choices?.[0]?.message?.content) || "";
    } else {
      const cliEntry = clis.find((c) => c.engineType === engine);
      const exe = settings.agentCliPath?.trim() || cliEntry?.executable;
      if (!exe) return { available: false, text: "" };
      const call = (async () => {
        if (engine === "codex") return runCodexCli(exe, prompt, settings.agentModel, paths.todoDir, () => {
        });
        if (engine === "codebuddy") {
          const args = ["-p", "--output-format", "text", "--tools", "", "--no-session-persistence"];
          if (settings.agentModel?.trim()) args.push("--model", settings.agentModel.trim());
          return runGenericCli(exe, args, prompt, paths.todoDir, timeoutMs);
        }
        if (engine === "claude") {
          const args = ["-p", "--output-format", "text"];
          if (settings.agentModel?.trim()) args.push("--model", settings.agentModel.trim());
          return runGenericCli(exe, args, prompt, paths.todoDir, timeoutMs);
        }
        if (engine === "dsh") return runGenericCli(exe, ["--profile", "headless", "-"], prompt, paths.todoDir, timeoutMs);
        return runGenericCli(exe, [], prompt, paths.todoDir, timeoutMs);
      })();
      const timeout = new Promise(
        (resolve) => setTimeout(() => resolve(""), timeoutMs + 2e3)
      );
      raw = await Promise.race([call, timeout]);
    }
    return { available: Boolean(raw.trim()), engine, text: raw };
  } catch {
    return { available: false, text: "" };
  }
}
var POLISH_TIMEOUT_MS = 4e4;
async function polishTextWithAi(ctx, payload) {
  try {
    const db = ctx.readCurrentDb();
    const settings = db.settings;
    if (settings.aiEnabled === false) return { available: false, text: "" };
    const text = (payload.text || "").trim();
    if (!text) return { available: false, text: "" };
    const kind = payload.kind === "note" ? "note" : "title";
    const prompt = [
      "\u4F60\u662F\u4E2D\u6587\u4EFB\u52A1\u6587\u6848\u6DA6\u8272\u52A9\u624B\u3002",
      kind === "title" ? "\u8BF7\u6DA6\u8272\u4E0B\u9762\u8FD9\u6761\u4EFB\u52A1\u6807\u9898\uFF1A\u66F4\u51C6\u786E\u3001\u7B80\u6D01\u3001\u53EF\u6267\u884C\uFF1B\u4FDD\u7559\u539F\u6709\u7684 #\u6807\u7B7E \u539F\u6837\uFF0C\u4E0D\u8981\u589E\u5220\u6807\u7B7E\uFF1B\u53EA\u8F93\u51FA\u6DA6\u8272\u540E\u7684\u6807\u9898\u672C\u8EAB\uFF0C\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981\u5F15\u53F7\u3001\u4E0D\u8981 Markdown\u3002" : "\u8BF7\u6DA6\u8272\u4E0B\u9762\u8FD9\u6BB5\u4EFB\u52A1\u5907\u6CE8\uFF1A\u66F4\u6E05\u6670\u3001\u901A\u987A\u3001\u6709\u6761\u7406\uFF1B\u4FDD\u7559\u6240\u6709\u6570\u5B57\u3001\u65E5\u671F\u3001\u4EBA\u540D\u3001\u94FE\u63A5\u548C #\u6807\u7B7E\uFF1B\u53EA\u8F93\u51FA\u6DA6\u8272\u540E\u7684\u6B63\u6587\uFF0C\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981 Markdown \u4EE3\u7801\u5757\u3002",
      "----",
      text.slice(0, 2e3)
    ].join("\n");
    const result = await runOneShotPrompt(ctx, prompt, settings, POLISH_TIMEOUT_MS);
    if (!result.available) return { available: false, text: "" };
    const cleaned = result.text.trim().replace(/^```[a-zA-Z]*\s*/i, "").replace(/```$/g, "").trim();
    return { available: Boolean(cleaned), text: cleaned };
  } catch {
    return { available: false, text: "" };
  }
}
async function decomposeTasksWithAi(ctx, payload) {
  try {
    const db = ctx.readCurrentDb();
    const settings = db.settings;
    if (settings.aiEnabled === false) return { available: false, tasks: [] };
    const text = (payload.text || "").trim();
    if (!text) return { available: false, tasks: [] };
    const prompt = [
      "\u4F60\u662F\u4EFB\u52A1\u62C6\u89E3\u52A9\u624B\u3002\u628A\u7528\u6237\u7684\u4E00\u6BB5\u76EE\u6807\u62C6\u6210 3~8 \u4E2A\u53EF\u6267\u884C\u7684\u5F85\u529E\u4E8B\u9879\uFF0C\u5E76\u7ED9\u51FA\u5148\u540E\u4F9D\u8D56\u3002",
      "\u53EA\u8F93\u51FA JSON\uFF0C\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981 Markdown \u4EE3\u7801\u5757\u3002\u683C\u5F0F\uFF1A",
      '{"tasks":[{"title":"\u77ED\u6807\u9898\uFF0C<=40\u5B57","note":"\u53EF\u9009\u5907\u6CE8","deps":[0]}]}',
      'deps \u8868\u793A"\u672C\u4EFB\u52A1\u8981\u7B49\u54EA\u4E9B\u4EFB\u52A1\u5B8C\u6210"\uFF0C\u6570\u7EC4\u5143\u7D20\u662F\u5176\u5B83\u4EFB\u52A1\u5728\u672C\u6570\u7EC4\u4E2D\u7684\u4E0B\u6807\uFF1B\u6CA1\u6709\u4F9D\u8D56\u5C31\u7528 []\u3002',
      "\u4E0D\u8981\u51FA\u73B0\u5FAA\u73AF\u4F9D\u8D56\u3002\u4EFB\u52A1\u4E4B\u95F4\u5C3D\u91CF\u5F62\u6210\u6E05\u6670\u7684\u5148\u540E\u987A\u5E8F\u3002",
      "----",
      text.slice(0, 2e3)
    ].join("\n");
    const result = await runOneShotPrompt(ctx, prompt, settings, POLISH_TIMEOUT_MS);
    if (!result.available) return { available: false, tasks: [], error: "AI \u4E0D\u53EF\u7528" };
    const cleaned = result.text.trim().replace(/^```[a-zA-Z]*\s*/i, "").replace(/```$/g, "").trim();
    const jsonStart = cleaned.indexOf("{");
    const jsonEnd = cleaned.lastIndexOf("}");
    if (jsonStart < 0 || jsonEnd <= jsonStart) return { available: false, tasks: [], error: "AI \u8F93\u51FA\u65E0\u6CD5\u89E3\u6790" };
    const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
    const tasks = (parsed.tasks || []).filter((t) => typeof t?.title === "string" && t.title.trim()).slice(0, 12).map((t) => ({
      title: String(t.title).trim().slice(0, 120),
      note: typeof t.note === "string" ? t.note : "",
      deps: Array.isArray(t.deps) ? t.deps.filter((d) => Number.isInteger(d) && d >= 0) : []
    }));
    return { available: tasks.length > 0, tasks };
  } catch (err) {
    return { available: false, tasks: [], error: err.message };
  }
}
async function handleAgentChatTurn(ctx, payload, onProgress) {
  const userAttachments = Array.isArray(payload.attachments) ? payload.attachments.filter((a) => a && a.name && a.storedName) : [];
  const rawUserText = (payload.message || "").trim();
  const userText = rawUserText || (userAttachments.length > 0 ? "\u8BF7\u9605\u8BFB\u5E76\u5206\u6790\u6211\u4E0A\u4F20\u7684\u9644\u4EF6\u5185\u5BB9\uFF0C\u603B\u7ED3\u91CD\u70B9\u5E76\u5728\u9700\u8981\u65F6\u7ED9\u51FA\u5F85\u529E\u5EFA\u8BAE\u3002" : "");
  if (!userText) {
    throw new Error("\u6D88\u606F\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A");
  }
  const paths = ctx.getStoragePaths();
  const db = ctx.readCurrentDb();
  const settings = db.settings;
  if (settings.aiEnabled === false) {
    throw new Error("AI \u52A9\u624B\u529F\u80FD\u5DF2\u5173\u95ED\uFF0C\u8BF7\u5728\u300C\u8BBE\u7F6E -> AI \u52A9\u624B\u300D\u4E2D\u5F00\u542F\u540E\u518D\u4F7F\u7528\u3002");
  }
  const confirmMode = settings.agentConfirmMode || "high-risk";
  const includeAttachments = payload.includeAttachments !== false;
  const history = loadAgentHistory(paths.todoDir);
  let conv = payload.conversationId ? history.find((c) => c.id === payload.conversationId) : void 0;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const focusedTask = payload.focusedTaskId ? db.tasks.find((t) => t.id === payload.focusedTaskId) : void 0;
  if (!conv) {
    conv = {
      id: uid("conv"),
      // Task-linked conversations are named after the task; others use the first message.
      title: (focusedTask?.title || rawUserText || userAttachments[0]?.name || "\u9644\u4EF6\u5206\u6790").slice(0, 40),
      taskId: payload.focusedTaskId || null,
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: []
    };
  }
  const userMsg = {
    id: uid("msg"),
    role: "user",
    content: userText,
    createdAt: nowIso,
    taskIdContext: focusedTask?.id || null,
    taskTitleContext: focusedTask?.title || null,
    attachments: userAttachments.length > 0 ? userAttachments : void 0
  };
  const attachmentsCtx = await buildChatAttachmentsContext(ctx, userAttachments);
  const resolveTurnTaskAttachments = () => {
    if (userAttachments.length > 0) return userAttachments;
    const prevUserMessages = conv.messages.filter((m) => m.role === "user");
    const lastUser = prevUserMessages[prevUserMessages.length - 1];
    if (lastUser?.attachments && lastUser.attachments.length > 0) {
      return lastUser.attachments;
    }
    if (/(附件|文件|文档|截图|图片|表格|pdf|word|excel|这份|刚才|上面)/i.test(userText)) {
      for (let i = prevUserMessages.length - 1; i >= 0; i -= 1) {
        const atts = prevUserMessages[i].attachments;
        if (atts && atts.length > 0) return atts;
      }
    }
    return [];
  };
  const turnTaskAttachments = resolveTurnTaskAttachments();
  onProgress("\u6B63\u5728\u68C0\u6D4B\u672C\u673A\u53EF\u7528 Agent \u5F15\u64CE\u2026");
  const order = normalizeCliOrder(settings.agentCliOrder);
  const clis = await scanLocalAgentClis(order);
  let chosenEngine = settings.agentEngine || "auto";
  if (chosenEngine === "auto") {
    const firstReady = order.map((eng) => clis.find((c) => c.engineType === eng && c.available)).find(Boolean);
    if (firstReady) {
      chosenEngine = firstReady.engineType;
    } else if (settings.agentApiBaseUrl?.trim() && settings.agentApiKey?.trim()) {
      chosenEngine = "openai-api";
    } else {
      throw new Error("\u672A\u68C0\u6D4B\u5230\u53EF\u7528\u672C\u5730 CLI\uFF08Codex / Claude Code / Antigravity / CodeBuddy / DeepSeek Harness\uFF09\uFF0C\u4E14\u672A\u914D\u7F6E API Key\uFF0C\u8BF7\u5728\u300C\u8BBE\u7F6E -> AI \u52A9\u624B\u300D\u4E2D\u68C0\u67E5\u914D\u7F6E\u3002");
    }
  }
  let replyText = "";
  let actions = [];
  let engineLabel = "";
  if (chosenEngine === "ollama" || chosenEngine === "openai-api") {
    const resolvedSettings = {
      ...settings,
      agentModel: settings.agentModel?.trim() || "gpt-4o-mini"
    };
    const res = await runToolCallLoop(
      ctx,
      chosenEngine,
      resolvedSettings,
      conv.messages,
      userText,
      payload.focusedTaskId,
      includeAttachments,
      onProgress,
      attachmentsCtx,
      turnTaskAttachments
    );
    replyText = res.reply;
    actions = res.actions;
    engineLabel = res.engineLabel;
  } else {
    const cliEntry = clis.find((c) => c.engineType === chosenEngine);
    const exe = settings.agentCliPath?.trim() || cliEntry?.executable;
    if (!exe) {
      throw new Error(`\u672A\u627E\u5230 ${chosenEngine} \u53EF\u6267\u884C\u6587\u4EF6\uFF0C\u8BF7\u5728\u300C\u8BBE\u7F6E -> AI \u52A9\u624B\u300D\u4E2D\u91CD\u65B0\u626B\u63CF\u6216\u6307\u5B9A\u8DEF\u5F84\u3002`);
    }
    const snapshot = await buildTodoContextSnapshot(
      ctx,
      db,
      payload.focusedTaskId,
      includeAttachments
    );
    const prompt = buildCliPrompt(
      snapshot,
      conv.messages,
      userText,
      settings.agentSystemPrompt,
      attachmentsCtx.textSection
    );
    let rawOut = "";
    if (chosenEngine === "codex") {
      onProgress("\u6B63\u5728\u8C03\u7528\u672C\u673A Codex CLI\u2026");
      rawOut = await runCodexCli(
        exe,
        prompt,
        settings.agentModel,
        paths.todoDir,
        onProgress,
        attachmentsCtx.imagePaths
      );
      engineLabel = `Codex CLI${settings.agentModel ? ` \xB7 ${settings.agentModel}` : ""}`;
    } else if (chosenEngine === "codebuddy") {
      onProgress("\u6B63\u5728\u8C03\u7528\u672C\u673A CodeBuddy CLI\u2026");
      const cbArgs = ["-p", "--output-format", "text", "--tools", "", "--no-session-persistence"];
      if (settings.agentModel?.trim()) {
        cbArgs.push("--model", settings.agentModel.trim());
      }
      rawOut = await runGenericCli(exe, cbArgs, prompt, paths.todoDir);
      engineLabel = `CodeBuddy CLI${settings.agentModel ? ` \xB7 ${settings.agentModel}` : ""}`;
    } else if (chosenEngine === "claude") {
      onProgress("\u6B63\u5728\u8C03\u7528\u672C\u673A Claude Code CLI\u2026");
      const claudeArgs = ["-p", "--output-format", "text"];
      if (settings.agentModel?.trim()) {
        claudeArgs.push("--model", settings.agentModel.trim());
      }
      rawOut = await runGenericCli(exe, claudeArgs, prompt, paths.todoDir);
      engineLabel = `Claude Code CLI${settings.agentModel ? ` \xB7 ${settings.agentModel}` : ""}`;
    } else if (chosenEngine === "dsh") {
      onProgress("\u6B63\u5728\u8C03\u7528\u672C\u673A DeepSeek Harness CLI\u2026");
      rawOut = await runGenericCli(exe, ["--profile", "headless", "-"], prompt, paths.todoDir);
      engineLabel = "DeepSeek Harness CLI";
    } else if (chosenEngine === "antigravity") {
      if (/(?:Antigravity\.exe|agentapi\.bat)$/i.test(exe)) {
        throw new Error(
          "\u5F53\u524D\u68C0\u6D4B\u5230\u7684 Antigravity \u4E3A\u684C\u9762\u7AEF\u5165\u53E3\uFF0C\u5C1A\u672A\u914D\u7F6E\u652F\u6301\u547D\u4EE4\u884C\u5BF9\u8BDD\u7684 agy CLI\uFF1B\u8BF7\u5148\u5B89\u88C5 Antigravity CLI (agy)\uFF0C\u6216\u5207\u6362\u4E3A Codex / CodeBuddy / Claude Code / API Key \u6A21\u5F0F\u3002"
        );
      }
      onProgress("\u6B63\u5728\u8C03\u7528\u672C\u673A Antigravity CLI\u2026");
      rawOut = await runGenericCli(exe, [], prompt, paths.todoDir);
      engineLabel = "Antigravity CLI";
    } else {
      onProgress(`\u6B63\u5728\u8C03\u7528\u672C\u673A CLI (${import_node_path4.default.basename(exe)})\u2026`);
      rawOut = await runGenericCli(exe, [], prompt, paths.todoDir);
      engineLabel = import_node_path4.default.basename(exe);
    }
    const parsed = parseCliJsonOutput(rawOut);
    replyText = parsed.reply;
    if (parsed.actions.length > 0) {
      onProgress(`\u6B63\u5728\u6267\u884C ${parsed.actions.length} \u9879\u4EFB\u52A1\u64CD\u4F5C\u2026`);
      const processed = processProposedActions(
        ctx,
        parsed.actions,
        confirmMode,
        turnTaskAttachments
      );
      actions = processed.actions;
    }
  }
  replyText = stripMarkdownToPlainText(replyText);
  const assistantMsg = {
    id: uid("msg"),
    role: "assistant",
    content: replyText,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    engineLabel,
    taskIdContext: focusedTask?.id || null,
    taskTitleContext: focusedTask?.title || null,
    actions: actions.length > 0 ? actions : void 0
  };
  const nextConv = {
    ...conv,
    taskId: payload.focusedTaskId || conv.taskId || null,
    updatedAt: assistantMsg.createdAt,
    messages: [...conv.messages, userMsg, assistantMsg]
  };
  const nextHistory = [nextConv, ...history.filter((c) => c.id !== nextConv.id)];
  saveAgentHistory(paths.todoDir, nextHistory);
  return { conversation: nextConv, assistantMessage: assistantMsg };
}
function confirmPendingAgentActions(ctx, payload) {
  const paths = ctx.getStoragePaths();
  const history = loadAgentHistory(paths.todoDir);
  const convIdx = history.findIndex((c) => c.id === payload.conversationId);
  if (convIdx === -1) {
    throw new Error("\u672A\u627E\u5230\u5BF9\u5E94\u7684\u5BF9\u8BDD\u8BB0\u5F55");
  }
  const conv = history[convIdx];
  const msgIdx = conv.messages.findIndex((m) => m.id === payload.messageId);
  if (msgIdx === -1) {
    throw new Error("\u672A\u627E\u5230\u5BF9\u5E94\u7684\u6D88\u606F\u8BB0\u5F55");
  }
  const msg = conv.messages[msgIdx];
  const currentActions = msg.actions || [];
  const targetIdSet = payload.actionIds?.length ? new Set(payload.actionIds) : null;
  let db = ctx.readCurrentDb();
  let didMutate = false;
  let executedCount = 0;
  const updatedActions = currentActions.map((act) => {
    if (act.status !== "pending") return act;
    if (targetIdSet && !targetIdSet.has(act.id)) return act;
    if (payload.decision === "cancel") {
      return { ...act, status: "rejected", resultText: "\u7528\u6237\u5DF2\u53D6\u6D88\u64CD\u4F5C" };
    }
    try {
      const { nextDb, resultText } = applySingleActionToDb(ctx, db, act.type, act.params);
      db = nextDb;
      didMutate = true;
      executedCount += 1;
      return { ...act, status: "executed", resultText };
    } catch (err) {
      return { ...act, status: "failed", resultText: err.message };
    }
  });
  if (didMutate) {
    ctx.persistAndBroadcast(db);
  }
  const nextConv = {
    ...conv,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    messages: conv.messages.map((m, i) => i === msgIdx ? { ...m, actions: updatedActions } : m)
  };
  const nextHistory = history.map((c, i) => i === convIdx ? nextConv : c);
  saveAgentHistory(paths.todoDir, nextHistory);
  return { conversation: nextConv, executedCount };
}

// server/index.ts
var import_meta = {};
var currentDir = typeof __dirname !== "undefined" ? __dirname : import_node_path5.default.dirname((0, import_node_url.fileURLToPath)(import_meta.url));
var ROOT_DIR = import_node_path5.default.resolve(currentDir, "..");
var DIST_DIR = process.env.TODO_DIST_DIR || import_node_path5.default.join(ROOT_DIR, "dist");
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
var lastSelfWriteAt = 0;
var dbWatchTarget = "";
var lastDbMtime = 0;
var lastDbSize = -1;
function primeDbWatcher() {
  dbWatchTarget = storagePaths.dbFile;
  try {
    const st = import_node_fs5.default.statSync(dbWatchTarget);
    lastDbMtime = st.mtimeMs;
    lastDbSize = st.size;
  } catch {
    lastDbMtime = 0;
    lastDbSize = -1;
  }
}
function startDbFileWatcher() {
  primeDbWatcher();
  const timer = setInterval(() => {
    try {
      if (!dbWatchTarget || !import_node_fs5.default.existsSync(dbWatchTarget)) return;
      const st = import_node_fs5.default.statSync(dbWatchTarget);
      if (st.mtimeMs === lastDbMtime && st.size === lastDbSize) return;
      lastDbMtime = st.mtimeMs;
      lastDbSize = st.size;
      if (Date.now() - lastSelfWriteAt < 1500) return;
      const db = loadDb(dbWatchTarget);
      broadcastDbUpdate(db);
    } catch {
    }
  }, 1e3);
  timer.unref?.();
}
function readCurrentDb() {
  return loadDb(storagePaths.dbFile);
}
function persistAndBroadcast(db, sourceClientId) {
  lastSelfWriteAt = Date.now();
  const saved = saveDbAtomic(storagePaths.dbFile, db);
  broadcastDbUpdate(saved, sourceClientId);
  return saved;
}
function getTrashAttachmentsDir() {
  return import_node_path5.default.join(storagePaths.todoDir, ".trash-attachments");
}
function sanitizeSegment(raw, fallback, maxLen = 60) {
  const cleaned = (raw || "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/\s+/g, " ").trim().replace(/[. ]+$/g, "");
  if (!cleaned || cleaned === "." || cleaned === "..") return fallback;
  return cleaned.slice(0, maxLen).replace(/[. ]+$/g, "") || fallback;
}
function toPosixRel(relPath) {
  return relPath.replace(/\\/g, "/").replace(/^\/+/, "");
}
function buildAttachmentUrl(relPath) {
  return `/api/attachments-file?path=${encodeURIComponent(toPosixRel(relPath))}`;
}
function resolveSafePathInDir(baseDir, relPath) {
  const cleaned = toPosixRel(relPath);
  if (!cleaned || import_node_path5.default.isAbsolute(cleaned)) return null;
  const segments = cleaned.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === "." || s === "..")) {
    return null;
  }
  const baseAbs = import_node_path5.default.resolve(baseDir);
  const targetAbs = import_node_path5.default.resolve(baseAbs, ...segments);
  if (!targetAbs.startsWith(baseAbs + import_node_path5.default.sep)) return null;
  return targetAbs;
}
function pruneEmptyParentSubdir(baseDir, targetFilePath) {
  const baseAbs = import_node_path5.default.resolve(baseDir);
  let dir = import_node_path5.default.dirname(import_node_path5.default.resolve(targetFilePath));
  while (dir.startsWith(baseAbs + import_node_path5.default.sep)) {
    try {
      const entries = import_node_fs5.default.readdirSync(dir);
      if (entries.length === 0) {
        import_node_fs5.default.rmdirSync(dir);
        dir = import_node_path5.default.dirname(dir);
      } else {
        break;
      }
    } catch {
      break;
    }
  }
}
function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
  }
}
function scheduleUnlinkRetry(filePath, delays = [500, 1500, 4e3]) {
  const [next, ...rest] = delays;
  if (next === void 0) return;
  setTimeout(() => {
    try {
      if (import_node_fs5.default.existsSync(filePath)) {
        import_node_fs5.default.unlinkSync(filePath);
      }
    } catch {
      scheduleUnlinkRetry(filePath, rest);
    }
  }, next);
}
function moveFileRobust(srcPath, destPath) {
  if (import_node_path5.default.resolve(srcPath).toLowerCase() === import_node_path5.default.resolve(destPath).toLowerCase()) {
    return;
  }
  import_node_fs5.default.mkdirSync(import_node_path5.default.dirname(destPath), { recursive: true });
  import_node_fs5.default.copyFileSync(srcPath, destPath);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      if (import_node_fs5.default.existsSync(srcPath)) import_node_fs5.default.unlinkSync(srcPath);
      return;
    } catch {
      if (attempt < 4) sleepSync(100);
    }
  }
  scheduleUnlinkRetry(srcPath);
}
function ensureUniqueFileName(dir, fileName) {
  if (!import_node_fs5.default.existsSync(import_node_path5.default.join(dir, fileName))) return fileName;
  const parsed = import_node_path5.default.parse(fileName);
  let i = 2;
  while (import_node_fs5.default.existsSync(import_node_path5.default.join(dir, `${parsed.name}_${i}${parsed.ext}`))) {
    i += 1;
  }
  return `${parsed.name}_${i}${parsed.ext}`;
}
function moveAttachmentsBetweenRoots(attachments, fromRoot, toRoot) {
  for (const att of attachments) {
    if (!att.storedName) continue;
    const src = resolveSafePathInDir(fromRoot, att.storedName);
    const dest = resolveSafePathInDir(toRoot, att.storedName);
    if (!src || !dest || !import_node_fs5.default.existsSync(src)) continue;
    try {
      moveFileRobust(src, dest);
      pruneEmptyParentSubdir(fromRoot, src);
    } catch {
    }
  }
}
function deleteAttachmentsFromDisk(attachments) {
  const roots = [storagePaths.attachmentsDir, getTrashAttachmentsDir()];
  for (const att of attachments) {
    if (!att.storedName) continue;
    for (const root of roots) {
      const target = resolveSafePathInDir(root, att.storedName);
      if (!target || !import_node_fs5.default.existsSync(target)) continue;
      try {
        import_node_fs5.default.unlinkSync(target);
        pruneEmptyParentSubdir(root, target);
      } catch {
      }
    }
  }
}
function countFilesRecursive(dir) {
  if (!import_node_fs5.default.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of import_node_fs5.default.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile()) total += 1;
    else if (entry.isDirectory()) total += countFilesRecursive(import_node_path5.default.join(dir, entry.name));
  }
  return total;
}
function reconcileTrashAndAttachments(prevDb, incoming) {
  const { db: purgedDb, purgedAttachments } = purgeExpiredTrashInDb(incoming);
  const activeNames = new Set(
    purgedDb.tasks.flatMap((t) => (t.attachments || []).map((a) => a.storedName).filter(Boolean))
  );
  const trashNames = new Set(
    (purgedDb.trash || []).flatMap((t) => (t.attachments || []).map((a) => a.storedName).filter(Boolean))
  );
  const stillReferenced = (storedName) => Boolean(storedName && (activeNames.has(storedName) || trashNames.has(storedName)));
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
var storage = import_multer.default.diskStorage({
  destination: (_req, _file, cb) => {
    const tmpDir = import_node_path5.default.join(import_node_os4.default.tmpdir(), "ms-todo-local-uploads");
    import_node_fs5.default.mkdirSync(tmpDir, { recursive: true });
    cb(null, tmpDir);
  },
  filename: (_req, file, cb) => {
    const original = Buffer.from(file.originalname, "latin1").toString("utf8");
    const safeBase = sanitizeSegment(original, "file");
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
app.post("/api/window/show", (_req, res) => {
  const showFn = globalThis.__TODO_SHOW_WINDOW__;
  if (typeof showFn === "function") {
    Promise.resolve(showFn()).then((shown) => res.json({ ok: true, hasElectronWindow: true, shown: Boolean(shown) })).catch((err) => res.status(500).json({ ok: false, error: err.message }));
    return;
  }
  res.json({ ok: true, hasElectronWindow: false, shown: false });
});
app.get("/api/storage", (_req, res) => {
  let attachmentCount = 0;
  try {
    attachmentCount = countFilesRecursive(storagePaths.attachmentsDir);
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
  (0, import_node_child_process2.execFile)(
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
    import_node_fs5.default.mkdirSync(storagePaths.todoDir, { recursive: true });
    (0, import_node_child_process2.spawn)("explorer.exe", [storagePaths.todoDir], {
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
    primeDbWatcher();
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
    if (import_node_fs5.default.existsSync(STORAGE_CONFIG_FILE)) {
      import_node_fs5.default.unlinkSync(STORAGE_CONFIG_FILE);
    }
    const nextPaths = getActiveStoragePaths(ROOT_DIR);
    if (import_node_path5.default.resolve(prev.todoDir).toLowerCase() !== import_node_path5.default.resolve(nextPaths.todoDir).toLowerCase() && import_node_fs5.default.existsSync(prev.dbFile)) {
      migrateOrSwitchStorageDir({
        rawPath: nextPaths.todoDir,
        currentPaths: prev,
        mode: "migrate",
        appRootHint: ROOT_DIR
      });
      if (import_node_fs5.default.existsSync(STORAGE_CONFIG_FILE)) {
        import_node_fs5.default.unlinkSync(STORAGE_CONFIG_FILE);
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
function ensureChecklistSubtasks(db) {
  if (!db || !Array.isArray(db.tasks)) return db;
  const tasks = db.tasks;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let order = Math.max(0, ...tasks.map((t) => Number(t.order) || 0)) + 1;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  for (const parent of [...tasks]) {
    const items = Array.isArray(parent.checklistItems) ? parent.checklistItems : [];
    if (!items.length) continue;
    items.forEach((item, idx) => {
      if (item.convertedTaskId && byId.has(item.convertedTaskId)) return;
      const childId = "task_step_" + String(item.id || "").replace(/^step_/, "") + "_" + idx;
      if (byId.has(childId)) {
        item.convertedTaskId = childId;
        return;
      }
      const child = {
        ...parent,
        id: childId,
        title: item.displayName || "(\u65E0\u6807\u9898)",
        status: item.isChecked ? "completed" : "notStarted",
        dueDate: parent.dueDate || null,
        reminderDateTime: null,
        completedDateTime: item.isChecked ? parent.completedDateTime || nowIso : null,
        createdDateTime: item.createdDateTime || nowIso,
        body: "",
        progress: item.isChecked ? 100 : 0,
        order: order++,
        dependsOn: [parent.id],
        checklistItems: [],
        attachments: []
      };
      tasks.push(child);
      byId.set(childId, child);
      item.convertedTaskId = childId;
    });
  }
  return db;
}
app.get("/api/db", (_req, res) => {
  try {
    const exists = import_node_fs5.default.existsSync(storagePaths.dbFile);
    let db = exists ? readCurrentDb() : null;
    if (db) db = ensureChecklistSubtasks(db);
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
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.lists) || !Array.isArray(payload.tasks)) {
      res.status(400).json({ error: "\u65E0\u6548\u7684\u6570\u636E\u683C\u5F0F\uFF1A\u7F3A\u5C11 lists \u6216 tasks \u6570\u7EC4" });
      return;
    }
    const clientId = req.header("X-Client-Id") || void 0;
    const prevDb = readCurrentDb();
    const reconciled = reconcileTrashAndAttachments(prevDb, normalizeDb(payload));
    const saved = persistAndBroadcast(ensureChecklistSubtasks(reconciled), clientId);
    res.json({ ok: true, savedAt: saved.lastUpdated });
  } catch (err) {
    console.error("Failed to save local DB:", err);
    res.status(500).json({ error: "\u4FDD\u5B58\u672C\u5730\u6570\u636E\u5E93\u5931\u8D25" });
  }
});
app.post("/api/trash/purge-expired", (_req, res) => {
  try {
    const db = readCurrentDb();
    const { db: purged, purgedTasks, purgedAttachments } = purgeExpiredTrashInDb(db);
    if (purgedTasks.length > 0) {
      deleteAttachmentsFromDisk(purgedAttachments);
      persistAndBroadcast(purged);
    }
    res.json({ ok: true, purgedCount: purgedTasks.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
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
    const reconciled = reconcileTrashAndAttachments(db, nextDb);
    persistAndBroadcast(reconciled);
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
app.post("/api/attachments", upload.any(), (req, res) => {
  const uploadedFiles = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];
  if (uploadedFiles.length === 0) {
    res.status(400).json({ error: "\u672A\u6536\u5230\u6587\u4EF6" });
    return;
  }
  try {
    import_node_fs5.default.mkdirSync(storagePaths.attachmentsDir, { recursive: true });
    const db = readCurrentDb();
    const taskId = typeof req.body?.taskId === "string" ? req.body.taskId.trim() : "";
    const rawTitle = typeof req.body?.taskTitle === "string" ? req.body.taskTitle : "";
    const safeTitle = sanitizeSegment(rawTitle, "\u672A\u547D\u540D\u4EFB\u52A1", 48);
    let parsedClientExisting = [];
    if (typeof req.body?.existingAttachments === "string") {
      try {
        const parsed = JSON.parse(req.body.existingAttachments);
        if (Array.isArray(parsed)) parsedClientExisting = parsed;
      } catch {
      }
    }
    const dbTask = taskId ? db.tasks.find((t) => t.id === taskId) : void 0;
    const dbExisting = dbTask?.attachments || [];
    const mergedExistingMap = /* @__PURE__ */ new Map();
    for (const att of [...dbExisting, ...parsedClientExisting]) {
      if (att && att.id) mergedExistingMap.set(att.id, att);
    }
    const existingAttachments = Array.from(mergedExistingMap.values());
    const totalCount = existingAttachments.length + uploadedFiles.length;
    const useSubfolder = Boolean(taskId) || totalCount >= 2;
    let folderName = "";
    if (useSubfolder && taskId) {
      const existingFolders = dbTask ? taskAttachmentFolders(dbTask) : [];
      folderName = existingFolders[0] || (dbTask ? resolveTaskFolderName(dbTask, db) : sanitizeSegment(safeTitle, "task", 48));
      import_node_fs5.default.mkdirSync(import_node_path5.default.join(storagePaths.attachmentsDir, folderName), { recursive: true });
    } else if (useSubfolder) {
      const existingInDir = existingAttachments.find(
        (a) => a.storedName && toPosixRel(a.storedName).includes("/")
      );
      if (existingInDir) {
        folderName = toPosixRel(existingInDir.storedName).split("/")[0];
      } else {
        const usedByOtherTask = [...db.tasks, ...db.trash || []].some(
          (t) => t.id !== taskId && (t.attachments || []).some(
            (a) => a.storedName && toPosixRel(a.storedName).split("/")[0] === safeTitle
          )
        );
        let candidate = usedByOtherTask && taskId ? `${safeTitle}_${taskId.slice(-4)}` : safeTitle;
        if (import_node_fs5.default.existsSync(import_node_path5.default.join(storagePaths.attachmentsDir, candidate))) {
          if (usedByOtherTask) {
            let n = 2;
            while (import_node_fs5.default.existsSync(import_node_path5.default.join(storagePaths.attachmentsDir, `${safeTitle}_${n}`))) {
              n += 1;
            }
            candidate = `${safeTitle}_${n}`;
          }
        }
        folderName = candidate;
      }
      import_node_fs5.default.mkdirSync(import_node_path5.default.join(storagePaths.attachmentsDir, folderName), { recursive: true });
    }
    const updatedExisting = [];
    let movedAnyExisting = false;
    if (useSubfolder && folderName) {
      for (const att of existingAttachments) {
        if (!att.storedName) {
          updatedExisting.push(att);
          continue;
        }
        const rel = toPosixRel(att.storedName);
        if (rel.includes("/")) {
          updatedExisting.push(att);
          continue;
        }
        const src = resolveSafePathInDir(storagePaths.attachmentsDir, rel);
        if (!src || !import_node_fs5.default.existsSync(src)) {
          updatedExisting.push(att);
          continue;
        }
        const targetFolderAbs = import_node_path5.default.join(storagePaths.attachmentsDir, folderName);
        const cleanBase = sanitizeSegment(
          import_node_path5.default.basename(src).replace(/^\d{10,}-[a-z0-9]{4,8}-/i, ""),
          "file",
          100
        );
        const desiredBase = cleanBase.startsWith(`${safeTitle}_`) ? cleanBase : `${safeTitle}_${cleanBase}`;
        const destFileName = ensureUniqueFileName(targetFolderAbs, desiredBase);
        const destRel = `${folderName}/${destFileName}`;
        const destAbs = import_node_path5.default.join(targetFolderAbs, destFileName);
        moveFileRobust(src, destAbs);
        movedAnyExisting = true;
        updatedExisting.push({
          ...att,
          storedName: destRel,
          url: buildAttachmentUrl(destRel)
        });
      }
    }
    const targetDirAbs = useSubfolder ? import_node_path5.default.join(storagePaths.attachmentsDir, folderName) : storagePaths.attachmentsDir;
    const added = [];
    for (const file of uploadedFiles) {
      const originalName = Buffer.from(file.originalname, "latin1").toString("utf8");
      const safeOrig = sanitizeSegment(originalName, "file", 100);
      const prefixedName = safeOrig.startsWith(`${safeTitle}_`) ? safeOrig : `${safeTitle}_${safeOrig}`;
      const finalFileName = ensureUniqueFileName(targetDirAbs, prefixedName);
      const destAbs = import_node_path5.default.join(targetDirAbs, finalFileName);
      moveFileRobust(file.path, destAbs);
      const storedRel = useSubfolder ? `${folderName}/${finalFileName}` : finalFileName;
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: originalName,
        storedName: storedRel,
        size: file.size,
        mimeType: file.mimetype || "application/octet-stream",
        url: buildAttachmentUrl(storedRel),
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (taskId && dbTask && (movedAnyExisting || added.length > 0)) {
      const updatedMap = new Map(updatedExisting.map((a) => [a.id, a]));
      const nextAtts = [
        ...(dbTask.attachments || []).map((a) => updatedMap.get(a.id) || a),
        ...added.filter((a) => !(dbTask.attachments || []).some((x) => x.id === a.id))
      ];
      const nextDb = {
        ...db,
        tasks: db.tasks.map((t) => t.id === taskId ? { ...t, attachments: nextAtts } : t)
      };
      lastSelfWriteAt = Date.now();
      saveDbAtomic(storagePaths.dbFile, nextDb);
    }
    res.json({
      ...added[0],
      added,
      updatedExisting: updatedExisting.length > 0 ? updatedExisting : void 0
    });
  } catch (err) {
    for (const file of uploadedFiles) {
      try {
        if (import_node_fs5.default.existsSync(file.path)) import_node_fs5.default.unlinkSync(file.path);
      } catch {
      }
    }
    res.status(500).json({ error: `\u4FDD\u5B58\u9644\u4EF6\u5931\u8D25: ${err.message}` });
  }
});
function guessMimeType(fileName) {
  const ext = import_node_path5.default.extname(fileName).toLowerCase();
  const map = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".json": "application/json",
    ".html": "text/html",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".zip": "application/zip",
    ".rar": "application/vnd.rar",
    ".7z": "application/x-7z-compressed",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".avi": "video/x-msvideo"
  };
  return map[ext] || "application/octet-stream";
}
function taskAttachmentFolders(task) {
  const folders = /* @__PURE__ */ new Set();
  for (const att of task.attachments || []) {
    if (!att.storedName) continue;
    const rel = toPosixRel(att.storedName);
    if (rel.includes("/")) folders.add(rel.split("/")[0]);
  }
  return Array.from(folders);
}
function resolveTaskFolderName(task, db) {
  const existing = taskAttachmentFolders(task).filter((folder) => folder !== task.id);
  if (existing.length > 0) return existing[0];
  const base = sanitizeSegment(task.title, "\u672A\u547D\u540D\u4EFB\u52A1", 48);
  const referencedByOther = (name) => [...db.tasks, ...db.trash || []].some(
    (t) => t.id !== task.id && (t.attachments || []).some(
      (a) => a.storedName && toPosixRel(a.storedName).split("/")[0] === name
    )
  );
  const folderExists = (name) => import_node_fs5.default.existsSync(import_node_path5.default.join(storagePaths.attachmentsDir, name));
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
var attachmentMissingSince = /* @__PURE__ */ new Map();
var ATTACHMENT_DELETE_GRACE_MS = 4e3;
function reconcileAttachmentFolder(folder, attachments) {
  const folderAbs = import_node_path5.default.join(storagePaths.attachmentsDir, folder);
  if (!import_node_fs5.default.existsSync(folderAbs)) return { attachments, changed: false };
  let fileNames;
  try {
    fileNames = import_node_fs5.default.readdirSync(folderAbs, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
  } catch {
    return { attachments, changed: false };
  }
  const prefix = `${folder}/`;
  const scoped = attachments.filter((a) => a.storedName && toPosixRel(a.storedName).startsWith(prefix));
  const others = attachments.filter((a) => !(a.storedName && toPosixRel(a.storedName).startsWith(prefix)));
  const unmatched = /* @__PURE__ */ new Map();
  for (const att of scoped) unmatched.set(toPosixRel(att.storedName).slice(prefix.length), att);
  let changed = false;
  const nextScoped = [];
  const matchedIds = /* @__PURE__ */ new Set();
  const newFiles = [];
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
      size = import_node_fs5.default.statSync(import_node_path5.default.join(folderAbs, fileName)).size;
    } catch {
    }
    if (size !== existing.size) changed = true;
    nextScoped.push(size === existing.size ? existing : { ...existing, size });
  }
  for (const fileName of newFiles) {
    let size = 0;
    try {
      size = import_node_fs5.default.statSync(import_node_path5.default.join(folderAbs, fileName)).size;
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
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    changed = true;
  }
  const now = Date.now();
  const kept = [];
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
function syncTaskAttachmentFolders() {
  try {
    if (!import_node_fs5.default.existsSync(storagePaths.attachmentsDir)) return;
    const db = readCurrentDb();
    let changed = false;
    const referenced = /* @__PURE__ */ new Set();
    const nextTasks = db.tasks.map((task) => {
      let folders = taskAttachmentFolders(task);
      const taskFolderAbs = import_node_path5.default.join(storagePaths.attachmentsDir, task.id);
      if (folders.length === 0 && import_node_fs5.default.existsSync(taskFolderAbs)) folders = [task.id];
      if (folders.length === 0) return task;
      let attachments = task.attachments || [];
      let taskChanged = false;
      for (const folder of folders) {
        referenced.add(folder);
        const result = reconcileAttachmentFolder(folder, attachments);
        attachments = result.attachments;
        if (result.changed) taskChanged = true;
      }
      if (folders.length === 1) {
        const current = folders[0];
        const desired = sanitizeSegment(task.title, "\u672A\u547D\u540D\u4EFB\u52A1", 48);
        if (desired && current !== desired) {
          const oldAbs = import_node_path5.default.join(storagePaths.attachmentsDir, current);
          const newAbs = import_node_path5.default.join(storagePaths.attachmentsDir, desired);
          if (import_node_fs5.default.existsSync(oldAbs) && !import_node_fs5.default.existsSync(newAbs)) {
            try {
              import_node_fs5.default.renameSync(oldAbs, newAbs);
              attachments = attachments.map((att) => {
                if (!att.storedName) return att;
                const rel = toPosixRel(att.storedName);
                if (!rel.startsWith(`${current}/`)) return att;
                const storedName = `${desired}/${rel.slice(current.length + 1)}`;
                return { ...att, storedName, url: buildAttachmentUrl(storedName) };
              });
              taskChanged = true;
            } catch {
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
    try {
      for (const entry of import_node_fs5.default.readdirSync(storagePaths.attachmentsDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || referenced.has(entry.name)) continue;
        const dirAbs = import_node_path5.default.join(storagePaths.attachmentsDir, entry.name);
        try {
          if (import_node_fs5.default.readdirSync(dirAbs).length === 0) import_node_fs5.default.rmdirSync(dirAbs);
        } catch {
        }
      }
    } catch {
    }
    if (!changed) return;
    persistAndBroadcast({ ...db, tasks: nextTasks });
  } catch {
  }
}
app.post("/api/v1/tasks/:id/attachments/folder", (req, res) => {
  try {
    const db = readCurrentDb();
    const task = db.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: "\u672A\u627E\u5230\u4EFB\u52A1" });
      return;
    }
    const attachments = task.attachments || [];
    if (attachments.length === 0) {
      res.json({ ok: false, error: "\u8BE5\u4EFB\u52A1\u8FD8\u6CA1\u6709\u9644\u4EF6\uFF0C\u5148\u7528\u300C\u6DFB\u52A0\u6587\u4EF6\u300D\u4E0A\u4F20" });
      return;
    }
    const folders = taskAttachmentFolders(task);
    const folderAbs = folders.length > 0 ? import_node_path5.default.join(storagePaths.attachmentsDir, folders[0]) : storagePaths.attachmentsDir;
    import_node_fs5.default.mkdirSync(folderAbs, { recursive: true });
    try {
      (0, import_node_child_process2.spawn)("explorer.exe", [folderAbs], { detached: true, stdio: "ignore" }).unref();
    } catch {
    }
    res.json({ ok: true, folder: folderAbs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
function resolveExistingAttachment(rel) {
  for (const root of [storagePaths.attachmentsDir, getTrashAttachmentsDir()]) {
    const target = resolveSafePathInDir(root, rel);
    if (target && import_node_fs5.default.existsSync(target)) return target;
  }
  return null;
}
app.get("/api/attachments-file", (req, res) => {
  const rel = typeof req.query.path === "string" ? req.query.path : "";
  const target = resolveExistingAttachment(rel);
  if (!target) {
    res.status(404).json({ error: "\u9644\u4EF6\u4E0D\u5B58\u5728" });
    return;
  }
  res.sendFile(target, { dotfiles: "allow" });
});
app.get("/api/attachments-text", (req, res) => {
  const rel = typeof req.query.path === "string" ? req.query.path : "";
  const target = resolveExistingAttachment(rel);
  if (!target) {
    res.status(404).json({ error: "\u9644\u4EF6\u4E0D\u5B58\u5728" });
    return;
  }
  const stat = import_node_fs5.default.statSync(target);
  if (stat.size > 1024 * 1024) {
    res.status(400).json({ error: "\u6587\u4EF6\u8FC7\u5927\uFF0C\u8BF7\u4E0B\u8F7D\u540E\u67E5\u770B" });
    return;
  }
  const content = import_node_fs5.default.readFileSync(target, "utf8");
  res.json({ content });
});
app.get("/api/attachments-preview", async (req, res) => {
  const rel = typeof req.query.path === "string" ? req.query.path : "";
  const target = resolveExistingAttachment(rel);
  if (!target) {
    res.status(404).json({ error: "\u9644\u4EF6\u4E0D\u5B58\u5728" });
    return;
  }
  try {
    const stat = import_node_fs5.default.statSync(target);
    if (stat.size > 15 * 1024 * 1024) {
      res.status(400).json({ error: "\u6587\u4EF6\u8D85\u8FC7 15MB\uFF0C\u8BF7\u70B9\u51FB\u53F3\u4E0A\u89D2\u4E0B\u8F7D\u540E\u67E5\u770B" });
      return;
    }
    const ext = import_node_path5.default.extname(target).toLowerCase();
    if ([".xlsx", ".xls", ".xlsm", ".xlsb", ".ods", ".csv"].includes(ext)) {
      const workbook = ext === ".csv" ? XLSX.read(import_node_fs5.default.readFileSync(target, "utf8"), { type: "string" }) : XLSX.read(import_node_fs5.default.readFileSync(target), { type: "buffer", cellDates: true });
      const MAX_ROWS = 500;
      const MAX_COLS = 40;
      const sheets = workbook.SheetNames.slice(0, 20).map((name) => {
        const sheet = workbook.Sheets[name];
        const rawRows = XLSX.utils.sheet_to_json(sheet, {
          header: 1,
          raw: false,
          defval: ""
        });
        const slicedRows = rawRows.slice(0, MAX_ROWS).map(
          (row) => (Array.isArray(row) ? row : []).slice(0, MAX_COLS).map((cell) => {
            if (cell === null || cell === void 0) return "";
            if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
              return cell.toLocaleDateString("zh-CN");
            }
            return String(cell);
          })
        );
        const colCount = slicedRows.reduce((m, r) => Math.max(m, r.length), 0);
        const normalizedRows = slicedRows.map((r) => {
          if (r.length >= colCount) return r;
          return [...r, ...Array.from({ length: colCount - r.length }, () => "")];
        });
        return {
          name,
          rows: normalizedRows,
          totalRows: rawRows.length,
          truncated: rawRows.length > MAX_ROWS
        };
      });
      res.json({ kind: "excel", sheets });
      return;
    }
    if (ext === ".docx") {
      const result = await import_mammoth.default.convertToHtml({ buffer: import_node_fs5.default.readFileSync(target) });
      const safeHtml = (result.value || "").replace(/<script[\s\S]*?<\/script>/gi, "");
      res.json({ kind: "word", html: safeHtml });
      return;
    }
    if (ext === ".doc") {
      res.json({
        kind: "unsupported",
        message: "\u65E7\u7248 .doc \u4E8C\u8FDB\u5236\u683C\u5F0F\u6682\u4E0D\u652F\u6301\u76F4\u63A5\u5185\u5D4C\u9884\u89C8\uFF0C\u8BF7\u70B9\u51FB\u53F3\u4E0A\u89D2\u4E0B\u8F7D\u6216\u5728 Word / WPS \u4E2D\u53E6\u5B58\u4E3A .docx \u540E\u9884\u89C8\u3002"
      });
      return;
    }
    res.json({ kind: "unsupported", message: "\u8BE5\u6587\u4EF6\u7C7B\u578B\u6682\u4E0D\u652F\u6301\u7ED3\u6784\u5316\u9884\u89C8\uFF0C\u8BF7\u4E0B\u8F7D\u540E\u67E5\u770B\u3002" });
  } catch (err) {
    res.status(500).json({ error: `\u89E3\u6790\u9644\u4EF6\u9884\u89C8\u5931\u8D25: ${err.message}` });
  }
});
app.delete("/api/attachments-file", (req, res) => {
  const rel = typeof req.query.path === "string" ? req.query.path : "";
  for (const root of [storagePaths.attachmentsDir, getTrashAttachmentsDir()]) {
    const target = resolveSafePathInDir(root, rel);
    if (target && import_node_fs5.default.existsSync(target)) {
      import_node_fs5.default.unlinkSync(target);
      pruneEmptyParentSubdir(root, target);
    }
  }
  res.json({ ok: true });
});
app.get("/api/attachments/:filename", (req, res) => {
  const safeName = import_node_path5.default.basename(req.params.filename);
  const target = import_node_path5.default.join(storagePaths.attachmentsDir, safeName);
  if (!import_node_fs5.default.existsSync(target)) {
    res.status(404).json({ error: "\u9644\u4EF6\u4E0D\u5B58\u5728" });
    return;
  }
  res.sendFile(target);
});
app.get("/api/attachments/:filename/text", (req, res) => {
  const safeName = import_node_path5.default.basename(req.params.filename);
  const target = import_node_path5.default.join(storagePaths.attachmentsDir, safeName);
  if (!import_node_fs5.default.existsSync(target)) {
    res.status(404).json({ error: "\u9644\u4EF6\u4E0D\u5B58\u5728" });
    return;
  }
  const stat = import_node_fs5.default.statSync(target);
  if (stat.size > 1024 * 1024) {
    res.status(400).json({ error: "\u6587\u4EF6\u8FC7\u5927\uFF0C\u8BF7\u4E0B\u8F7D\u540E\u67E5\u770B" });
    return;
  }
  const content = import_node_fs5.default.readFileSync(target, "utf8");
  res.json({ content });
});
app.delete("/api/attachments/:filename", (req, res) => {
  const safeName = import_node_path5.default.basename(req.params.filename);
  for (const root of [storagePaths.attachmentsDir, getTrashAttachmentsDir()]) {
    const target = import_node_path5.default.join(root, safeName);
    if (import_node_fs5.default.existsSync(target)) {
      import_node_fs5.default.unlinkSync(target);
    }
  }
  res.json({ ok: true });
});
var wallpaperStorage = import_multer.default.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = import_node_path5.default.join(storagePaths.todoDir, "wallpapers");
    import_node_fs5.default.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = import_node_path5.default.extname(file.originalname) || ".png";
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
  const safeName = import_node_path5.default.basename(req.params.filename);
  const target = import_node_path5.default.join(storagePaths.todoDir, "wallpapers", safeName);
  if (!import_node_fs5.default.existsSync(target)) {
    res.status(404).json({ error: "\u58C1\u7EB8\u4E0D\u5B58\u5728" });
    return;
  }
  res.sendFile(target);
});
var agentContext = {
  getStoragePaths: () => storagePaths,
  readCurrentDb,
  persistAndBroadcast,
  reconcileTrashAndAttachments,
  deleteAttachmentsFromDisk,
  resolveSafePathInDir,
  getTrashAttachmentsDir
};
app.post("/api/agent/polish", async (req, res) => {
  try {
    const result = await polishTextWithAi(agentContext, req.body || {});
    res.json(result);
  } catch (err) {
    res.json({ available: false, text: "", error: err.message });
  }
});
app.post("/api/agent/decompose", async (req, res) => {
  try {
    const result = await decomposeTasksWithAi(agentContext, req.body || {});
    res.json(result);
  } catch (err) {
    res.json({ available: false, tasks: [], error: err.message });
  }
});
app.post("/api/agent/suggest-tags", async (req, res) => {
  try {
    const result = await suggestTagsWithAi(agentContext, req.body || {});
    res.json(result);
  } catch (err) {
    res.json({ available: false, tags: [], error: err.message });
  }
});
app.get("/api/agent/scan-clis", async (_req, res) => {
  try {
    const db = readCurrentDb();
    const clis = await scanLocalAgentClis(db.settings?.agentCliOrder);
    logAgent("info", "scan-clis", {
      found: clis.map((c) => ({ engine: c.engineType, name: c.name, exe: c.executable, ok: c.available }))
    });
    res.json({ clis, scannedAt: (/* @__PURE__ */ new Date()).toISOString() });
  } catch (err) {
    logAgent("error", "scan-clis failed", { message: err.message });
    res.status(500).json({ error: `\u626B\u63CF\u672C\u673A CLI \u5931\u8D25: ${err.message}` });
  }
});
app.get("/api/agent/log", (_req, res) => {
  try {
    res.json({ path: getAgentLogPath(), tail: readAgentLogTail() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.get("/api/agent/log/download", (_req, res) => {
  try {
    const file = getAgentLogPath();
    if (!import_node_fs5.default.existsSync(file)) {
      res.status(404).json({ error: "\u65E5\u5FD7\u6587\u4EF6\u8FD8\u4E0D\u5B58\u5728\uFF1A\u8FD8\u6CA1\u6709\u8C03\u7528\u8FC7 AI \u52A9\u624B\u3002" });
      return;
    }
    res.download(file, "ai-agent.log");
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.get("/api/agent/history", (_req, res) => {
  try {
    const db = readCurrentDb();
    const conversations = loadAgentHistory(storagePaths.todoDir).map((conv) => {
      if (!conv.taskId) return conv;
      const task = db.tasks.find((t) => t.id === conv.taskId);
      return task ? { ...conv, title: task.title.slice(0, 40) } : conv;
    });
    res.json({ conversations });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.delete("/api/agent/history/:id", (req, res) => {
  try {
    const id = req.params.id;
    const history = loadAgentHistory(storagePaths.todoDir);
    const next = id === "all" ? [] : history.filter((c) => c.id !== id);
    saveAgentHistory(storagePaths.todoDir, next);
    res.json({ ok: true, conversations: next });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.post("/api/agent/history/batch-delete", (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const removeSet = new Set(ids);
    const history = loadAgentHistory(storagePaths.todoDir);
    const next = history.filter((c) => !removeSet.has(c.id));
    saveAgentHistory(storagePaths.todoDir, next);
    res.json({ ok: true, conversations: next });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.post("/api/agent/chat", async (req, res) => {
  try {
    const result = await handleAgentChatTurn(
      agentContext,
      {
        conversationId: typeof req.body?.conversationId === "string" ? req.body.conversationId : void 0,
        message: String(req.body?.message || ""),
        focusedTaskId: typeof req.body?.focusedTaskId === "string" ? req.body.focusedTaskId : null,
        includeAttachments: req.body?.includeAttachments !== false,
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : void 0
      },
      () => {
      }
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post("/api/agent/chat/stream", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  const sendEvent = (event, data) => {
    res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
  };
  try {
    const result = await handleAgentChatTurn(
      agentContext,
      {
        conversationId: typeof req.body?.conversationId === "string" ? req.body.conversationId : void 0,
        message: String(req.body?.message || ""),
        focusedTaskId: typeof req.body?.focusedTaskId === "string" ? req.body.focusedTaskId : null,
        includeAttachments: req.body?.includeAttachments !== false,
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : void 0
      },
      (stage) => sendEvent("progress", { stage })
    );
    sendEvent("done", result);
  } catch (err) {
    logAgent("error", "chat turn failed", {
      message: err.message,
      stack: err.stack?.slice(0, 1200)
    });
    sendEvent("error", { error: err.message });
  } finally {
    res.end();
  }
});
app.post("/api/agent/test-api", async (req, res) => {
  try {
    const baseUrl = String(req.body?.baseUrl || "").trim();
    const apiKey = String(req.body?.apiKey || "").trim();
    const model = String(req.body?.model || "").trim() || "gpt-4o-mini";
    if (!baseUrl) {
      res.status(400).json({ ok: false, error: "\u8BF7\u586B\u5199 API Base URL" });
      return;
    }
    const cleanBase = baseUrl.replace(/\/+$/, "");
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const chatRes = await fetch(`${cleanBase}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "\u56DE\u590D\uFF1A\u8FDE\u63A5\u6210\u529F" }],
        max_tokens: 16,
        temperature: 0
      })
    });
    if (!chatRes.ok) {
      const errText = await chatRes.text();
      res.status(400).json({ ok: false, error: `HTTP ${chatRes.status}: ${errText.slice(0, 180)}` });
      return;
    }
    res.json({ ok: true, message: `\u8FDE\u63A5\u6210\u529F\uFF08\u6A21\u578B\uFF1A${model}\uFF09` });
  } catch (err) {
    res.status(400).json({ ok: false, error: `\u8FDE\u63A5\u5931\u8D25\uFF1A${err.message}` });
  }
});
app.post("/api/agent/actions/confirm", (req, res) => {
  try {
    const result = confirmPendingAgentActions(agentContext, {
      conversationId: String(req.body?.conversationId || ""),
      messageId: String(req.body?.messageId || ""),
      actionIds: Array.isArray(req.body?.actionIds) ? req.body.actionIds.map(String) : void 0,
      decision: req.body?.decision === "cancel" ? "cancel" : "confirm"
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
if (import_node_fs5.default.existsSync(DIST_DIR)) {
  app.use(import_express.default.static(DIST_DIR));
  app.get("/{*splat}", (_req, res) => {
    res.sendFile(import_node_path5.default.join(DIST_DIR, "index.html"));
  });
}
app.listen(PORT, "127.0.0.1", () => {
  console.log(`[Local To Do] Server listening on http://127.0.0.1:${PORT}`);
  console.log(`[Local To Do] Todo folder: ${storagePaths.todoDir}`);
  startDbFileWatcher();
  startTagSuggestionPrefetcher(agentContext);
  const attachmentSyncTimer = setInterval(syncTaskAttachmentFolders, 2e3);
  attachmentSyncTimer.unref?.();
  try {
    if (import_node_fs5.default.existsSync(storagePaths.dbFile)) {
      const db = readCurrentDb();
      for (const task of db.tasks) {
        for (const att of task.attachments || []) {
          if (!att.storedName) continue;
          const rel = toPosixRel(att.storedName);
          if (!rel.includes("/")) continue;
          const expectedDest = resolveSafePathInDir(storagePaths.attachmentsDir, rel);
          const rootFallback = resolveSafePathInDir(
            storagePaths.attachmentsDir,
            import_node_path5.default.posix.basename(rel)
          );
          if (expectedDest && rootFallback && !import_node_fs5.default.existsSync(expectedDest) && import_node_fs5.default.existsSync(rootFallback)) {
            moveFileRobust(rootFallback, expectedDest);
            console.log(`[Local To Do] Healed attachment into folder: ${rel}`);
          }
        }
      }
    }
  } catch (err) {
    console.error("[Local To Do] Attachment heal error:", err);
  }
  const runAutoPurge = () => {
    try {
      if (!import_node_fs5.default.existsSync(storagePaths.dbFile)) return;
      const db = readCurrentDb();
      const { db: purged, purgedTasks, purgedAttachments } = purgeExpiredTrashInDb(db);
      if (purgedTasks.length > 0) {
        deleteAttachmentsFromDisk(purgedAttachments);
        persistAndBroadcast(purged);
        console.log(`[Local To Do] Auto-purged ${purgedTasks.length} expired task(s) from trash.`);
      }
    } catch (err) {
      console.error("[Local To Do] Trash auto-purge error:", err);
    }
  };
  runAutoPurge();
  setInterval(runAutoPurge, 30 * 60 * 1e3);
  const pruneDbClutter = () => {
    try {
      const dir = storagePaths.todoDir;
      const mainName = import_node_path5.default.basename(storagePaths.dbFile);
      const stem = mainName.replace(/\.json$/i, "");
      const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const conflictRe = new RegExp(`^${escapeRe(stem)}( ?\\(\\d+\\)| \\d+)\\.json$`, "i");
      const now = Date.now();
      let removed = 0;
      let freed = 0;
      for (const name of import_node_fs5.default.readdirSync(dir)) {
        if (name === mainName) continue;
        const isTemp = name.startsWith(`${mainName}.tmp.`);
        if (!isTemp && !conflictRe.test(name)) continue;
        const full = import_node_path5.default.join(dir, name);
        try {
          const stat = import_node_fs5.default.statSync(full);
          if (!stat.isFile()) continue;
          if (isTemp && now - stat.mtimeMs < 5 * 60 * 1e3) continue;
          freed += stat.size;
          import_node_fs5.default.unlinkSync(full);
          removed += 1;
        } catch {
        }
      }
      if (removed > 0) {
        console.log(
          `[Local To Do] Cleaned ${removed} sync conflict copy(ies), freed ${(freed / 1024 / 1024).toFixed(1)} MB.`
        );
      }
    } catch (err) {
      console.error("[Local To Do] DB cleanup error:", err);
    }
  };
  pruneDbClutter();
  setInterval(pruneDbClutter, 2 * 60 * 1e3);
  try {
    const db = readCurrentDb();
    logAgentBootSnapshot({
      appVersion: (() => {
        try {
          return JSON.parse(import_node_fs5.default.readFileSync(import_node_path5.default.join(ROOT_DIR, "package.json"), "utf8")).version;
        } catch {
          return "unknown";
        }
      })(),
      todoDir: storagePaths.todoDir,
      agentEngine: db.settings?.agentEngine || "auto",
      agentCliOrder: db.settings?.agentCliOrder || [],
      agentModel: db.settings?.agentModel || "",
      aiEnabled: db.settings?.aiEnabled !== false
    });
    logAgent("info", "reminder/AI settings", {
      notificationsEnabled: db.settings?.notificationsEnabled !== false,
      agentConfirmMode: db.settings?.agentConfirmMode || "high-risk"
    });
  } catch (err) {
    logAgent("warn", "boot snapshot failed", { message: err.message });
  }
});
