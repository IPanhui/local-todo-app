import fs from 'node:fs';
import path from 'node:path';
import type {
  CategoryColor,
  ChecklistItem,
  Importance,
  ListThemeId,
  RecurrencePattern,
  RecurrenceType,
  TaskAttachment,
  TodoDatabase,
  TodoList,
  TodoTask,
  TrashedTask,
} from '../src/types/todo.js';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getTodayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function addDaysStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function normalizeDateInput(val: string | null | undefined): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '' || val === 'none' || val === 'null') return null;
  const lower = val.trim().toLowerCase();
  if (lower === 'today' || val === '今天') return getTodayStr();
  if (lower === 'tomorrow' || val === '明天') return addDaysStr(getTodayStr(), 1);
  if (lower === 'yesterday' || val === '昨天') return addDaysStr(getTodayStr(), -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  throw new Error(`无效的日期格式: ${val}（支持 today/tomorrow/YYYY-MM-DD 或 null）`);
}

export function computeNextDueDate(currentDue: string | null, rec: RecurrencePattern): string {
  const base = currentDue || getTodayStr();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const interval = Math.max(1, rec.interval || 1);

  switch (rec.type) {
    case 'daily':
      dt.setDate(dt.getDate() + interval);
      break;
    case 'weekdays':
      do {
        dt.setDate(dt.getDate() + 1);
      } while (dt.getDay() === 0 || dt.getDay() === 6);
      break;
    case 'weekly':
      dt.setDate(dt.getDate() + 7 * interval);
      break;
    case 'monthly':
      dt.setMonth(dt.getMonth() + interval);
      break;
    case 'yearly':
      dt.setFullYear(dt.getFullYear() + interval);
      break;
  }
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function createEmptyDatabase(): TodoDatabase {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    groups: [],
    lists: [
      {
        id: 'list_default_tasks',
        displayName: '任务',
        isDefault: true,
        groupId: null,
        themeId: 'blue',
        showCompleted: true,
        sortBy: 'manual',
        sortDir: 'asc',
        order: 0,
        createdDateTime: nowIso,
      },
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
      apiKey: '',
      aiEnabled: true,
      agentEngine: 'auto',
      agentCliOrder: ['codex', 'codebuddy', 'claude', 'dsh', 'antigravity'],
      agentConfirmMode: 'high-risk',
    },
    smartListPrefs: {
      myDay: { themeId: 'sky', showCompleted: true, sortBy: 'manual', sortDir: 'asc' },
      important: { themeId: 'pink', showCompleted: false, sortBy: 'createdDateTime', sortDir: 'desc' },
      planned: { themeId: 'teal', showCompleted: true, sortBy: 'dueDate', sortDir: 'asc' },
      calendar: { themeId: 'blue', showCompleted: true, sortBy: 'dueDate', sortDir: 'asc' },
      all: { themeId: 'purple', showCompleted: false, sortBy: 'createdDateTime', sortDir: 'desc' },
      completed: { themeId: 'green', showCompleted: true, sortBy: 'createdDateTime', sortDir: 'desc' },
    },
    lastUpdated: nowIso,
  };
}

export function normalizeDb(raw: Partial<TodoDatabase>): TodoDatabase {
  const base = createEmptyDatabase();
  return {
    version: typeof raw.version === 'number' ? raw.version : base.version,
    groups: Array.isArray(raw.groups) ? raw.groups : base.groups,
    lists: Array.isArray(raw.lists) && raw.lists.length > 0 ? raw.lists : base.lists,
    tasks: Array.isArray(raw.tasks) ? raw.tasks : base.tasks,
    trash: Array.isArray(raw.trash) ? raw.trash : [],
    settings: { ...base.settings, ...(raw.settings || {}) },
    smartListPrefs: {
      ...base.smartListPrefs,
      ...(raw.smartListPrefs || {}),
    },
    lastUpdated: typeof raw.lastUpdated === 'string' ? raw.lastUpdated : base.lastUpdated,
  };
}

/**
 * Cloud-synced folders (iCloud Drive / OneDrive) occasionally rename or hide the main
 * DB file, leaving numbered copies or `.tmp.*` snapshots behind. Restore the newest
 * valid snapshot so the app never opens with an empty database.
 */
export function recoverDbFileIfMissing(dbFile: string): boolean {
  try {
    if (fs.existsSync(dbFile)) return false;
    const dir = path.dirname(dbFile);
    if (!fs.existsSync(dir)) return false;
    const base = path.basename(dbFile);
    const stem = base.replace(/\.json$/i, '');
    const isCandidate = (name: string) =>
      name.startsWith(`${base}.tmp.`) ||
      new RegExp(`^${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\d+)?\\.json$`, 'i').test(name);
    const candidates = fs
      .readdirSync(dir)
      .filter((name) => isCandidate(name))
      .map((name) => {
        let mtime = 0;
        try {
          mtime = fs.statSync(path.join(dir, name)).mtimeMs;
        } catch {
          // ignore
        }
        return { name, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime);

    for (const candidate of candidates) {
      const full = path.join(dir, candidate.name);
      try {
        const parsed = JSON.parse(fs.readFileSync(full, 'utf8')) as Partial<TodoDatabase>;
        if (!parsed || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.lists)) continue;
        fs.copyFileSync(full, dbFile);
        return true;
      } catch {
        // try the next snapshot
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function loadDb(dbFile: string): TodoDatabase {
  if (!fs.existsSync(dbFile) && !recoverDbFileIfMissing(dbFile)) {
    return createEmptyDatabase();
  }
  const raw = fs.readFileSync(dbFile, 'utf8');
  return normalizeDb(JSON.parse(raw) as Partial<TodoDatabase>);
}

export function saveDbAtomic(dbFile: string, db: TodoDatabase): TodoDatabase {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const updated: TodoDatabase = {
    ...db,
    lastUpdated: new Date().toISOString(),
  };
  const tmpFile = `${dbFile}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpFile, JSON.stringify(updated, null, 2), 'utf8');
  try {
    fs.renameSync(tmpFile, dbFile);
  } catch {
    // Cloud-sync clients can lock the rename target; fall back to a copy.
    fs.copyFileSync(tmpFile, dbFile);
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup failure
    }
  }
  return updated;
}

export function resolveList(db: TodoDatabase, listIdOrName?: string | null): TodoList {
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
  throw new Error(`未找到列表: ${listIdOrName}`);
}

export interface TaskQueryFilters {
  listId?: string;
  listName?: string;
  status?: 'notStarted' | 'completed' | 'all';
  importance?: Importance;
  myDay?: boolean;
  overdue?: boolean;
  dueDate?: string;
  dueBefore?: string;
  dueAfter?: string;
  category?: CategoryColor;
  q?: string;
}

export function queryTasks(db: TodoDatabase, filters: TaskQueryFilters = {}): TodoTask[] {
  const today = getTodayStr();
  const listMap = new Map(db.lists.map((l) => [l.id, l]));

  let targetListId = filters.listId;
  if (!targetListId && filters.listName) {
    targetListId = resolveList(db, filters.listName).id;
  }

  return db.tasks.filter((t) => {
    if (targetListId && t.listId !== targetListId) return false;
    if (filters.status && filters.status !== 'all' && t.status !== filters.status) return false;
    if (filters.importance && t.importance !== filters.importance) return false;
    if (filters.myDay === true && t.myDayDate !== today) return false;
    if (filters.myDay === false && t.myDayDate === today) return false;
    if (filters.overdue === true && !(t.status !== 'completed' && t.dueDate && t.dueDate < today)) {
      return false;
    }
    if (filters.dueDate && t.dueDate !== filters.dueDate) return false;
    if (filters.dueBefore && !(t.dueDate && t.dueDate <= filters.dueBefore)) return false;
    if (filters.dueAfter && !(t.dueDate && t.dueDate >= filters.dueAfter)) return false;
    if (filters.category && !t.categories.includes(filters.category)) return false;
    if (filters.q) {
      const q = filters.q.toLowerCase();
      const listName = listMap.get(t.listId)?.displayName.toLowerCase() || '';
      const matched =
        t.title.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        listName.includes(q) ||
        t.checklistItems.some((s) => s.displayName.toLowerCase().includes(q));
      if (!matched) return false;
    }
    return true;
  });
}

export function getSummary(db: TodoDatabase) {
  const today = getTodayStr();
  const incomplete = db.tasks.filter((t) => t.status !== 'completed');
  const completed = db.tasks.filter((t) => t.status === 'completed');

  return {
    today,
    counts: {
      total: db.tasks.length,
      notStarted: incomplete.length,
      completed: completed.length,
      myDay: incomplete.filter((t) => t.myDayDate === today).length,
      important: incomplete.filter((t) => t.importance === 'high').length,
      planned: incomplete.filter((t) => Boolean(t.dueDate)).length,
      overdue: incomplete.filter((t) => Boolean(t.dueDate && t.dueDate < today)).length,
      dueToday: incomplete.filter((t) => t.dueDate === today).length,
    },
    lists: db.lists.map((l) => ({
      id: l.id,
      displayName: l.displayName,
      emoji: l.emoji || null,
      isDefault: Boolean(l.isDefault),
      incompleteCount: incomplete.filter((t) => t.listId === l.id).length,
      totalCount: db.tasks.filter((t) => t.listId === l.id).length,
    })),
    groups: db.groups,
  };
}

export interface CreateTaskInput {
  title: string;
  listId?: string;
  listName?: string;
  dueDate?: string | null;
  myDay?: boolean;
  important?: boolean;
  importance?: Importance;
  reminderDateTime?: string | null;
  recurrence?: RecurrencePattern | { type: RecurrenceType; interval?: number } | null;
  categories?: CategoryColor[];
  body?: string;
  note?: string;
  steps?: string[];
  attachments?: TaskAttachment[];
}

export function createTaskInDb(
  db: TodoDatabase,
  input: CreateTaskInput
): { db: TodoDatabase; task: TodoTask } {
  const title = (input.title || '').trim();
  if (!title) {
    throw new Error('任务标题 title 不能为空');
  }
  const targetList = resolveList(db, input.listId || input.listName);
  const nowIso = new Date().toISOString();
  const today = getTodayStr();
  const parsedDue = normalizeDateInput(input.dueDate);
  const bodyText = input.body ?? input.note ?? '';
  const importance: Importance =
    input.importance ?? (input.important ? 'high' : 'normal');

  const checklistItems: ChecklistItem[] = (input.steps || [])
    .map((s) => s.trim())
    .filter(Boolean)
    .map((displayName) => ({
      id: uid('step'),
      displayName,
      isChecked: false,
      createdDateTime: nowIso,
    }));

  const minOrder = db.tasks.reduce((m, t) => Math.min(m, t.order), 0);
  const maxOrder = db.tasks.reduce((m, t) => Math.max(m, t.order), 0);

  const task: TodoTask = {
    id: uid('task'),
    listId: targetList.id,
    title,
    status: 'notStarted',
    importance,
    myDayDate: input.myDay ? today : null,
    dueDate: parsedDue ?? null,
    reminderDateTime: input.reminderDateTime ?? null,
    recurrence: input.recurrence
      ? { type: input.recurrence.type, interval: input.recurrence.interval || 1 }
      : null,
    categories: Array.isArray(input.categories) ? input.categories : [],
    body: bodyText,
    bodyLastModifiedDateTime: bodyText ? nowIso : null,
    checklistItems,
    attachments: Array.isArray(input.attachments) ? input.attachments : [],
    order: db.settings.addNewTasksOnTop ? minOrder - 1 : maxOrder + 1,
    createdDateTime: nowIso,
    completedDateTime: null,
  };

  const nextDb: TodoDatabase = {
    ...db,
    tasks: db.settings.addNewTasksOnTop ? [task, ...db.tasks] : [...db.tasks, task],
  };

  return { db: nextDb, task };
}

export interface UpdateTaskInput {
  title?: string;
  listId?: string;
  listName?: string;
  status?: 'notStarted' | 'completed';
  importance?: Importance;
  important?: boolean;
  myDay?: boolean;
  myDayDate?: string | null;
  dueDate?: string | null;
  reminderDateTime?: string | null;
  recurrence?: RecurrencePattern | null;
  categories?: CategoryColor[];
  body?: string;
  note?: string;
}

export function updateTaskInDb(
  db: TodoDatabase,
  taskId: string,
  patch: UpdateTaskInput
): { db: TodoDatabase; task: TodoTask } {
  const existing = db.tasks.find((t) => t.id === taskId);
  if (!existing) {
    throw new Error(`未找到任务: ${taskId}`);
  }

  const nowIso = new Date().toISOString();
  const today = getTodayStr();
  let updatedTask: TodoTask = { ...existing };

  if (patch.title !== undefined) {
    const t = patch.title.trim();
    if (!t) throw new Error('任务标题不能为空');
    updatedTask.title = t;
  }
  if (patch.listId !== undefined || patch.listName !== undefined) {
    updatedTask.listId = resolveList(db, patch.listId || patch.listName).id;
  }
  if (patch.importance !== undefined) {
    updatedTask.importance = patch.importance;
  } else if (patch.important !== undefined) {
    updatedTask.importance = patch.important ? 'high' : 'normal';
  }
  if (patch.myDay !== undefined) {
    updatedTask.myDayDate = patch.myDay ? today : null;
  } else if (patch.myDayDate !== undefined) {
    updatedTask.myDayDate = normalizeDateInput(patch.myDayDate) ?? null;
  }
  if (patch.dueDate !== undefined) {
    updatedTask.dueDate = normalizeDateInput(patch.dueDate) ?? null;
  }
  if (patch.reminderDateTime !== undefined) {
    updatedTask.reminderDateTime = patch.reminderDateTime;
  }
  if (patch.recurrence !== undefined) {
    updatedTask.recurrence = patch.recurrence;
  }
  if (patch.categories !== undefined) {
    updatedTask.categories = patch.categories;
  }
  const newBody = patch.body ?? patch.note;
  if (newBody !== undefined && newBody !== existing.body) {
    updatedTask.body = newBody;
    updatedTask.bodyLastModifiedDateTime = nowIso;
  }
  if (patch.status !== undefined) {
    updatedTask.status = patch.status;
    updatedTask.completedDateTime = patch.status === 'completed' ? nowIso : null;
  }

  const nextDb: TodoDatabase = {
    ...db,
    tasks: db.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
  };

  return { db: nextDb, task: updatedTask };
}

export function completeTaskInDb(
  db: TodoDatabase,
  taskId: string
): { db: TodoDatabase; task: TodoTask; nextOccurrence: TodoTask | null } {
  const target = db.tasks.find((t) => t.id === taskId);
  if (!target) {
    throw new Error(`未找到任务: ${taskId}`);
  }
  const nowIso = new Date().toISOString();
  const completedTask: TodoTask = {
    ...target,
    status: 'completed',
    completedDateTime: nowIso,
  };

  let tasks = db.tasks.map((t) => (t.id === taskId ? completedTask : t));
  let nextOccurrence: TodoTask | null = null;

  if (target.status !== 'completed' && target.recurrence) {
    const nextDue = computeNextDueDate(target.dueDate, target.recurrence);
    const minOrder = tasks.reduce((m, t) => Math.min(m, t.order), 0);
    nextOccurrence = {
      ...target,
      id: uid('task'),
      status: 'notStarted',
      dueDate: nextDue,
      myDayDate: null,
      reminderDateTime: null,
      completedDateTime: null,
      createdDateTime: nowIso,
      order: minOrder - 1,
      checklistItems: target.checklistItems.map((c) => ({
        ...c,
        id: uid('step'),
        isChecked: false,
      })),
    };
    tasks = [nextOccurrence, ...tasks];
  }

  return {
    db: { ...db, tasks },
    task: completedTask,
    nextOccurrence,
  };
}

export function deleteTaskInDb(
  db: TodoDatabase,
  taskId: string
): { db: TodoDatabase; deleted: TodoTask } {
  const target = db.tasks.find((t) => t.id === taskId);
  if (!target) {
    throw new Error(`未找到任务: ${taskId}`);
  }
  const retentionDays =
    typeof db.settings.trashRetentionDays === 'number' ? db.settings.trashRetentionDays : 30;
  const listName = db.lists.find((l) => l.id === target.listId)?.displayName || '任务';
  const currentTrash = Array.isArray(db.trash) ? db.trash : [];
  const nextTrash: TrashedTask[] =
    retentionDays > 0
      ? [
          {
            ...target,
            deletedAt: new Date().toISOString(),
            originalListName: listName,
          },
          ...currentTrash.filter((t) => t.id !== target.id),
        ]
      : currentTrash;

  return {
    db: {
      ...db,
      tasks: db.tasks.filter((t) => t.id !== taskId),
      trash: nextTrash,
    },
    deleted: target,
  };
}

export function purgeExpiredTrashInDb(
  db: TodoDatabase,
  nowMs = Date.now()
): { db: TodoDatabase; purgedTasks: TrashedTask[]; purgedAttachments: TaskAttachment[] } {
  const currentTrash = Array.isArray(db.trash) ? db.trash : [];
  if (currentTrash.length === 0) {
    return { db, purgedTasks: [], purgedAttachments: [] };
  }
  const retentionDays =
    typeof db.settings.trashRetentionDays === 'number' ? db.settings.trashRetentionDays : 30;
  const maxAgeMs = Math.max(0, retentionDays) * 24 * 60 * 60 * 1000;

  const kept: TrashedTask[] = [];
  const purgedTasks: TrashedTask[] = [];
  const purgedAttachments: TaskAttachment[] = [];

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
    purgedAttachments,
  };
}

export function createListInDb(
  db: TodoDatabase,
  input: { displayName: string; emoji?: string; groupId?: string | null; themeId?: ListThemeId }
): { db: TodoDatabase; list: TodoList } {
  const name = (input.displayName || '').trim();
  if (!name) throw new Error('列表名称不能为空');
  const list: TodoList = {
    id: uid('list'),
    displayName: name,
    emoji: input.emoji,
    groupId: input.groupId ?? null,
    themeId: input.themeId ?? 'blue',
    showCompleted: true,
    sortBy: 'manual',
    sortDir: 'asc',
    order: Date.now(),
    createdDateTime: new Date().toISOString(),
  };
  return {
    db: { ...db, lists: [...db.lists, list] },
    list,
  };
}
