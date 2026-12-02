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
var import_node_os2 = __toESM(require("node:os"), 1);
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
    trash: Array.isArray(raw.trash) ? raw.trash : [],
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
function getTrashAttachmentsDir() {
  return import_node_path3.default.join(storagePaths.todoDir, ".trash-attachments");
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
  if (!cleaned || import_node_path3.default.isAbsolute(cleaned)) return null;
  const segments = cleaned.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === "." || s === "..")) {
    return null;
  }
  const baseAbs = import_node_path3.default.resolve(baseDir);
  const targetAbs = import_node_path3.default.resolve(baseAbs, ...segments);
  if (!targetAbs.startsWith(baseAbs + import_node_path3.default.sep)) return null;
  return targetAbs;
}
function pruneEmptyParentSubdir(baseDir, targetFilePath) {
  const baseAbs = import_node_path3.default.resolve(baseDir);
  let dir = import_node_path3.default.dirname(import_node_path3.default.resolve(targetFilePath));
  while (dir.startsWith(baseAbs + import_node_path3.default.sep)) {
    try {
      const entries = import_node_fs3.default.readdirSync(dir);
      if (entries.length === 0) {
        import_node_fs3.default.rmdirSync(dir);
        dir = import_node_path3.default.dirname(dir);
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
      if (import_node_fs3.default.existsSync(filePath)) {
        import_node_fs3.default.unlinkSync(filePath);
      }
    } catch {
      scheduleUnlinkRetry(filePath, rest);
    }
  }, next);
}
function moveFileRobust(srcPath, destPath) {
  if (import_node_path3.default.resolve(srcPath).toLowerCase() === import_node_path3.default.resolve(destPath).toLowerCase()) {
    return;
  }
  import_node_fs3.default.mkdirSync(import_node_path3.default.dirname(destPath), { recursive: true });
  import_node_fs3.default.copyFileSync(srcPath, destPath);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      if (import_node_fs3.default.existsSync(srcPath)) import_node_fs3.default.unlinkSync(srcPath);
      return;
    } catch {
      if (attempt < 4) sleepSync(100);
    }
  }
  scheduleUnlinkRetry(srcPath);
}
function ensureUniqueFileName(dir, fileName) {
  if (!import_node_fs3.default.existsSync(import_node_path3.default.join(dir, fileName))) return fileName;
  const parsed = import_node_path3.default.parse(fileName);
  let i = 2;
  while (import_node_fs3.default.existsSync(import_node_path3.default.join(dir, `${parsed.name}_${i}${parsed.ext}`))) {
    i += 1;
  }
  return `${parsed.name}_${i}${parsed.ext}`;
}
function moveAttachmentsBetweenRoots(attachments, fromRoot, toRoot) {
  for (const att of attachments) {
    if (!att.storedName) continue;
    const src = resolveSafePathInDir(fromRoot, att.storedName);
    const dest = resolveSafePathInDir(toRoot, att.storedName);
    if (!src || !dest || !import_node_fs3.default.existsSync(src)) continue;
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
      if (!target || !import_node_fs3.default.existsSync(target)) continue;
      try {
        import_node_fs3.default.unlinkSync(target);
        pruneEmptyParentSubdir(root, target);
      } catch {
      }
    }
  }
}
function countFilesRecursive(dir) {
  if (!import_node_fs3.default.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of import_node_fs3.default.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile()) total += 1;
    else if (entry.isDirectory()) total += countFilesRecursive(import_node_path3.default.join(dir, entry.name));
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
    const tmpDir = import_node_path3.default.join(import_node_os2.default.tmpdir(), "ms-todo-local-uploads");
    import_node_fs3.default.mkdirSync(tmpDir, { recursive: true });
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
    let db = exists ? readCurrentDb() : null;
    if (db) {
      const { db: purged, purgedAttachments } = purgeExpiredTrashInDb(db);
      if (purgedAttachments.length > 0) {
        deleteAttachmentsFromDisk(purgedAttachments);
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
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "\u65E0\u6548\u7684\u6570\u636E\u683C\u5F0F" });
      return;
    }
    const clientId = req.header("X-Client-Id") || void 0;
    const prevDb = readCurrentDb();
    const reconciled = reconcileTrashAndAttachments(prevDb, normalizeDb(payload));
    const saved = persistAndBroadcast(reconciled, clientId);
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
    import_node_fs3.default.mkdirSync(storagePaths.attachmentsDir, { recursive: true });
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
    const useSubfolder = totalCount >= 2;
    let folderName = "";
    if (useSubfolder) {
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
        if (import_node_fs3.default.existsSync(import_node_path3.default.join(storagePaths.attachmentsDir, candidate))) {
          if (usedByOtherTask) {
            let n = 2;
            while (import_node_fs3.default.existsSync(import_node_path3.default.join(storagePaths.attachmentsDir, `${safeTitle}_${n}`))) {
              n += 1;
            }
            candidate = `${safeTitle}_${n}`;
          }
        }
        folderName = candidate;
      }
      import_node_fs3.default.mkdirSync(import_node_path3.default.join(storagePaths.attachmentsDir, folderName), { recursive: true });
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
        if (!src || !import_node_fs3.default.existsSync(src)) {
          updatedExisting.push(att);
          continue;
        }
        const targetFolderAbs = import_node_path3.default.join(storagePaths.attachmentsDir, folderName);
        const cleanBase = sanitizeSegment(
          import_node_path3.default.basename(src).replace(/^\d{10,}-[a-z0-9]{4,8}-/i, ""),
          "file",
          100
        );
        const desiredBase = cleanBase.startsWith(`${safeTitle}_`) ? cleanBase : `${safeTitle}_${cleanBase}`;
        const destFileName = ensureUniqueFileName(targetFolderAbs, desiredBase);
        const destRel = `${folderName}/${destFileName}`;
        const destAbs = import_node_path3.default.join(targetFolderAbs, destFileName);
        moveFileRobust(src, destAbs);
        movedAnyExisting = true;
        updatedExisting.push({
          ...att,
          storedName: destRel,
          url: buildAttachmentUrl(destRel)
        });
      }
    }
    const targetDirAbs = useSubfolder ? import_node_path3.default.join(storagePaths.attachmentsDir, folderName) : storagePaths.attachmentsDir;
    const added = [];
    for (const file of uploadedFiles) {
      const originalName = Buffer.from(file.originalname, "latin1").toString("utf8");
      const safeOrig = sanitizeSegment(originalName, "file", 100);
      const prefixedName = safeOrig.startsWith(`${safeTitle}_`) ? safeOrig : `${safeTitle}_${safeOrig}`;
      const finalFileName = ensureUniqueFileName(targetDirAbs, prefixedName);
      const destAbs = import_node_path3.default.join(targetDirAbs, finalFileName);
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
        if (import_node_fs3.default.existsSync(file.path)) import_node_fs3.default.unlinkSync(file.path);
      } catch {
      }
    }
    res.status(500).json({ error: `\u4FDD\u5B58\u9644\u4EF6\u5931\u8D25: ${err.message}` });
  }
});
app.get("/api/attachments-file", (req, res) => {
  const rel = typeof req.query.path === "string" ? req.query.path : "";
  const target = resolveSafePathInDir(storagePaths.attachmentsDir, rel);
  if (!target || !import_node_fs3.default.existsSync(target)) {
    res.status(404).json({ error: "\u9644\u4EF6\u4E0D\u5B58\u5728" });
    return;
  }
  res.sendFile(target);
});
app.get("/api/attachments-text", (req, res) => {
  const rel = typeof req.query.path === "string" ? req.query.path : "";
  const target = resolveSafePathInDir(storagePaths.attachmentsDir, rel);
  if (!target || !import_node_fs3.default.existsSync(target)) {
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
app.delete("/api/attachments-file", (req, res) => {
  const rel = typeof req.query.path === "string" ? req.query.path : "";
  for (const root of [storagePaths.attachmentsDir, getTrashAttachmentsDir()]) {
    const target = resolveSafePathInDir(root, rel);
    if (target && import_node_fs3.default.existsSync(target)) {
      import_node_fs3.default.unlinkSync(target);
      pruneEmptyParentSubdir(root, target);
    }
  }
  res.json({ ok: true });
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
  for (const root of [storagePaths.attachmentsDir, getTrashAttachmentsDir()]) {
    const target = import_node_path3.default.join(root, safeName);
    if (import_node_fs3.default.existsSync(target)) {
      import_node_fs3.default.unlinkSync(target);
    }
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
  try {
    if (import_node_fs3.default.existsSync(storagePaths.dbFile)) {
      const db = readCurrentDb();
      for (const task of db.tasks) {
        for (const att of task.attachments || []) {
          if (!att.storedName) continue;
          const rel = toPosixRel(att.storedName);
          if (!rel.includes("/")) continue;
          const expectedDest = resolveSafePathInDir(storagePaths.attachmentsDir, rel);
          const rootFallback = resolveSafePathInDir(
            storagePaths.attachmentsDir,
            import_node_path3.default.posix.basename(rel)
          );
          if (expectedDest && rootFallback && !import_node_fs3.default.existsSync(expectedDest) && import_node_fs3.default.existsSync(rootFallback)) {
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
      if (!import_node_fs3.default.existsSync(storagePaths.dbFile)) return;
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
});
