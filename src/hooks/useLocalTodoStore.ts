import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppSettings,
  CategoryColor,
  ChecklistItem,
  ListGroup,
  ListThemeId,
  RecurrencePattern,
  SmartListId,
  SortField,
  TaskAttachment,
  TodoDatabase,
  TodoList,
  TodoTask,
  TrashedTask,
  ViewPrefs,
} from '../types/todo';
import {
  computeNextDueDate,
  createInitialDatabase,
  getTodayStr,
  playCompletionSound,
  uid,
} from '../utils/helpers';

const LOCAL_STORAGE_KEY = 'ms_todo_local_db_v1';

// localStorage is only a cache; on mobile the WebView quota may be exceeded by
// a large imported database, so never let a cache write break the save flow.
function cacheSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota / unavailable storage
  }
}

export type SaveStatus = 'loading' | 'saved' | 'saving' | 'offline-browser';

export interface UndoEntry {
  message: string;
  snapshot: TodoDatabase;
}

/** 把 Microsoft To Do 的清单项转成本地子任务（幂等：已转换的跳过）。 */
function convertChecklistToSubtasks(db: TodoDatabase): TodoDatabase {
  const tasks = db.tasks || [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let order = Math.max(0, ...tasks.map((t) => Number(t.order) || 0)) + 1;
  const nowIso = new Date().toISOString();
  for (const parent of [...tasks]) {
    const items = parent.checklistItems || [];
    if (!items.length) continue;
    items.forEach((item, idx) => {
      if (item.convertedTaskId && byId.has(item.convertedTaskId)) return;
      const childId = 'task_step_' + String(item.id || '').replace(/^step_/, '') + '_' + idx;
      if (byId.has(childId)) {
        item.convertedTaskId = childId;
        return;
      }
      const child = {
        ...parent,
        id: childId,
        title: item.displayName || '(无标题)',
        status: item.isChecked ? ('completed' as const) : ('notStarted' as const),
        dueDate: parent.dueDate || null,
        reminderDateTime: null,
        completedDateTime: item.isChecked ? parent.completedDateTime || nowIso : null,
        createdDateTime: item.createdDateTime || nowIso,
        body: '',
        progress: item.isChecked ? 100 : 0,
        order: order++,
        dependsOn: [parent.id],
        checklistItems: [],
        attachments: [],
      };
      tasks.push(child as (typeof tasks)[number]);
      byId.set(childId, child as (typeof tasks)[number]);
      item.convertedTaskId = childId;
    });
  }
  return { ...db, tasks };
}

function normalizeDatabase(raw: Partial<TodoDatabase>): TodoDatabase {
  const base = createInitialDatabase();
  return {
    ...base,
    ...raw,
    lists: Array.isArray(raw.lists) ? raw.lists : base.lists,
    groups: Array.isArray(raw.groups) ? raw.groups : base.groups,
    tasks: Array.isArray(raw.tasks) ? raw.tasks : base.tasks,
    trash: Array.isArray(raw.trash) ? raw.trash : [],
    settings: { ...base.settings, ...(raw.settings || {}) },
    smartListPrefs: {
      ...base.smartListPrefs,
      ...(raw.smartListPrefs || {}),
    },
  };
}

export function useLocalTodoStore() {
  const [db, setDb] = useState<TodoDatabase>(() => createInitialDatabase());
  const [ready, setReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('loading');
  const [dbPath, setDbPath] = useState<string>('');
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const skipNextSaveRef = useRef(true);
  const clientIdRef = useRef<string>(uid('client'));

  // Subscribe to SSE updates from AI Agent API / CLI / other windows
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/events');
      es.addEventListener('db-updated', async (ev: MessageEvent) => {
        try {
          const info = JSON.parse(ev.data) as { sourceClientId?: string | null };
          if (info.sourceClientId && info.sourceClientId === clientIdRef.current) {
            return;
          }
          const res = await fetch('/api/db');
          if (!res.ok) return;
          const json = await res.json();
          if (json.dbPath) setDbPath(json.dbPath);
          if (json.exists && json.data) {
            const normalized = normalizeDatabase(json.data);
            skipNextSaveRef.current = true;
            setDb(normalized);
            cacheSet(LOCAL_STORAGE_KEY, normalized);
            setSaveStatus('saved');
          }
        } catch {
          // ignore transient sync error
        }
      });
    } catch {
      // ignore if EventSource unavailable
    }
    return () => {
      es?.close();
    };
  }, []);

  // Load initial data from local server disk DB, fallback to localStorage
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/db');
        if (!res.ok) throw new Error('HTTP error');
        const json = await res.json();
        if (cancelled) return;
        if (json.dbPath) setDbPath(json.dbPath);

        if (json.exists && json.data) {
          const normalized = normalizeDatabase(json.data);
          skipNextSaveRef.current = true;
          setDb(normalized);
          cacheSet(LOCAL_STORAGE_KEY, normalized);
          setSaveStatus('saved');
        } else {
          // Check if localStorage has data to migrate
          const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
          const initial = cached ? normalizeDatabase(JSON.parse(cached)) : createInitialDatabase();
          skipNextSaveRef.current = true;
          setDb(initial);
          await fetch('/api/db', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(initial),
          });
          setSaveStatus('saved');
        }
      } catch {
        if (cancelled) return;
        const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (cached) {
          skipNextSaveRef.current = true;
          setDb(normalizeDatabase(JSON.parse(cached)));
        }
        setSaveStatus('offline-browser');
      } finally {
        if (!cancelled) setReady(true);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced auto-save to disk & localStorage
  useEffect(() => {
    if (!ready) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    const updated = { ...db, lastUpdated: new Date().toISOString() };
    cacheSet(LOCAL_STORAGE_KEY, updated);
    setSaveStatus((prev) => (prev === 'offline-browser' ? 'offline-browser' : 'saving'));

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/db', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-Client-Id': clientIdRef.current,
          },
          body: JSON.stringify(updated),
        });
        if (res.ok) {
          setSaveStatus('saved');
        } else {
          setSaveStatus('offline-browser');
        }
      } catch {
        setSaveStatus('offline-browser');
      }
    }, 220);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [db, ready]);

  const showUndo = useCallback((message: string, snapshot: TodoDatabase) => {
    setUndoEntry({ message, snapshot });
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoEntry(null);
    }, 5500);
  }, []);

  const performUndo = useCallback(() => {
    if (!undoEntry) return;
    setDb(undoEntry.snapshot);
    setUndoEntry(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  }, [undoEntry]);

  const dismissUndo = useCallback(() => {
    setUndoEntry(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  }, []);

  // --- Task Actions ---
  const addTask = useCallback(
    (params: {
      title: string;
      listId: string;
      myDay?: boolean;
      important?: boolean;
      dueDate?: string | null;
      reminderDateTime?: string | null;
      recurrence?: RecurrencePattern | null;
      attachments?: TaskAttachment[];
    }): TodoTask | null => {
      const trimmed = params.title.trim();
      if (!trimmed) return null;
      const nowIso = new Date().toISOString();
      const today = getTodayStr();
      let createdTask: TodoTask | null = null;

      setDb((prev) => {
        const minOrder = prev.tasks.reduce((m, t) => Math.min(m, t.order), 0);
        const maxOrder = prev.tasks.reduce((m, t) => Math.max(m, t.order), 0);
        createdTask = {
          id: uid('task'),
          listId: params.listId,
          title: trimmed,
          status: 'notStarted',
          importance: params.important ? 'high' : 'normal',
          myDayDate: params.myDay ? today : null,
          dueDate: params.dueDate ?? null,
          reminderDateTime: params.reminderDateTime ?? null,
          recurrence: params.recurrence ?? null,
          categories: [],
          body: '',
          bodyLastModifiedDateTime: null,
          checklistItems: [],
          attachments: Array.isArray(params.attachments) ? params.attachments : [],
          order: prev.settings.addNewTasksOnTop ? minOrder - 1 : maxOrder + 1,
          createdDateTime: nowIso,
          completedDateTime: null,
        };
        return {
          ...prev,
          tasks: prev.settings.addNewTasksOnTop
            ? [createdTask, ...prev.tasks]
            : [...prev.tasks, createdTask],
        };
      });
      return createdTask;
    },
    []
  );

  const updateTask = useCallback((taskId: string, patch: Partial<TodoTask>) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const next: TodoTask = { ...t, ...patch };
        if (patch.body !== undefined && patch.body !== t.body) {
          next.bodyLastModifiedDateTime = new Date().toISOString();
        }
        // Progress and completion stay in sync (100% ⇄ completed).
        if (patch.progress !== undefined) {
          const progress = Math.max(0, Math.min(100, Number(patch.progress) || 0));
          next.progress = progress;
          if (progress >= 100 && t.status !== 'completed') {
            next.status = 'completed';
            next.completedDateTime = new Date().toISOString();
          } else if (progress < 100 && t.status === 'completed') {
            next.status = 'notStarted';
            next.completedDateTime = null;
          }
        }
        if (patch.status !== undefined) {
          if (patch.status === 'completed') {
            next.progress = 100;
          } else if (patch.status === 'notStarted' && (t.progress ?? 0) >= 100) {
            next.progress = 75;
          }
        }
        return next;
      }),
    }));
  }, []);

  const toggleTaskComplete = useCallback((taskId: string) => {
    let playSound = false;
    setDb((prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      if (!target) return prev;
      const completing = target.status !== 'completed';
      if (completing && prev.settings.completionSound) {
        playSound = true;
      }

      const nowIso = new Date().toISOString();
      const updatedTasks = prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: completing ? ('completed' as const) : ('notStarted' as const),
              completedDateTime: completing ? nowIso : null,
              // Completing a task fills the progress bar; reopening drops it back a step.
              progress: completing ? 100 : (t.progress ?? 0) >= 100 ? 75 : t.progress,
            }
          : t
      );

      // If completing a recurring task, automatically spawn the next occurrence like MS To Do!
      if (completing && target.recurrence) {
        const nextDue = computeNextDueDate(target.dueDate, target.recurrence);
        const minOrder = updatedTasks.reduce((m, t) => Math.min(m, t.order), 0);
        const nextTask: TodoTask = {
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
        return {
          ...prev,
          tasks: [nextTask, ...updatedTasks],
        };
      }

      return { ...prev, tasks: updatedTasks };
    });

    if (playSound) {
      playCompletionSound();
    }
  }, []);

  const toggleTaskImportant = useCallback((taskId: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, importance: t.importance === 'high' ? 'normal' : 'high' }
          : t
      ),
    }));
  }, []);

  const toggleTaskMyDay = useCallback((taskId: string) => {
    const today = getTodayStr();
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, myDayDate: t.myDayDate === today ? null : today }
          : t
      ),
    }));
  }, []);

  const deleteTask = useCallback(
    (taskId: string) => {
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        if (!target) return prev;
        const retentionDays =
          typeof prev.settings.trashRetentionDays === 'number'
            ? prev.settings.trashRetentionDays
            : 30;
        const listName = prev.lists.find((l) => l.id === target.listId)?.displayName || '任务';
        const msg =
          retentionDays > 0
            ? `已移入回收站（${retentionDays} 天后自动清空）：${target.title}`
            : `已彻底删除任务“${target.title}”`;
        showUndo(msg, prev);
        const currentTrash = Array.isArray(prev.trash) ? prev.trash : [];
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
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== taskId),
          trash: nextTrash,
        };
      });
    },
    [showUndo]
  );

  const duplicateTask = useCallback((taskId: string, targetListId?: string) => {
    setDb((prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      if (!target) return prev;
      const nowIso = new Date().toISOString();
      const copy: TodoTask = {
        ...target,
        id: uid('task'),
        listId: targetListId || target.listId,
        title: targetListId ? target.title : `${target.title} (副本)`,
        status: 'notStarted',
        completedDateTime: null,
        createdDateTime: nowIso,
        checklistItems: target.checklistItems.map((c) => ({ ...c, id: uid('step') })),
        attachments: [...target.attachments],
      };
      return {
        ...prev,
        tasks: [copy, ...prev.tasks],
      };
    });
  }, []);

  const moveTaskToList = useCallback((taskId: string, targetListId: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, listId: targetListId } : t)),
    }));
  }, []);

  const reorderTasks = useCallback((draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    setDb((prev) => {
      const list = [...prev.tasks];
      const fromIdx = list.findIndex((t) => t.id === draggedId);
      const toIdx = list.findIndex((t) => t.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      const reindexed = list.map((t, idx) => ({ ...t, order: idx }));
      return { ...prev, tasks: reindexed };
    });
  }, []);

  // --- Checklist Step Actions ---
  const addChecklistStep = useCallback((taskId: string, displayName: string) => {
    const trimmed = displayName.trim();
    if (!trimmed) return;
    const step: ChecklistItem = {
      id: uid('step'),
      displayName: trimmed,
      isChecked: false,
      createdDateTime: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, checklistItems: [...t.checklistItems, step] } : t
      ),
    }));
  }, []);

  const toggleChecklistStep = useCallback((taskId: string, stepId: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              checklistItems: t.checklistItems.map((s) =>
                s.id === stepId ? { ...s, isChecked: !s.isChecked } : s
              ),
            }
          : t
      ),
    }));
  }, []);

  const updateChecklistStep = useCallback((taskId: string, stepId: string, displayName: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              checklistItems: t.checklistItems.map((s) =>
                s.id === stepId ? { ...s, displayName } : s
              ),
            }
          : t
      ),
    }));
  }, []);

  const deleteChecklistStep = useCallback((taskId: string, stepId: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, checklistItems: t.checklistItems.filter((s) => s.id !== stepId) }
          : t
      ),
    }));
  }, []);

  const reorderSteps = useCallback((taskId: string, draggedStepId: string, targetStepId: string) => {
    if (draggedStepId === targetStepId) return;
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const list = [...t.checklistItems];
        const from = list.findIndex((s) => s.id === draggedStepId);
        const to = list.findIndex((s) => s.id === targetStepId);
        if (from === -1 || to === -1) return t;
        const [moved] = list.splice(from, 1);
        list.splice(to, 0, moved);
        return { ...t, checklistItems: list };
      }),
    }));
  }, []);

  const promoteStepToTask = useCallback((taskId: string, stepId: string) => {
    setDb((prev) => {
      const parent = prev.tasks.find((t) => t.id === taskId);
      if (!parent) return prev;
      const step = parent.checklistItems.find((s) => s.id === stepId);
      if (!step) return prev;
      const nowIso = new Date().toISOString();
      const newTask: TodoTask = {
        id: uid('task'),
        listId: parent.listId,
        title: step.displayName,
        status: step.isChecked ? 'completed' : 'notStarted',
        importance: 'normal',
        myDayDate: parent.myDayDate,
        dueDate: null,
        reminderDateTime: null,
        recurrence: null,
        categories: [],
        body: '',
        bodyLastModifiedDateTime: null,
        checklistItems: [],
        attachments: [],
        order: prev.tasks.reduce((m, t) => Math.min(m, t.order), 0) - 1,
        createdDateTime: nowIso,
        completedDateTime: step.isChecked ? nowIso : null,
      };
      return {
        ...prev,
        tasks: [
          newTask,
          ...prev.tasks.map((t) =>
            t.id === taskId
              ? { ...t, checklistItems: t.checklistItems.filter((s) => s.id !== stepId) }
              : t
          ),
        ],
      };
    });
  }, []);

  // --- Categories & Attachments ---
  const toggleTaskCategory = useCallback((taskId: string, color: CategoryColor) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const exists = t.categories.includes(color);
        return {
          ...t,
          categories: exists ? t.categories.filter((c) => c !== color) : [...t.categories, color],
        };
      }),
    }));
  }, []);

  const addAttachmentToTask = useCallback((taskId: string, att: TaskAttachment) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, attachments: [...t.attachments, att] } : t
      ),
    }));
  }, []);

  const applyAttachmentUpload = useCallback(
    (taskId: string, added: TaskAttachment[], updatedExisting?: TaskAttachment[]) => {
      setDb((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const baseList = updatedExisting && updatedExisting.length > 0 ? updatedExisting : t.attachments;
          return {
            ...t,
            attachments: [...baseList, ...added],
          };
        }),
      }));
    },
    []
  );

  const removeAttachmentFromTask = useCallback(async (taskId: string, att: TaskAttachment) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, attachments: t.attachments.filter((a) => a.id !== att.id) }
          : t
      ),
    }));
    if (att.storedName) {
      fetch(`/api/attachments-file?path=${encodeURIComponent(att.storedName)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  }, []);

  // --- List & Group Actions ---
  const createList = useCallback((displayName: string, groupId: string | null = null, emoji?: string): TodoList | null => {
    const trimmed = displayName.trim();
    if (!trimmed) return null;
    const newList: TodoList = {
      id: uid('list'),
      displayName: trimmed,
      emoji,
      groupId,
      themeId: 'blue',
      showCompleted: true,
      sortBy: 'manual',
      sortDir: 'asc',
      order: Date.now(),
      createdDateTime: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      lists: [...prev.lists, newList],
    }));
    return newList;
  }, []);

  const updateList = useCallback((listId: string, patch: Partial<TodoList>) => {
    setDb((prev) => ({
      ...prev,
      lists: prev.lists.map((l) => (l.id === listId ? { ...l, ...patch } : l)),
    }));
  }, []);

  const deleteList = useCallback(
    (listId: string) => {
      setDb((prev) => {
        const target = prev.lists.find((l) => l.id === listId);
        if (!target || target.isDefault) return prev;
        showUndo(`已删除列表“${target.displayName}”`, prev);
        const retentionDays =
          typeof prev.settings.trashRetentionDays === 'number'
            ? prev.settings.trashRetentionDays
            : 30;
        const nowIso = new Date().toISOString();
        const removedTasks = prev.tasks.filter((t) => t.listId === listId);
        const currentTrash = Array.isArray(prev.trash) ? prev.trash : [];
        const trashedToAdd: TrashedTask[] =
          retentionDays > 0
            ? removedTasks.map((t) => ({
                ...t,
                deletedAt: nowIso,
                originalListName: target.displayName,
              }))
            : [];
        return {
          ...prev,
          lists: prev.lists.filter((l) => l.id !== listId),
          tasks: prev.tasks.filter((t) => t.listId !== listId),
          trash: [...trashedToAdd, ...currentTrash],
        };
      });
    },
    [showUndo]
  );

  const duplicateList = useCallback((listId: string) => {
    setDb((prev) => {
      const src = prev.lists.find((l) => l.id === listId);
      if (!src) return prev;
      const newListId = uid('list');
      const nowIso = new Date().toISOString();
      const newList: TodoList = {
        ...src,
        id: newListId,
        isDefault: false,
        displayName: `${src.displayName} (副本)`,
        order: Date.now(),
        createdDateTime: nowIso,
      };
      const copiedTasks = prev.tasks
        .filter((t) => t.listId === listId)
        .map((t) => ({
          ...t,
          id: uid('task'),
          listId: newListId,
          createdDateTime: nowIso,
          checklistItems: t.checklistItems.map((c) => ({ ...c, id: uid('step') })),
        }));
      return {
        ...prev,
        lists: [...prev.lists, newList],
        tasks: [...prev.tasks, ...copiedTasks],
      };
    });
  }, []);

  const createGroup = useCallback((displayName: string): ListGroup | null => {
    const trimmed = displayName.trim();
    if (!trimmed) return null;
    const newGroup: ListGroup = {
      id: uid('group'),
      displayName: trimmed,
      isExpanded: true,
      order: Date.now(),
    };
    setDb((prev) => ({
      ...prev,
      groups: [...prev.groups, newGroup],
    }));
    return newGroup;
  }, []);

  const updateGroup = useCallback((groupId: string, patch: Partial<ListGroup>) => {
    setDb((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
    }));
  }, []);

  const deleteGroup = useCallback((groupId: string) => {
    setDb((prev) => ({
      ...prev,
      groups: prev.groups.filter((g) => g.id !== groupId),
      lists: prev.lists.map((l) => (l.groupId === groupId ? { ...l, groupId: null } : l)),
    }));
  }, []);

  const reorderGroup = useCallback((groupId: string, direction: 'up' | 'down') => {
    setDb((prev) => {
      const idx = prev.groups.findIndex((g) => g.id === groupId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.groups.length) return prev;
      const next = [...prev.groups];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return {
        ...prev,
        groups: next.map((g, i) => ({ ...g, order: i })),
      };
    });
  }, []);

  const deleteGroupWithLists = useCallback(
    (groupId: string) => {
      setDb((prev) => {
        const targetGroup = prev.groups.find((g) => g.id === groupId);
        if (!targetGroup) return prev;
        const removedLists = prev.lists.filter((l) => l.groupId === groupId && !l.isDefault);
        const removedListMap = new Map(removedLists.map((l) => [l.id, l.displayName]));
        showUndo(`已删除任务组“${targetGroup.displayName}”`, prev);
        const retentionDays =
          typeof prev.settings.trashRetentionDays === 'number'
            ? prev.settings.trashRetentionDays
            : 30;
        const nowIso = new Date().toISOString();
        const removedTasks = prev.tasks.filter((t) => removedListMap.has(t.listId));
        const currentTrash = Array.isArray(prev.trash) ? prev.trash : [];
        const trashedToAdd: TrashedTask[] =
          retentionDays > 0
            ? removedTasks.map((t) => ({
                ...t,
                deletedAt: nowIso,
                originalListName: removedListMap.get(t.listId) || targetGroup.displayName,
              }))
            : [];
        return {
          ...prev,
          groups: prev.groups.filter((g) => g.id !== groupId),
          lists: prev.lists.filter((l) => !removedListMap.has(l.id)),
          tasks: prev.tasks.filter((t) => !removedListMap.has(t.listId)),
          trash: [...trashedToAdd, ...currentTrash],
        };
      });
    },
    [showUndo]
  );

  const reorderLists = useCallback((draggedListId: string, targetListId: string) => {
    if (draggedListId === targetListId) return;
    setDb((prev) => {
      const dragged = prev.lists.find((l) => l.id === draggedListId);
      const target = prev.lists.find((l) => l.id === targetListId);
      if (!dragged || !target || dragged.isDefault || target.isDefault) return prev;
      const list = [...prev.lists];
      const fromIdx = list.findIndex((l) => l.id === draggedListId);
      const toIdx = list.findIndex((l) => l.id === targetListId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = list.splice(fromIdx, 1);
      moved.groupId = target.groupId;
      list.splice(toIdx, 0, moved);
      return {
        ...prev,
        lists: list.map((l, idx) => ({ ...l, order: idx })),
      };
    });
  }, []);

  const bulkToggleComplete = useCallback((taskIds: string[], completed: boolean) => {
    if (taskIds.length === 0) return;
    const setIds = new Set(taskIds);
    const nowIso = new Date().toISOString();
    let playSound = false;
    setDb((prev) => {
      if (completed && prev.settings.completionSound) playSound = true;
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          setIds.has(t.id)
            ? {
                ...t,
                status: completed ? 'completed' : 'notStarted',
                completedDateTime: completed ? nowIso : null,
              }
            : t
        ),
      };
    });
    if (playSound) playCompletionSound();
  }, []);

  const bulkToggleMyDay = useCallback((taskIds: string[], inMyDay: boolean) => {
    if (taskIds.length === 0) return;
    const setIds = new Set(taskIds);
    const today = getTodayStr();
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        setIds.has(t.id) ? { ...t, myDayDate: inMyDay ? today : null } : t
      ),
    }));
  }, []);

  const bulkToggleImportant = useCallback((taskIds: string[], important: boolean) => {
    if (taskIds.length === 0) return;
    const setIds = new Set(taskIds);
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        setIds.has(t.id) ? { ...t, importance: important ? 'high' : 'normal' } : t
      ),
    }));
  }, []);

  const bulkSetDueDate = useCallback((taskIds: string[], dueDate: string | null) => {
    if (taskIds.length === 0) return;
    const setIds = new Set(taskIds);
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (setIds.has(t.id) ? { ...t, dueDate } : t)),
    }));
  }, []);

  const bulkMoveToList = useCallback((taskIds: string[], targetListId: string) => {
    if (taskIds.length === 0) return;
    const setIds = new Set(taskIds);
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        setIds.has(t.id) ? { ...t, listId: targetListId } : t
      ),
    }));
  }, []);

  const bulkDeleteTasks = useCallback(
    (taskIds: string[]) => {
      if (taskIds.length === 0) return;
      const setIds = new Set(taskIds);
      setDb((prev) => {
        const retentionDays =
          typeof prev.settings.trashRetentionDays === 'number'
            ? prev.settings.trashRetentionDays
            : 30;
        const listNameMap = new Map(prev.lists.map((l) => [l.id, l.displayName]));
        const nowIso = new Date().toISOString();
        const deletedList = prev.tasks.filter((t) => setIds.has(t.id));
        const currentTrash = Array.isArray(prev.trash) ? prev.trash : [];
        const trashedToAdd: TrashedTask[] =
          retentionDays > 0
            ? deletedList.map((t) => ({
                ...t,
                deletedAt: nowIso,
                originalListName: listNameMap.get(t.listId) || '任务',
              }))
            : [];
        showUndo(
          retentionDays > 0
            ? `已将选中的 ${taskIds.length} 条任务移入回收站`
            : `已彻底删除选中的 ${taskIds.length} 条任务`,
          prev
        );
        return {
          ...prev,
          tasks: prev.tasks.filter((t) => !setIds.has(t.id)),
          trash: [...trashedToAdd, ...currentTrash.filter((t) => !setIds.has(t.id))],
        };
      });
    },
    [showUndo]
  );

  const restoreFromTrash = useCallback((taskIds: string[]) => {
    if (taskIds.length === 0) return;
    const setIds = new Set(taskIds);
    setDb((prev) => {
      const currentTrash = Array.isArray(prev.trash) ? prev.trash : [];
      const defaultListId = (prev.lists.find((l) => l.isDefault) || prev.lists[0])?.id;
      const existingListIds = new Set(prev.lists.map((l) => l.id));
      const toRestore: TodoTask[] = [];
      const remainingTrash: TrashedTask[] = [];

      for (const item of currentTrash) {
        if (setIds.has(item.id)) {
          const { deletedAt: _d, originalListName: _o, ...plain } = item;
          toRestore.push({
            ...plain,
            listId: existingListIds.has(plain.listId) ? plain.listId : defaultListId || plain.listId,
          });
        } else {
          remainingTrash.push(item);
        }
      }

      return {
        ...prev,
        tasks: [...toRestore, ...prev.tasks],
        trash: remainingTrash,
      };
    });
  }, []);

  const permanentlyDeleteFromTrash = useCallback((taskIds: string[]) => {
    if (taskIds.length === 0) return;
    const setIds = new Set(taskIds);
    setDb((prev) => ({
      ...prev,
      trash: (prev.trash || []).filter((t) => !setIds.has(t.id)),
    }));
  }, []);

  const emptyTrash = useCallback(() => {
    setDb((prev) => ({
      ...prev,
      trash: [],
    }));
  }, []);

  const updateSmartListPrefs = useCallback(
    (smartId: SmartListId, patch: Partial<ViewPrefs>) => {
      setDb((prev) => ({
        ...prev,
        smartListPrefs: {
          ...prev.smartListPrefs,
          [smartId]: { ...prev.smartListPrefs[smartId], ...patch },
        },
      }));
    },
    []
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setDb((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const importDatabase = useCallback((imported: TodoDatabase) => {
    if (!imported || !Array.isArray(imported.lists) || !Array.isArray(imported.tasks)) {
      throw new Error('无效的备份文件格式');
    }
    setDb({
      ...createInitialDatabase(),
      ...imported,
      lastUpdated: new Date().toISOString(),
    });
  }, []);

  const resetDatabase = useCallback(() => {
    setDb(createInitialDatabase());
  }, []);

  return {
    db,
    ready,
    saveStatus,
    dbPath,
    undoEntry,
    refreshFromServer: async () => {
      try {
        const res = await fetch('/api/db');
        if (!res.ok) return;
        const json = await res.json();
        if (json.dbPath) setDbPath(json.dbPath);
        if (json.exists && json.data) {
          const normalized = normalizeDatabase(json.data);
          skipNextSaveRef.current = true;
          setDb(normalized);
          cacheSet(LOCAL_STORAGE_KEY, normalized);
          setSaveStatus('saved');
        }
      } catch {
        // ignore
      }
    },
    performUndo,
    dismissUndo,
    addTask,
    updateTask,
    toggleTaskComplete,
    toggleTaskImportant,
    toggleTaskMyDay,
    deleteTask,
    duplicateTask,
    moveTaskToList,
    reorderTasks,
    addChecklistStep,
    toggleChecklistStep,
    updateChecklistStep,
    deleteChecklistStep,
    reorderSteps,
    promoteStepToTask,
    toggleTaskCategory,
    addAttachmentToTask,
    applyAttachmentUpload,
    removeAttachmentFromTask,
    createList,
    updateList,
    deleteList,
    duplicateList,
    reorderLists,
    bulkToggleComplete,
    bulkToggleMyDay,
    bulkToggleImportant,
    bulkSetDueDate,
    bulkMoveToList,
    bulkDeleteTasks,
    restoreFromTrash,
    permanentlyDeleteFromTrash,
    emptyTrash,
    createGroup,
    updateGroup,
    deleteGroup,
    reorderGroup,
    deleteGroupWithLists,
    updateSmartListPrefs,
    updateSettings,
    importDatabase,
    resetDatabase,
  };
}
