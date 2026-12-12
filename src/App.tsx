import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Clock, RotateCcw, X } from 'lucide-react';
import { AgentWorkspace } from './components/AgentWorkspace';
import { CalendarView } from './components/CalendarView';
import { ContextMenu, ContextMenuState } from './components/ContextMenu';
import { matchesShortcut, resolveShortcuts } from './utils/shortcuts';
import { MainWorkspace } from './components/MainWorkspace';
import {
  AttachmentPreviewModal,
  ConfirmModal,
  ListEmojiModal,
  NoteEditorModal,
  RenameListModal,
  SettingsModal,
  SettingsTab,
} from './components/Modals';
import { MyDaySuggestionsDrawer } from './components/MyDaySuggestionsDrawer';
import { ActiveView, Sidebar } from './components/Sidebar';
import { TagsView } from './components/TagsView';
import { TaskDetailPanel } from './components/TaskDetailPanel';
import { TaskHistoryModal } from './components/TaskHistoryModal';
import { DependencyGraphModal } from './components/DependencyGraphModal';
import { wouldCreateCycle, indexTasks, isBlocked } from './utils/dependencies';
import { TopBar } from './components/TopBar';
import { useAgentChat } from './hooks/useAgentChat';
import { useLocalTodoStore } from './hooks/useLocalTodoStore';
import { useReminderNotifier } from './hooks/useReminderNotifier';
import { ListGroup, SmartListId, TaskAttachment, TodoDatabase, TodoList, TodoTask } from './types/todo';
import { computeNextSelection, getTodayStr } from './utils/helpers';
import { saveTextFile } from './utils/desktop';
import { collectTags } from './utils/tags';
import { prefetchTagSuggestions } from './hooks/useTagAssist';
import {
  buildMyDaySuggestionPrompt,
  parseAiSuggestionLines,
  type AiSuggestionItem,
} from './utils/aiSuggestions';
import { LIST_THEMES } from './utils/themes';

const LAST_VIEW_KEY = 'local-todo-app:last-view';

function readLastView(): ActiveView {
  try {
    const saved = localStorage.getItem(LAST_VIEW_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as ActiveView;
      if (parsed && typeof parsed.type === 'string' && parsed.type !== 'search') {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return { type: 'smart', id: 'myDay' };
}

/** 主列表的滚动容器（虚拟滚动时内容高度 > 可视高度）。 */
function findListScroller(): HTMLElement | null {
  const row = document.querySelector('.task-row[data-task-id]');
  let el: HTMLElement | null = row ? (row.parentElement as HTMLElement | null) : null;
  while (el && el !== document.body) {
    if (el.scrollHeight > el.clientHeight + 8) return el;
    el = el.parentElement;
  }
  return null;
}

/** 虚拟滚动列表：逐屏滚动并重试查找目标行，找到后居中显示。 */
function scrollMainListToTask(taskId: string) {
  const selector = `.task-row[data-task-id="${taskId}"]`;
  let steps = 0;
  let direction = 1;
  const tick = () => {
    steps += 1;
    const row = document.querySelector(selector) as HTMLElement | null;
    const box = findListScroller();
    if (row && box) {
      const rr = row.getBoundingClientRect();
      const br = box.getBoundingClientRect();
      const target =
        box.scrollTop + (rr.top - br.top) - box.clientHeight / 2 + row.clientHeight / 2;
      box.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
      return;
    }
    if (box) {
      const before = box.scrollTop;
      box.scrollTop = before + box.clientHeight * 0.75 * direction;
      if (box.scrollTop === before) {
        direction = -direction;
        box.scrollTop = direction > 0 ? 0 : box.scrollHeight;
      }
    }
    if (steps < 60) window.setTimeout(tick, 120);
  };
  window.setTimeout(tick, 100);
}

export function App() {
  const store = useLocalTodoStore();
  const { db } = store;
  const allTags = useMemo(() => collectTags(db.tasks), [db.tasks]);

  const [activeView, setActiveView] = useState<ActiveView>(readLastView);
  const [previousView, setPreviousView] = useState<ActiveView>({ type: 'smart', id: 'myDay' });

  // Persist the current view so the app reopens on the same page next launch.
  useEffect(() => {
    if (activeView.type === 'search') return;
    try {
      localStorage.setItem(LAST_VIEW_KEY, JSON.stringify(activeView));
    } catch {
      // ignore
    }
  }, [activeView]);

  // If a restored list view points at a list that no longer exists, fall back.
  useEffect(() => {
    if (!store.ready) return;
    if (activeView.type === 'list' && !db.lists.some((l) => l.id === activeView.id)) {
      setActiveView({ type: 'smart', id: 'myDay' });
    }
  }, [store.ready, db.lists, activeView]);

  // Settings → 界面动画与微动效：toggle a root class that neutralises all animations.
  useEffect(() => {
    const root = document.documentElement;
    if (db.settings.animationsEnabled === false) {
      root.classList.add('no-anim');
    } else {
      root.classList.remove('no-anim');
    }
    return () => root.classList.remove('no-anim');
  }, [db.settings.animationsEnabled]);

  const [searchQuery, setSearchQuery] = useState('');
  const [focusNonce, setFocusNonce] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [miniMode, setMiniMode] = useState(false);
  const [miniSearchOpen, setMiniSearchOpen] = useState(false);
  // Day tick: bumping it re-renders day-dependent views (overdue / today / tomorrow).
  const [, setDayTick] = useState(0);
  const dayRef = useRef(getTodayStr());
  // Effective keyboard shortcuts (defaults + user overrides).
  const shortcuts = useMemo(() => resolveShortcuts(db.settings.shortcuts), [db.settings.shortcuts]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  // 任务级快照「任务历史」：关闭详情面板或切换任务时，若内容有变化自动存一份。
  const [taskHistoryId, setTaskHistoryId] = useState<string | null>(null);
  const [graphOpen, setGraphOpen] = useState(false);
  const prevSelectedIdRef = useRef<string | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [visibleOrderIds, setVisibleOrderIds] = useState<string[]>([]);
  const selectionAnchorIdRef = useRef<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [aiSuggestLoading, setAiSuggestLoading] = useState(false);
  const [aiSuggestText, setAiSuggestText] = useState('');
  const [aiSuggestItems, setAiSuggestItems] = useState<AiSuggestionItem[]>([]);
  const [aiSuggestError, setAiSuggestError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [agentFocusedTaskId, setAgentFocusedTaskId] = useState<string | null>(null);
  const aiEnabled = db.settings.aiEnabled !== false;
  const agent = useAgentChat(store.refreshFromServer);

  useEffect(() => {
    if (!aiEnabled && activeView.type === 'agent') {
      setActiveView({ type: 'smart', id: 'myDay' });
    }
  }, [aiEnabled, activeView.type]);
  const openSettingsTab = (tab: SettingsTab = 'general') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [previewAttachment, setPreviewAttachment] = useState<TaskAttachment | null>(null);
  const [noteModalTaskId, setNoteModalTaskId] = useState<string | null>(null);
  const [noteModalOrigin, setNoteModalOrigin] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [emojiModalList, setEmojiModalList] = useState<TodoList | null>(null);
  const [renameModalList, setRenameModalList] = useState<TodoList | null>(null);
  const [renameModalGroup, setRenameModalGroup] = useState<ListGroup | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmText?: string;
    onConfirm: () => void;
  } | null>(null);
  const [appToast, setAppToast] = useState<string | null>(null);

  const showAppToast = (msg: string) => {
    setAppToast(msg);
    window.setTimeout(() => {
      setAppToast((cur) => (cur === msg ? null : cur));
    }, 3000);
  };

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const addInputRef = useRef<HTMLInputElement | null>(null);

  const { dueReminders, dismissReminder } = useReminderNotifier(
    db.tasks,
    db.settings.notificationsEnabled ?? true,
    db.settings.reminderSnooze ?? '1h'
  );

  const selectedTask = db.tasks.find((t) => t.id === selectedTaskId) || null;
  const noteModalTask = noteModalTaskId ? db.tasks.find((t) => t.id === noteModalTaskId) || null : null;
  const [closingTaskSnapshot, setClosingTaskSnapshot] = useState<TodoTask | null>(null);
  const activeDetailTask = selectedTask || closingTaskSnapshot;
  const detailOpen = Boolean(selectedTask) && activeView.type !== 'agent';
  const pendingAgentCount = agent.conversations.reduce(
    (sum, c) =>
      sum +
      c.messages.reduce(
        (mSum, m) => mSum + (m.actions?.filter((a) => a.status === 'pending').length || 0),
        0
      ),
    0
  );

  useEffect(() => {
    if (selectedTask) {
      setClosingTaskSnapshot(selectedTask);
      return;
    }
    const timer = window.setTimeout(() => setClosingTaskSnapshot(null), 260);
    return () => window.clearTimeout(timer);
  }, [selectedTask]);

  const suggestionsVisible =
    suggestionsOpen && activeView.type === 'smart' && activeView.id === 'myDay';
  const [suggestionsMounted, setSuggestionsMounted] = useState(suggestionsVisible);

  useEffect(() => {
    if (suggestionsVisible) {
      setSuggestionsMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setSuggestionsMounted(false), 260);
    return () => window.clearTimeout(timer);
  }, [suggestionsVisible]);

  const liveContextMenu: ContextMenuState =
    contextMenu?.kind === 'task'
      ? {
          ...contextMenu,
          task: db.tasks.find((t) => t.id === contextMenu.task.id) || contextMenu.task,
        }
      : contextMenu?.kind === 'list'
      ? {
          ...contextMenu,
          list: db.lists.find((l) => l.id === contextMenu.list.id) || contextMenu.list,
        }
      : contextMenu?.kind === 'step'
      ? (() => {
          const liveTask = db.tasks.find((t) => t.id === contextMenu.task.id) || contextMenu.task;
          const liveStep = liveTask.checklistItems.find((s) => s.id === contextMenu.step.id) || contextMenu.step;
          return {
            ...contextMenu,
            task: liveTask,
            step: liveStep,
          };
        })()
      : contextMenu?.kind === 'group'
      ? {
          ...contextMenu,
          group: db.groups.find((g) => g.id === contextMenu.group.id) || contextMenu.group,
        }
      : null;

  // When several tasks are selected, task context-menu actions apply to the whole selection.
  const ctxTargetIds = (taskId: string): string[] =>
    selectedTaskIds.length > 1 && selectedTaskIds.includes(taskId) ? selectedTaskIds : [taskId];
  const findTaskById = (taskId: string) => db.tasks.find((t) => t.id === taskId);
  const ctxBulkCount =
    liveContextMenu?.kind === 'task' ? ctxTargetIds(liveContextMenu.task.id).length : 1;

  // Handle search navigation
  /** Create a task and warm its AI tag suggestions in the background. */
  const addTaskWithTagPrefetch = (params: Parameters<typeof store.addTask>[0]) => {
    const created = store.addTask(params);
    if (created) {
      void prefetchTagSuggestions(
        {
          title: created.title,
          body: created.body,
          listName: db.lists.find((l) => l.id === created.listId)?.displayName,
        },
        allTags
      );
    }
    return created;
  };

  /** Jump to a task: switch to its list and open the detail panel. */  const handleOpenTask = (taskId: string) => {
    const target = db.tasks.find((t) => t.id === taskId);
    if (!target) {
      showAppToast('该任务已不存在');
      return;
    }
    handleSelectView({ type: 'list', id: target.listId });
    setSelectedTaskId(taskId);
  };

  const handleSearchChange = (q: string) => {    setSearchQuery(q);
    if (q.trim()) {
      if (activeView.type !== 'search') {
        setPreviousView(activeView);
        setActiveView({ type: 'search' });
      }
    } else if (activeView.type === 'search') {
      setActiveView(previousView);
    }
  };

  // Listen to Electron tray / global shortcut quick-add event
  useEffect(() => {
    const onFocusNew = () => {
      addInputRef.current?.focus();
    };
    window.addEventListener('todo-focus-new-task', onFocusNew);
    return () => window.removeEventListener('todo-focus-new-task', onFocusNew);
  }, []);

  // Prevent browser/Electron default file navigation when dragging external files onto the app
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types || []).includes('Files');

    const onWindowDragOver = (e: DragEvent) => {
      if (hasFiles(e)) {
        const allowDrop = e.defaultPrevented;
        e.preventDefault();
        if (e.dataTransfer && !allowDrop) {
          e.dataTransfer.dropEffect = 'none';
        }
      }
    };
    const onWindowDrop = (e: DragEvent) => {
      if (hasFiles(e)) {
        e.preventDefault();
      }
    };

    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);
    return () => {
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
    };
  }, []);

  // Global keyboard shortcuts matching Microsoft To Do
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (matchesShortcut(e, shortcuts.search)) {
        e.preventDefault();
        // In the mini window the search box sits collapsed behind an icon.
        if (miniMode) setMiniSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
        return;
      }

      if (matchesShortcut(e, shortcuts.ai)) {
        if (!aiEnabled) return;
        e.preventDefault();
        handleSelectView(
          activeView.type === 'agent' ? previousView : { type: 'agent' }
        );
        return;
      }

      if (matchesShortcut(e, shortcuts.toggleMini)) {
        e.preventDefault();
        handleToggleMiniMode();
        return;
      }

      if (e.key === 'Escape') {
        if (confirmModal) {
          setConfirmModal(null);
        } else if (renameModalList) {
          setRenameModalList(null);
        } else if (emojiModalList) {
          setEmojiModalList(null);
        } else if (noteModalTaskId) {
          setNoteModalTaskId(null);
        } else if (previewAttachment) {
          setPreviewAttachment(null);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (contextMenu) {
          setContextMenu(null);
        } else if (selectedTaskIds.length > 0) {
          setSelectedTaskIds([]);
        } else if (selectedTaskId) {
          setSelectedTaskId(null);
        } else if (suggestionsOpen) {
          setSuggestionsOpen(false);
        } else if (searchQuery) {
          handleSearchChange('');
        }
        return;
      }

      if (isTyping) return;

      const inListWorkspace =
        activeView.type !== 'agent' &&
        !(activeView.type === 'smart' && activeView.id === 'calendar');
      if (!inListWorkspace) return;

      if (matchesShortcut(e, shortcuts.newTask) && activeView.type !== 'trash') {
        e.preventDefault();
        addInputRef.current?.focus();
        return;
      }

      if (matchesShortcut(e, shortcuts.selectAll) && visibleOrderIds.length > 0) {
        e.preventDefault();
        selectionAnchorIdRef.current = visibleOrderIds[0] || null;
        setSelectedTaskIds(visibleOrderIds);
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (visibleOrderIds.length === 0) return;
        e.preventDefault();
        const curId = selectionAnchorIdRef.current || selectedTaskId;
        const curIdx = curId ? visibleOrderIds.indexOf(curId) : -1;
        const nextIdx =
          e.key === 'ArrowDown'
            ? curIdx < visibleOrderIds.length - 1
              ? curIdx + 1
              : 0
            : curIdx > 0
            ? curIdx - 1
            : visibleOrderIds.length - 1;
        const nextId = visibleOrderIds[nextIdx];
        selectionAnchorIdRef.current = nextId;
        if (activeView.type === 'trash') {
          setSelectedTaskIds([nextId]);
        } else {
          setSelectedTaskId(nextId);
          setSelectedTaskIds([]);
        }
        return;
      }

      if (matchesShortcut(e, shortcuts.delete)) {
        if (activeView.type === 'trash') {
          if (selectedTaskIds.length > 0) {
            e.preventDefault();
            confirmPermanentDeleteTrash(selectedTaskIds);
          }
          return;
        }
        if (selectedTaskIds.length > 0) {
          e.preventDefault();
          handleBulkDeleteWithConfirm(selectedTaskIds);
          return;
        }
        if (selectedTaskId) {
          e.preventDefault();
          handleDeleteTaskWithConfirm(selectedTaskId);
          return;
        }
      }

      if (selectedTaskId && activeView.type !== 'trash') {
        if (matchesShortcut(e, shortcuts.complete)) {
          e.preventDefault();
          toggleCompleteGuarded(selectedTaskId);
          return;
        }
        if (matchesShortcut(e, shortcuts.myDay)) {
          e.preventDefault();
          store.toggleTaskMyDay(selectedTaskId);
          return;
        }
        if (matchesShortcut(e, shortcuts.important)) {
          e.preventDefault();
          store.toggleTaskImportant(selectedTaskId);
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Crossing midnight with the app left open: regroup (yesterday's leftovers become
  // overdue) and clear "My Day", matching Microsoft To Do.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const today = getTodayStr();
      if (today === dayRef.current) return;
      dayRef.current = today;
      const stale = db.tasks.filter((t) => t.myDayDate && t.myDayDate !== today);
      for (const task of stale) {
        store.updateTask(task.id, { myDayDate: null });
      }
      setDayTick((v) => v + 1);
      if (stale.length > 0) showAppToast('已进入新的一天，「我的一天」已清空');
    }, 30 * 1000);
    return () => window.clearInterval(timer);
  }, [db.tasks, store]);

  // Theme: `themeMode` wins; fall back to the legacy boolean `darkMode`.
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  );
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return;
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);
  const themeMode: 'light' | 'dark' | 'system' =
    db.settings.themeMode ?? (db.settings.darkMode ? 'dark' : 'light');
  const darkMode = themeMode === 'system' ? systemDark : themeMode === 'dark';

  // Sync dark mode class on <html> and Electron native titlebar overlay
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    const api = (window as unknown as { electronAPI?: { setDarkMode?: (d: boolean) => void } })
      .electronAPI;
    api?.setDarkMode?.(darkMode);
  }, [darkMode]);

  // Sync mini-window state to the Electron main process (resizes the window).
  useEffect(() => {
    const api = (window as unknown as { electronAPI?: { setMiniWindow?: (m: boolean) => void } })
      .electronAPI;
    api?.setMiniWindow?.(miniMode);
  }, [miniMode]);

  const handleSelectView = (view: ActiveView) => {
    setActiveView(view);
    setSelectedTaskIds([]);
    selectionAnchorIdRef.current = null;
    if (view.type !== 'search') {
      setSelectedTaskId(null);
      setSearchQuery('');
      setPreviousView(view);
    }
    if (!(view.type === 'smart' && view.id === 'myDay')) {
      setSuggestionsOpen(false);
    }
    // In the mini window the sidebar is an overlay drawer — close it after picking a list.
    if (miniMode) setSidebarOpen(false);
  };

  const handleToggleMiniMode = () => {
    const next = !miniMode;
    setMiniMode(next);
    if (next) {
      // Entering mini mode: default to the Planned list and keep the drawer closed.
      setActiveView({ type: 'smart', id: 'planned' });
      setSelectedTaskId(null);
      setSelectedTaskIds([]);
      setSuggestionsOpen(false);
      setSidebarOpen(false);
    } else {
      // Restoring the normal window: bring the sidebar back by default.
      setSidebarOpen(true);
      setMiniSearchOpen(false);
    }
  };

  const handleSelectTaskWithModifiers = (
    id: string,
    e: React.MouseEvent,
    orderedIds: string[]
  ) => {
    setVisibleOrderIds(orderedIds);
    setSuggestionsOpen(false);

    const { mode, nextSelectedIds, nextAnchorId } = computeNextSelection({
      clickedId: id,
      orderedIds,
      currentSelectedIds: selectedTaskIds,
      anchorId: selectionAnchorIdRef.current || selectedTaskId,
      shiftKey: e.shiftKey,
      ctrlOrMetaKey: e.ctrlKey || e.metaKey,
    });

    selectionAnchorIdRef.current = nextAnchorId;

    if (mode === 'range' || mode === 'toggle') {
      setSelectedTaskIds(nextSelectedIds);
      return;
    }

    if (activeView.type === 'trash') {
      setSelectedTaskId(null);
      setSelectedTaskIds((prev) =>
        prev.length === 1 && prev[0] === id ? [] : [id]
      );
      return;
    }

    setSelectedTaskIds([]);
    setSelectedTaskId((prev) => (prev === id ? null : id));
  };

  const confirmPermanentDeleteTrash = (ids: string[]) => {
    if (ids.length === 0) return;
    setConfirmModal({
      title: '彻底删除任务',
      message: `确定要彻底删除所选的 ${ids.length} 项任务及对应本地附件吗？此操作无法恢复。`,
      confirmText: '彻底删除',
      onConfirm: () => {
        store.permanentlyDeleteFromTrash(ids);
        setSelectedTaskIds((prev) => prev.filter((x) => !ids.includes(x)));
        setConfirmModal(null);
        showAppToast(`已彻底删除 ${ids.length} 项任务及附件`);
      },
    });
  };

  const handleBulkDeleteWithConfirm = (ids: string[]) => {
    if (ids.length === 0) return;
    const doBulk = () => {
      if (selectedTaskId && ids.includes(selectedTaskId)) {
        setSelectedTaskId(null);
      }
      store.bulkDeleteTasks(ids);
      setSelectedTaskIds([]);
      selectionAnchorIdRef.current = null;
    };
    if (true) { // 删除一律确认，防止误删
      const retentionDays =
        typeof db.settings.trashRetentionDays === 'number' ? db.settings.trashRetentionDays : 30;
      setConfirmModal({
        title: '批量删除任务',
        message:
          retentionDays > 0
            ? `确定要将选中的 ${ids.length} 项任务移入回收站吗？（超过 ${retentionDays} 天将自动彻底清空）`
            : `确定要彻底删除选中的 ${ids.length} 项任务及其附件吗？`,
        confirmText: retentionDays > 0 ? '移入回收站' : '彻底删除',
        onConfirm: () => {
          doBulk();
          setConfirmModal(null);
        },
      });
      return;
    }
    doBulk();
  };

  const handleDeleteTaskWithConfirm = (taskId: string) => {
    const doDelete = () => {
      if (selectedTaskId === taskId) setSelectedTaskId(null);
      setSelectedTaskIds((prev) => prev.filter((id) => id !== taskId));
      store.deleteTask(taskId);
    };
    if (true) { // 删除一律确认，防止误删
      const t = db.tasks.find((x) => x.id === taskId);
      const retentionDays =
        typeof db.settings.trashRetentionDays === 'number' ? db.settings.trashRetentionDays : 30;
      setConfirmModal({
        title: '删除任务',
        message:
          retentionDays > 0
            ? `确定要将任务“${t?.title || ''}”移入回收站吗？（超过 ${retentionDays} 天将自动彻底清空）`
            : `确定要彻底删除任务“${t?.title || ''}”及其附件吗？`,
        confirmText: retentionDays > 0 ? '移入回收站' : '彻底删除',
        onConfirm: () => {
          doDelete();
          setConfirmModal(null);
        },
      });
      return;
    }
    doDelete();
  };

  const handleDeleteListWithConfirm = (listId: string) => {
    const list = db.lists.find((l) => l.id === listId);
    if (!list || list.isDefault) return;
    const doDelete = () => {
      if (activeView.type === 'list' && activeView.id === listId) {
        setActiveView({ type: 'smart', id: 'myDay' });
      }
      setSelectedTaskIds([]);
      setSelectedTaskId(null);
      store.deleteList(listId);
    };
    if (true) { // 删除一律确认，防止误删
      setConfirmModal({
        title: '删除列表',
        message: `确定要删除列表“${list.displayName}”及其中的所有任务吗？`,
        onConfirm: () => {
          doDelete();
          setConfirmModal(null);
        },
      });
      return;
    }
    doDelete();
  };

  const handleDeleteGroupWithConfirm = (groupId: string) => {
    const group = db.groups.find((g) => g.id === groupId);
    if (!group) return;
    const childLists = db.lists.filter((l) => l.groupId === groupId && !l.isDefault);
    const doDelete = () => {
      if (activeView.type === 'list' && childLists.some((l) => l.id === activeView.id)) {
        setActiveView({ type: 'smart', id: 'myDay' });
      }
      setSelectedTaskIds([]);
      setSelectedTaskId(null);
      store.deleteGroupWithLists(groupId);
    };
    if (childLists.length > 0 || true) { // 删除一律确认
      setConfirmModal({
        title: childLists.length > 0 ? '删除任务组及全部列表' : '删除任务组',
        message:
          childLists.length > 0
            ? `确定要删除任务组“${group.displayName}”以及其中的 ${childLists.length} 个列表和所有任务吗？`
            : `确定要删除空任务组“${group.displayName}”吗？`,
        confirmText: childLists.length > 0 ? '全部删除' : '删除',
        onConfirm: () => {
          doDelete();
          setConfirmModal(null);
        },
      });
      return;
    }
    doDelete();
  };

  const taskSnapshotSignature = (task: TodoTask) =>
    JSON.stringify([
      task.title,
      task.body,
      task.importance,
      task.progress ?? 0,
      task.dueDate,
      task.reminderDateTime,
      task.status,
      (task.checklistItems || []).map((s) => [s.id, s.displayName, s.isChecked]),
    ]);

  const saveTaskSnapshot = useCallback(
    (task: TodoTask) => {
      if ((db.settings.taskSnapshotMode ?? 'onClose') === 'off') return;
      const existing = task.taskSnapshots || [];
      if (existing[0] && taskSnapshotSignature(task) === existing[0].signature) return;
      const at = new Date().toISOString();
      const snapshot = {
        at,
        title: task.title,
        body: task.body,
        checklistItems: task.checklistItems || [],
        dueDate: task.dueDate,
        reminderDateTime: task.reminderDateTime,
        importance: task.importance,
        progress: task.progress ?? 0,
        status: task.status,
        signature: taskSnapshotSignature(task),
      };
      const retentionDays = db.settings.taskSnapshotRetentionDays ?? 90;
      const cutoff =
        retentionDays > 0 ? Date.now() - retentionDays * 24 * 60 * 60 * 1000 : 0;
      const kept = existing.filter((s) => {
        const t = Date.parse(s.at);
        return Number.isNaN(t) || t >= cutoff;
      });
      let next = [snapshot, ...kept];
      const limitMb = db.settings.snapshotSizeLimitMb ?? 0;
      if (limitMb > 0) {
        const limitBytes = limitMb * 1024 * 1024;
        let size = 0;
        const trimmed: typeof next = [];
        for (const snap of next) {
          size += JSON.stringify(snap).length;
          if (size > limitBytes) break;
          trimmed.push(snap);
        }
        next = trimmed;
      }
      store.updateTask(task.id, { taskSnapshots: next });
    },
    [db.settings.taskSnapshotMode, db.settings.taskSnapshotRetentionDays, db.settings.snapshotSizeLimitMb, store]
  );

  // 关闭详情面板或切换任务时，把有变化的任务存进「任务历史」
  useEffect(() => {
    const prevId = prevSelectedIdRef.current;
    if (prevId && prevId !== selectedTaskId) {
      const prevTask = db.tasks.find((t) => t.id === prevId);
      if (prevTask) saveTaskSnapshot(prevTask);
    }
    prevSelectedIdRef.current = selectedTaskId;
  }, [selectedTaskId, db.tasks, saveTaskSnapshot]);

  /** 前置未完成时不允许完成后置任务。 */
  // 关联已改为父子关系，不再拦截完成。
  const guardComplete = useCallback((_taskId: string): boolean => true, []);

  // 选中任务后，把主列表滚动到该任务（兼容内部滚动容器）
  useEffect(() => {
    if (!selectedTaskId) return;
    const timer = window.setTimeout(() => {
      const row = document.querySelector(`.task-row[data-task-id="${selectedTaskId}"]`);
      if (!row) return;
      let container: HTMLElement | null = row.parentElement;
      while (
        container &&
        container !== document.body &&
        container.scrollHeight <= container.clientHeight + 4
      ) {
        container = container.parentElement;
      }
      if (!container || container === document.body) {
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      const rowRect = row.getBoundingClientRect();
      const boxRect = container.getBoundingClientRect();
      const target =
        container.scrollTop + (rowRect.top - boxRect.top) - container.clientHeight / 2 + row.clientHeight / 2;
      container.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [selectedTaskId]);

  const toggleCompleteGuarded = useCallback(
    (taskId: string) => {
      if (!guardComplete(taskId)) return;
      store.toggleTaskComplete(taskId);
    },
    [guardComplete, store]
  );

  /** AI 拆解出的任务：批量建任务并写入前后依赖，然后打开关系图。 */
  const handleApplyTaskPlan = useCallback(
    (items: { title: string; note: string; deps: number[] }[]) => {
      // 优先拆成「当前任务」的子任务；没有当前任务时退化为独立任务
      const parent = activeDetailTask && db.tasks.find((t) => t.id === activeDetailTask.id);
      const listId = parent?.listId ?? db.lists.find((l) => !l.isDefault)?.id ?? db.lists[0]?.id;
      if (!listId) return;
      const created: string[] = [];
      items.forEach((item) => {
        const task = store.addTask({ title: item.title, listId });
        if (!task) return;
        created.push(task.id);
        const patch: Partial<typeof task> = {};
        if (item.note) patch.body = item.note;
        if (parent) patch.dependsOn = [parent.id];
        if (Object.keys(patch).length > 0) store.updateTask(task.id, patch);
      });
      if (!parent) {
        items.forEach((item, idx) => {
          const taskId = created[idx];
          if (!taskId) return;
          const deps = (item.deps || []).map((i) => created[i]).filter(Boolean);
          if (deps.length > 0) store.updateTask(taskId, { dependsOn: deps });
        });
      }
      showAppToast(
        parent
          ? `AI 已拆解为 ${created.length} 个子任务`
          : `AI 已拆解为 ${created.length} 个任务`
      );
      if (created[0]) {
        setSelectedTaskId(created[0]);
      }
    },
    [activeDetailTask, db.lists, db.tasks, store]
  );

  /** 在详情里直接输入标题新建子任务：建任务并设为本任务的后续。 */
  const handleAddSubtask = useCallback(
    (parentId: string, title: string) => {
      const parent = db.tasks.find((t) => t.id === parentId);
      if (!parent) return;
      // 子任务不继承父任务的截止日期/提醒时间
      const created = store.addTask({ title, listId: parent.listId });
      if (!created) return;
      store.updateTask(created.id, { dependsOn: [parentId] });
      showAppToast('已添加子任务');
    },
    [db.tasks, store]
  );

  /** 解散关联：本任务脱离父任务，且它的子任务一并脱离。 */
  const handleDissolveRelations = useCallback(
    (taskId: string) => {
      const byId = indexTasks(db.tasks);
      const target = byId.get(taskId);
      if (!target) return;
      store.updateTask(taskId, { dependsOn: [], subtaskManualOrder: false });
      for (const t of db.tasks) {
        if ((t.dependsOn || []).includes(taskId)) {
          store.updateTask(t.id, {
            dependsOn: (t.dependsOn || []).filter((id) => id !== taskId),
          });
        }
      }
      showAppToast('已解散关联');
    },
    [db.tasks, store]
  );

  /** 子任务之间拖拽排序：按目标位置重排，并标记为手动排序。 */
  const handleReorderSubtask = useCallback(
    (draggedId: string, targetId: string) => {
      const dragged = db.tasks.find((t) => t.id === draggedId);
      if (!dragged) return;
      const parentId = (dragged.dependsOn || [])[0];
      if (!parentId) return;
      const timeOf = (t?: (typeof db.tasks)[number]) =>
        t ? t.reminderDateTime || t.dueDate || t.createdDateTime || '' : '';
      const siblings = db.tasks
        .filter((t) => (t.dependsOn || []).includes(parentId))
        .sort((a, b) => {
          const ta = timeOf(a);
          const tb = timeOf(b);
          if (ta === tb) return a.order - b.order;
          return ta.localeCompare(tb);
        });
      const without = siblings.filter((t) => t.id !== draggedId);
      const targetIndex = without.findIndex((t) => t.id === targetId);
      if (targetIndex < 0) return;
      const origIndex = siblings.findIndex((t) => t.id === draggedId);
      const targetOrigIndex = siblings.findIndex((t) => t.id === targetId);
      // 往下拖时插到目标之后，往上拖时插到目标之前
      const insertAt = origIndex < targetOrigIndex ? targetIndex + 1 : targetIndex;
      without.splice(insertAt, 0, dragged);
      // 重新编号，保证顺序立即生效
      const base = Math.min(...siblings.map((t) => t.order)) - without.length;
      without.forEach((t, idx) => {
        store.updateTask(t.id, { order: base + idx });
      });
      store.updateTask(parentId, { subtaskManualOrder: true });
    },
    [db.tasks, store]
  );

  const handleAddDependency = useCallback(
    (taskId: string, predecessorId: string) => {
      const byId = indexTasks(db.tasks);
      const target = byId.get(taskId);
      if (!target) return;
      const current = target.dependsOn || [];
      if (current.includes(predecessorId)) return;
      // 反转：如果两个任务已有反向依赖，先删掉旧的，再建立新方向
      const predTask = byId.get(predecessorId);
      if (predTask && (predTask.dependsOn || []).includes(taskId)) {
        store.updateTask(predecessorId, {
          dependsOn: (predTask.dependsOn || []).filter((id) => id !== taskId),
        });
        store.updateTask(taskId, { dependsOn: [...current, predecessorId] });
        showAppToast('已反转这两个任务的先后顺序');
        return;
      }
      if (wouldCreateCycle(taskId, predecessorId, byId)) {
        showAppToast('无法添加：这两个任务会形成循环依赖');
        return;
      }
      store.updateTask(taskId, { dependsOn: [...current, predecessorId] });
    },
    [db.tasks, store]
  );

  const handleRemoveDependency = useCallback(
    (taskId: string, predecessorId: string) => {
      const target = db.tasks.find((t) => t.id === taskId);
      if (!target) return;
      store.updateTask(taskId, {
        dependsOn: (target.dependsOn || []).filter((id) => id !== predecessorId),
      });
    },
    [db.tasks, store]
  );

  const handleExportMarkdown = async (range: {
    mode: 'today' | 'custom';
    from?: string;
    to?: string;
  }) => {
    const today = getTodayStr();
    const from = range.mode === 'today' ? today : range.from || '';
    const to = range.mode === 'today' ? today : range.to || '';
    const anchorDate = (t: (typeof db.tasks)[number]) => t.dueDate || t.myDayDate || '';

    const selected = db.tasks.filter((t) => {
      if (t.status === 'completed') return false;
      const date = anchorDate(t);
      if (!date) return false;
      if (from && date < from) return false;
      if (to && date > to) return false;
      return true;
    });

    const lines: string[] = [];
    const label = range.mode === 'today' ? `今天（${today}）` : `${from || '最早'} ~ ${to || '最新'}`;
    lines.push(`# To Do 导出 · ${label}`);
    lines.push('');
    lines.push(`导出时间：${new Date().toLocaleString('zh-CN')} · 共 ${selected.length} 项`);
    lines.push('');

    for (const list of db.lists) {
      const items = selected.filter((t) => t.listId === list.id);
      if (items.length === 0) continue;
      lines.push(`## ${list.displayName}`);
      lines.push('');
      for (const task of items) {
        const meta: string[] = [];
        if (task.dueDate) meta.push(`截止 ${task.dueDate}`);
        if (task.reminderDateTime) meta.push(`提醒 ${task.reminderDateTime.replace('T', ' ')}`);
        if (task.importance === 'high') meta.push('重要');
        if (typeof task.progress === 'number' && task.progress > 0) meta.push(`进度 ${task.progress}%`);
        lines.push(`- [ ] ${task.title}${meta.length ? `（${meta.join(' · ')}）` : ''}`);
        if (task.body.trim()) {
          for (const line of task.body.trim().split(/\r?\n/)) {
            lines.push(`  > ${line}`);
          }
        }
        for (const step of task.checklistItems || []) {
          lines.push(`  - [${step.isChecked ? 'x' : ' '}] ${step.displayName}`);
        }
      }
      lines.push('');
    }

    const content = lines.join('\n').trimEnd() + '\n';
    const fileName = `todo-${range.mode === 'today' ? today : `${from || 'all'}-${to || 'all'}`}.md`;
    return saveTextFile(content, fileName);
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `microsoft-todo-local-backup-${dateTag}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as TodoDatabase;
        store.importDatabase(parsed);
        setSelectedTaskId(null);
        setSelectedTaskIds([]);
        showAppToast('备份导入成功！数据已保存到本地');
      } catch {
        showAppToast('导入失败：文件不是有效的 To Do JSON 备份');
      }
    };
    reader.readAsText(file);
  };

  const handleAskAiSuggestions = async () => {
    if (!aiEnabled || aiSuggestLoading) return;
    setAiSuggestLoading(true);
    setAiSuggestError(null);
    try {
      const today = getTodayStr();
      const candidates = db.tasks
        .filter((t) => t.status !== 'completed' && t.myDayDate !== today)
        .slice(0, 60)
        .map((t) => ({
          id: t.id,
          title: t.title,
          dueDate: t.dueDate,
          importance: t.importance,
          listName: db.lists.find((l) => l.id === t.listId)?.displayName || '',
        }));

      if (candidates.length === 0) {
        setAiSuggestItems([]);
        setAiSuggestText('所有未完成的任务都已加入「我的一天」，今天可以轻松一点。');
        return;
      }

      const conv = await agent.sendMessage({
        message: buildMyDaySuggestionPrompt(today, candidates),
      });
      const assistant = conv?.messages.filter((m) => m.role === 'assistant').slice(-1)[0];
      const content = assistant?.content?.trim() || '';
      if (!content) {
        setAiSuggestError('AI 没有返回内容，请稍后重试');
        return;
      }
      const items = parseAiSuggestionLines(content);
      setAiSuggestItems(items);
      setAiSuggestText(items.length > 0 ? '' : content);
    } catch (err) {
      setAiSuggestError((err as Error).message || '生成 AI 建议失败');
    } finally {
      setAiSuggestLoading(false);
    }
  };

  const handleDropTaskOnSmartList = (taskId: string, smartId: SmartListId) => {
    if (smartId === 'myDay') {
      const t = db.tasks.find((x) => x.id === taskId);
      if (t && t.myDayDate !== new Date().toISOString().slice(0, 10)) {
        store.toggleTaskMyDay(taskId);
      }
    } else if (smartId === 'important') {
      const t = db.tasks.find((x) => x.id === taskId);
      if (t && t.importance !== 'high') {
        store.toggleTaskImportant(taskId);
      }
    } else if (smartId === 'completed') {
      const t = db.tasks.find((x) => x.id === taskId);
      if (t && t.status !== 'completed') {
        toggleCompleteGuarded(taskId);
      }
    } else if (smartId === 'planned' || smartId === 'calendar') {
      const t = db.tasks.find((x) => x.id === taskId);
      if (t && !t.dueDate) {
        store.updateTask(taskId, { dueDate: new Date().toISOString().slice(0, 10) });
      }
    }
  };

  const activeThemeId =
    activeView.type === 'list'
      ? db.lists.find((l) => l.id === activeView.id)?.themeId || 'blue'
      : activeView.type === 'smart'
      ? db.smartListPrefs[activeView.id].themeId
      : 'blue';
  const activeAccent = darkMode
    ? LIST_THEMES[activeThemeId]?.accentDark || '#78a5f2'
    : LIST_THEMES[activeThemeId]?.accent || '#2564cf';

  // Android hardware back button: close overlays before letting the app exit.
  // 启动时先显示加载态，避免闪现种子默认数据（“欢迎使用…”等）再被真实数据替换。
  if (!store.ready) {
    const dark = darkMode;
    return (
      <div
        className={`h-screen w-screen flex flex-col items-center justify-center gap-3 ${
          dark ? 'bg-[#1b1a19] text-[#a19f9d]' : 'bg-[#faf9f8] text-[#605e5c]'
        }`}
      >
        <div
          className="w-6 h-6 rounded-full border-2 animate-spin"
          style={{ borderColor: activeAccent, borderTopColor: 'transparent' }}
        />
        <div className="text-[13px]">正在加载数据…</div>
      </div>
    );
  }

  return (
    <div
      className={`h-screen w-screen flex flex-col overflow-hidden print:h-auto print:w-auto print:overflow-visible print:block print:bg-white print:text-[#1b1a19] ${
        darkMode ? 'bg-[#1b1a19] text-[#f3f2f1]' : 'bg-[#faf9f8] text-[#323130]'
      }`}
    >
      <div className="print:hidden">
        <TopBar
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          searchInputRef={searchInputRef}
          darkMode={darkMode}
          onToggleDarkMode={() => store.updateSettings({ themeMode: darkMode ? 'light' : 'dark' })}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onOpenSettings={() => openSettingsTab('general')}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          saveStatus={store.saveStatus}
          accentColor={activeAccent}
          miniMode={miniMode}
          miniSearchOpen={miniSearchOpen}
          onToggleMiniSearch={() => setMiniSearchOpen((v) => !v)}
        />
      </div>

      <div className="flex-1 flex min-h-0 relative print:block print:h-auto print:overflow-visible">
        <div
          className={
            miniMode
              ? `absolute inset-0 z-50 flex ${sidebarOpen ? '' : 'pointer-events-none'}`
              : 'print:hidden flex'
          }
        >
          {miniMode && sidebarOpen && (
            <div className="absolute inset-0 bg-black/40" onClick={() => setSidebarOpen(false)} />
          )}
          <Sidebar
            isOpen={sidebarOpen}
            darkMode={darkMode}
            activeView={activeView}
            onSelectView={handleSelectView}
            lists={db.lists}
            groups={db.groups}
            tasks={db.tasks}
            trashCount={(db.trash || []).length}
            pendingAgentCount={pendingAgentCount}
            settings={db.settings}
            onCreateList={(name, groupId) => {
              const created = store.createList(name, groupId);
              if (created) handleSelectView({ type: 'list', id: created.id });
            }}
            onCreateGroup={(name) => store.createGroup(name)}
            onToggleGroup={(gid) => {
              const g = db.groups.find((x) => x.id === gid);
              if (g) store.updateGroup(gid, { isExpanded: !g.isExpanded });
            }}
            onRenameGroup={(gid, name) => store.updateGroup(gid, { displayName: name })}
            onDeleteGroup={(gid) => store.deleteGroup(gid)}
            onGroupContextMenu={(e, group) => {
              e.preventDefault();
              e.stopPropagation();
              setContextMenu({ kind: 'group', x: e.clientX, y: e.clientY, group });
            }}
            onRenameList={(lid, name) => store.updateList(lid, { displayName: name })}
            onListContextMenu={(e, list) => {
              e.preventDefault();
              e.stopPropagation();
              setContextMenu({ kind: 'list', x: e.clientX, y: e.clientY, list });
            }}
            onDropTaskOnList={(taskId, listId) => store.moveTaskToList(taskId, listId)}
            onDropTaskOnSmartList={handleDropTaskOnSmartList}
            onReorderLists={store.reorderLists}
            onMoveListToGroup={(lid, gid) => store.updateList(lid, { groupId: gid })}
          />
        </div>

        {aiEnabled && activeView.type === 'agent' ? (
          <AgentWorkspace
            darkMode={darkMode}
            accentColor={activeAccent}
            settings={db.settings}
            onUpdateSettings={store.updateSettings}
            detectedClis={agent.detectedClis}
            tasks={db.tasks}
            focusedTaskId={agentFocusedTaskId}
            onChangeFocusedTaskId={setAgentFocusedTaskId}
            onOpenTask={handleOpenTask}
            conversations={agent.conversations}
            activeConversation={agent.activeConversation}
            onSelectConversation={agent.setActiveConversationId}
            onDeleteConversation={agent.deleteConversation}
            onDeleteConversations={agent.deleteConversations}
            sending={agent.sending}
            progressStage={agent.progressStage}
            error={agent.error}
            onApplyTaskPlan={handleApplyTaskPlan}
            onSendMessage={agent.sendMessage}
            onStopSending={agent.stopSending}
            onConfirmActions={agent.confirmActions}
            onOpenAgentSettings={() => openSettingsTab('agent')}
            onCreateTaskFromText={(title, attachments) => {
              const defaultListId =
                (db.lists.find((l) => l.isDefault) || db.lists[0])?.id ||
                'list_default_tasks';
              addTaskWithTagPrefetch({
                title,
                listId: defaultListId,
                attachments: attachments && attachments.length > 0 ? attachments : undefined,
              });
              showAppToast(
                attachments && attachments.length > 0
                  ? `已创建待办（含 ${attachments.length} 个附件）：${title.slice(0, 20)}`
                  : `已创建待办：${title.slice(0, 24)}`
              );
            }}
            onNotify={showAppToast}
            onPreviewAttachment={(att) => setPreviewAttachment(att)}
          />
        ) : activeView.type === 'smart' && activeView.id === 'calendar' ? (
          <CalendarView
            lists={db.lists}
            tasks={db.tasks}
            settings={db.settings}
            darkMode={darkMode}
            prefs={db.smartListPrefs.calendar}
            selectedTaskId={selectedTaskId}
            onSelectTask={(id) => {
              setSelectedTaskId((prev) => (prev === id ? null : id));
            }}
            onToggleComplete={(id) => toggleCompleteGuarded(id)}
            onToggleImportant={(id) => store.toggleTaskImportant(id)}
            onSetTaskDueDate={(id, dueDate) => store.updateTask(id, { dueDate })}
            onAddTask={addTaskWithTagPrefetch}
            onTaskContextMenu={(e, task) => {
              e.preventDefault();
              e.stopPropagation();
              setContextMenu({ kind: 'task', x: e.clientX, y: e.clientY, task });
            }}
            onUpdatePrefs={(patch) => store.updateSmartListPrefs('calendar', patch)}
            miniMode={miniMode}
          />
        ) : activeView.type === 'tags' ? (
          <TagsView
            tags={allTags}
            tasks={db.tasks}
            lists={db.lists}
            darkMode={darkMode}
            accentColor={activeAccent}
            onTagClick={(tag) => handleSearchChange(tag)}
            onOpenTask={handleOpenTask}
          />
        ) : (
          <MainWorkspace
            activeView={activeView}
            searchQuery={searchQuery}
            lists={db.lists}
            tasks={db.tasks}
            trash={db.trash || []}
            settings={db.settings}
            darkMode={darkMode}
            smartListPrefs={db.smartListPrefs}
            selectedTaskId={selectedTaskId}
            selectedTaskIds={selectedTaskIds}
            suggestionsOpen={suggestionsOpen}
            miniMode={miniMode}
            onToggleMiniMode={handleToggleMiniMode}
            addInputRef={addInputRef}
            onSelectTask={handleSelectTaskWithModifiers}
            onTagClick={(tag) => handleSearchChange(tag)}
            allTags={allTags}
            onVisibleOrderChange={setVisibleOrderIds}
            onSelectAllTasks={(ids) => {
              setVisibleOrderIds(ids);
              setSelectedTaskIds(ids);
            }}
            onClearSelection={() => {
              setSelectedTaskIds([]);
              selectionAnchorIdRef.current = null;
            }}
            onBulkComplete={store.bulkToggleComplete}
            onBulkMyDay={store.bulkToggleMyDay}
            onBulkImportant={store.bulkToggleImportant}
            onBulkSetDueDate={store.bulkSetDueDate}
            onBulkMoveToList={store.bulkMoveToList}
            onBulkDelete={handleBulkDeleteWithConfirm}
            onNotify={showAppToast}
            onAddTask={addTaskWithTagPrefetch}
            onCreateTaskFromFiles={async (files, params) => {
              if (!files.length) return;
              const stripExt = (name: string) => {
                const idx = name.lastIndexOf('.');
                return idx > 0 ? name.slice(0, idx) : name;
              };
              const baseTitle = stripExt(files[0].name).trim() || '新文件任务';
              const taskTitle =
                files.length === 1 ? baseTitle : `${baseTitle} 等 ${files.length} 个文件`;

              try {
                const fd = new FormData();
                fd.append('taskTitle', taskTitle);
                for (const file of files) {
                  fd.append('files', file);
                }
                const res = await fetch('/api/attachments', { method: 'POST', body: fd });
                const data = await res.json();
                if (!res.ok) {
                  throw new Error(data.error || `HTTP ${res.status}`);
                }
                const added = Array.isArray(data.added)
                  ? data.added
                  : data.id
                  ? [data]
                  : [];
                store.addTask({
                  title: taskTitle,
                  listId: params.listId,
                  myDay: params.myDay,
                  important: params.important,
                  dueDate: params.dueDate,
                  attachments: added,
                });
                showAppToast(
                  `已根据拖入文件创建任务「${taskTitle}」（含 ${added.length} 个附件）`
                );
              } catch (err) {
                showAppToast(
                  `拖拽创建任务失败：${err instanceof Error ? err.message : '上传附件出错'}`
                );
              }
            }}
            onToggleComplete={(id) => toggleCompleteGuarded(id)}
            onToggleImportant={(id) => store.toggleTaskImportant(id)}
            onToggleMyDay={(id) => store.toggleTaskMyDay(id)}
            onDeleteTask={(id) => handleDeleteTaskWithConfirm(id)}
            onOpenGraph={() => setGraphOpen(true)}
            onTaskContextMenu={(e, task) => {
              e.preventDefault();
              e.stopPropagation();
              setContextMenu({ kind: 'task', x: e.clientX, y: e.clientY, task });
            }}
            onReorderTasks={(a, b) => {
              store.reorderTasks(a, b);
              const dragged = db.tasks.find((t) => t.id === a);
              const target = db.tasks.find((t) => t.id === b);
              const parentOf = (t?: typeof dragged) => (t?.dependsOn || [])[0];
              const pa = parentOf(dragged);
              const pb = parentOf(target);
              if (pa && pa === pb) {
                // 同一父任务内拖拽：按手动顺序
                store.updateTask(pa, { subtaskManualOrder: true });
                return;
              }
              if (pa && b === pa) {
                // 拖到父任务位置上：自己接管整组（原父任务和它的其它子任务都变成自己的子任务）
                const siblings = db.tasks.filter(
                  (t) => t.id !== a && (t.dependsOn || []).includes(pa)
                );
                store.updateTask(a, { dependsOn: [] });
                store.updateTask(pa, { dependsOn: [a] });
                for (const sib of siblings) {
                  store.updateTask(sib.id, { dependsOn: [a] });
                }
                showAppToast('已接管为这组的主任务');
                return;
              }
              if (pa && pa !== pb) {
                // 拖到别的任务旁边：脱离父任务，变回主任务
                store.updateTask(a, { dependsOn: [] });
                showAppToast('已拖出，成为主任务');
              }
            }}
            onUpdateList={(id, patch) => store.updateList(id, patch)}
            onDeleteList={handleDeleteListWithConfirm}
            onUpdateSmartPrefs={(sid, patch) => store.updateSmartListPrefs(sid, patch)}
            onToggleSuggestions={() => {
              setSuggestionsOpen((v) => !v);
              setSelectedTaskId(null);
            }}
            onPickListEmoji={(list) => setEmojiModalList(list)}
            onRestoreFromTrash={(ids) => {
              store.restoreFromTrash(ids);
              setSelectedTaskIds((prev) => prev.filter((x) => !ids.includes(x)));
              showAppToast(`已还原 ${ids.length} 项任务`);
            }}
            onPermanentlyDeleteFromTrash={confirmPermanentDeleteTrash}
            onEmptyTrash={() => {
              setConfirmModal({
                title: '清空回收站',
                message: `确定要彻底清空回收站中的 ${(db.trash || []).length} 项任务及对应附件吗？此操作无法撤销。`,
                confirmText: '清空回收站',
                onConfirm: () => {
                  store.emptyTrash();
                  setConfirmModal(null);
                  showAppToast('已清空回收站');
                },
              });
            }}
            onOpenSettings={() => openSettingsTab('general')}
            focusTaskId={selectedTaskId ?? undefined}
            focusNonce={focusNonce}
          />
        )}

        <div
          aria-hidden={!suggestionsVisible}
          className={`print:hidden shrink-0 overflow-hidden transition-[width,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            suggestionsVisible
              ? 'w-[320px] max-w-[90vw] opacity-100'
              : 'w-0 opacity-0 pointer-events-none'
          }`}
        >
          {suggestionsMounted && (
            <div
              className={`w-[320px] max-w-[90vw] h-full flex transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                suggestionsVisible ? 'translate-x-0' : 'translate-x-5'
              }`}
            >
              <MyDaySuggestionsDrawer
                tasks={db.tasks}
                lists={db.lists}
                darkMode={darkMode}
                accentColor={activeAccent}
                onClose={() => setSuggestionsOpen(false)}
                onAddToMyDay={(taskId) => store.toggleTaskMyDay(taskId)}
                onTaskContextMenu={(e, task) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({ kind: 'task', x: e.clientX, y: e.clientY, task });
                }}
                aiEnabled={aiEnabled}
                aiLoading={aiSuggestLoading}
                aiText={aiSuggestText}
                aiItems={aiSuggestItems}
                aiError={aiSuggestError}
                onAskAi={handleAskAiSuggestions}
              />
            </div>
          )}
        </div>

        <div
          aria-hidden={!detailOpen}
          className={`print:hidden shrink-0 overflow-hidden transition-[width,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            detailOpen
              ? 'w-[360px] max-w-[92vw] opacity-100'
              : 'w-0 opacity-0 pointer-events-none'
          }`}
        >
          {activeDetailTask && (
            <div
              className={`w-[360px] max-w-[92vw] h-full flex transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                detailOpen ? 'translate-x-0' : 'translate-x-5'
              }`}
            >
              <TaskDetailPanel
                task={activeDetailTask}
                list={db.lists.find((l) => l.id === activeDetailTask.listId)}
                darkMode={darkMode}
                showProgress={db.settings.showProgress !== false}
                accentColor={activeAccent}
                onClose={() => setSelectedTaskId(null)}
                onUpdateTask={(patch) => store.updateTask(activeDetailTask.id, patch)}
                onToggleComplete={() => toggleCompleteGuarded(activeDetailTask.id)}
                onToggleImportant={() => store.toggleTaskImportant(activeDetailTask.id)}
                onToggleMyDay={() => store.toggleTaskMyDay(activeDetailTask.id)}
                onDeleteTask={() => handleDeleteTaskWithConfirm(activeDetailTask.id)}
                onAddStep={(title) => store.addChecklistStep(activeDetailTask.id, title)}
                onToggleStep={(sid) => store.toggleChecklistStep(activeDetailTask.id, sid)}
                onUpdateStep={(sid, title) => store.updateChecklistStep(activeDetailTask.id, sid, title)}
                onDeleteStep={(sid) => store.deleteChecklistStep(activeDetailTask.id, sid)}
                onReorderSteps={(fromId, toId) => store.reorderSteps(activeDetailTask.id, fromId, toId)}
                onPromoteStep={(sid) => store.promoteStepToTask(activeDetailTask.id, sid)}
                onStepContextMenu={(e, step) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({
                    kind: 'step',
                    x: e.clientX,
                    y: e.clientY,
                    task: activeDetailTask,
                    step,
                  });
                }}
                allTags={allTags}
                aiEnabled={aiEnabled}
                onAddAttachment={(att) => store.addAttachmentToTask(activeDetailTask.id, att)}
                onApplyAttachmentUpload={(added, updatedExisting) =>
                  store.applyAttachmentUpload(activeDetailTask.id, added, updatedExisting)
                }
                onRemoveAttachment={(att) => store.removeAttachmentFromTask(activeDetailTask.id, att)}
                onPreviewAttachment={(att) => setPreviewAttachment(att)}
                onExpandNote={(rect) => {
                  setNoteModalOrigin(rect ?? null);
                  setNoteModalTaskId(activeDetailTask.id);
                }}
                allTasks={db.tasks}
                onAddDependency={handleAddDependency}
                onRemoveDependency={handleRemoveDependency}
                onSelectTask={(id) => {
                  setSelectedTaskId(id);
                  setFocusNonce((n) => n + 1);
                }}
                onOpenGraph={() => setGraphOpen(true)}
                onToggleTaskComplete={(id) => toggleCompleteGuarded(id)}
                onDissolveRelations={() => handleDissolveRelations(activeDetailTask.id)}
                onDeleteSubtask={(id) => handleDeleteTaskWithConfirm(id)}
                onReorderSubtask={handleReorderSubtask}
                onAddNewSubtask={(title) => handleAddSubtask(activeDetailTask.id, title)}
                onOpenTaskHistory={() => {
                  // 打开历史前先存一份当前状态，避免面板空着
                  saveTaskSnapshot(activeDetailTask);
                  setTaskHistoryId(activeDetailTask.id);
                }}
                taskAgentConversation={
                  aiEnabled
                    ? agent.conversations.find((c) => c.taskId === activeDetailTask.id) || null
                    : null
                }
                agentSending={agent.sending}
                agentProgress={agent.progressStage}
                agentError={agent.error}
                onSendTaskAgentMessage={
                  aiEnabled
                    ? (message) => {
                        const existingConv = agent.conversations.find(
                          (c) => c.taskId === activeDetailTask.id
                        );
                        agent.sendMessage({
                          message,
                          conversationId: existingConv?.id || null,
                          focusedTaskId: activeDetailTask.id,
                          includeAttachments: true,
                        });
                      }
                    : undefined
                }
                onConfirmTaskAgentActions={agent.confirmActions}
                onOpenFloatingAgent={
                  aiEnabled
                    ? (convId) => {
                        setAgentFocusedTaskId(activeDetailTask.id);
                        if (convId) agent.setActiveConversationId(convId);
                        handleSelectView({ type: 'agent' });
                      }
                    : undefined
                }
              />
            </div>
          )}
        </div>
      </div>

      {/* Due Reminder Floating Cards */}
      {dueReminders.length > 0 && (
        <div className="print:hidden fixed top-14 right-4 z-50 w-[320px] space-y-2">
          {dueReminders.map((remTask) => (
            <div
              key={remTask.id}
              className={`p-3 rounded-[6px] shadow-2xl border animate-fade-scale ${
                darkMode
                  ? 'bg-[#292827] border-[#78a5f2] text-[#f3f2f1]'
                  : 'bg-white border-[#2564cf] text-[#323130]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#2564cf] dark:text-[#78a5f2]">
                  <Bell className="w-3.5 h-3.5" />
                  <span>任务提醒</span>
                </div>
                <button
                  type="button"
                  onClick={() => dismissReminder(remTask.id)}
                  className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div
                onClick={() => {
                  setSelectedTaskId(remTask.id);
                  dismissReminder(remTask.id);
                }}
                className="text-[13px] font-medium mt-1 cursor-pointer hover:underline"
              >
                {remTask.title}
              </div>
              <div className="flex items-center gap-1.5 mt-2.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    toggleCompleteGuarded(remTask.id);
                    dismissReminder(remTask.id);
                  }}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-[#107c41] text-white cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                  完成
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const kind = db.settings.reminderSnooze ?? '1h';
                    const dt = new Date();
                    if (kind === 'tomorrow') {
                      dt.setDate(dt.getDate() + 1);
                      dt.setHours(9, 0, 0, 0);
                    } else {
                      const minutes = kind === '15m' ? 15 : 60;
                      dt.setTime(Date.now() + minutes * 60 * 1000);
                    }
                    const nextIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
                      2,
                      '0'
                    )}-${String(dt.getDate()).padStart(2, '0')}T${String(dt.getHours()).padStart(
                      2,
                      '0'
                    )}:${String(dt.getMinutes()).padStart(2, '0')}`;
                    store.updateTask(remTask.id, { reminderDateTime: nextIso });
                    dismissReminder(remTask.id);
                  }}
                  className={`flex items-center gap-1 px-2 py-1 rounded border cursor-pointer ${
                    darkMode
                      ? 'border-[#3b3a39] hover:bg-[#323130]'
                      : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  {(() => {
                    const kind = db.settings.reminderSnooze ?? '1h';
                    return kind === 'tomorrow' ? '推迟到明天' : kind === '15m' ? '推迟15分钟' : '推迟1小时';
                  })()}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Undo Toast */}
      {store.undoEntry && (
        <div
          className={`print:hidden fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-[4px] shadow-xl text-[13px] animate-toast-up ${
            darkMode
              ? 'bg-[#323130] text-white border border-[#484644]'
              : 'bg-[#323130] text-white'
          }`}
        >
          <span>{store.undoEntry.message}</span>
          <button
            type="button"
            onClick={store.performUndo}
            className="flex items-center gap-1 font-semibold text-[#78a5f2] hover:underline cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            撤销
          </button>
          <button
            type="button"
            onClick={store.dismissUndo}
            className="p-0.5 rounded hover:bg-white/15 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Context Menus */}
      <ContextMenu
        menu={liveContextMenu}
        darkMode={darkMode}
        showProgress={db.settings.showProgress !== false}
        accentColor={activeAccent}
        lists={db.lists}
        groups={db.groups}
        onClose={() => setContextMenu(null)}
        bulkCount={ctxBulkCount}
        onToggleMyDay={(id) => {
          const ids = ctxTargetIds(id);
          if (ids.length === 1) {
            store.toggleTaskMyDay(id);
            return;
          }
          store.bulkToggleMyDay(ids, findTaskById(id)?.myDayDate !== getTodayStr());
        }}
        onToggleImportant={(id) => {
          const ids = ctxTargetIds(id);
          if (ids.length === 1) {
            store.toggleTaskImportant(id);
            return;
          }
          store.bulkToggleImportant(ids, findTaskById(id)?.importance !== 'high');
        }}
        onToggleComplete={(id) => {
          const ids = ctxTargetIds(id);
          if (ids.length === 1) {
            store.toggleTaskComplete(id);
            return;
          }
          store.bulkToggleComplete(ids, findTaskById(id)?.status !== 'completed');
        }}
        onSetDueDate={(id, date) => {
          const ids = ctxTargetIds(id);
          if (ids.length === 1) {
            store.updateTask(id, { dueDate: date });
            return;
          }
          store.bulkSetDueDate(ids, date);
        }}
        onSetReminder={(id, rem) => {
          ctxTargetIds(id).forEach((x) => store.updateTask(x, { reminderDateTime: rem }));
        }}
        onSetRecurrence={(id, rec) => {
          ctxTargetIds(id).forEach((x) => store.updateTask(x, { recurrence: rec }));
        }}
        onSetProgress={(id, progress) => {
          ctxTargetIds(id).forEach((x) => store.updateTask(x, { progress }));
        }}
        onMoveTask={(id, listId) => {
          const ids = ctxTargetIds(id);
          if (ids.length === 1) {
            store.moveTaskToList(id, listId);
            return;
          }
          store.bulkMoveToList(ids, listId);
        }}
        onCopyTaskToList={(id, listId) => {
          ctxTargetIds(id).forEach((x) => store.duplicateTask(x, listId));
        }}
        onDuplicateTask={(id) => {
          ctxTargetIds(id).forEach((x) => store.duplicateTask(x));
        }}
        onOpenTaskList={(listId, taskId) => {
          handleSelectView({ type: 'list', id: listId });
          setSelectedTaskId(taskId);
        }}
        onCopyTaskText={(task) => {
          const texts = ctxTargetIds(task.id)
            .map((id) => findTaskById(id))
            .filter((t): t is NonNullable<typeof t> => Boolean(t))
            .map((t) => (t.body.trim() ? `${t.title}\n${t.body.trim()}` : t.title));
          navigator.clipboard?.writeText(texts.join('\n\n')).catch(() => {});
        }}
        onAiTaskAction={
          aiEnabled
            ? (task, action) => {
                setAgentFocusedTaskId(task.id);
                const existingConv = agent.conversations.find((c) => c.taskId === task.id);
                if (existingConv) {
                  agent.setActiveConversationId(existingConv.id);
                }
                handleSelectView({ type: 'agent' });
                if (action === 'chat') {
                  return;
                }
                const promptMap: Record<'steps' | 'summarize' | 'schedule', string> = {
                  steps: `请帮我将当前任务「${task.title}」拆解成 3-6 个清晰可执行的子步骤，并给出建议变更卡片让我确认。`,
                  summarize: `请结合当前任务「${task.title}」的备注和附件内容，帮我提炼核心要点、关键信息和下一步建议。`,
                  schedule: `请分析当前任务「${task.title}」的内容与紧迫度，给出合理的截止日期、提醒时间与“我的一天”排期建议，并提供确认变更卡片。`,
                };
                agent.sendMessage({
                  message: promptMap[action],
                  conversationId: existingConv?.id || null,
                  focusedTaskId: task.id,
                  includeAttachments: true,
                });
              }
            : undefined
        }
        onDeleteTask={handleDeleteTaskWithConfirm}
        onDissolveRelations={handleDissolveRelations}
        hasChildren={db.tasks.some((t) =>
          contextMenu?.kind === 'task' && (t.dependsOn || []).includes(contextMenu.task.id)
        )}
        onRemoveFromParent={(id) => {
          store.updateTask(id, { dependsOn: [] });
          showAppToast('已移出子任务');
        }}
        onRenameList={(list) => setRenameModalList(list)}
        onPickListEmoji={(list) => setEmojiModalList(list)}
        onDuplicateList={store.duplicateList}
        onMoveListToGroup={(lid, gid) => store.updateList(lid, { groupId: gid })}
        onDeleteList={handleDeleteListWithConfirm}
        onRenameGroup={(group) => setRenameModalGroup(group)}
        onCreateListInGroup={(groupId) => {
          const created = store.createList('新建列表', groupId);
          store.updateGroup(groupId, { isExpanded: true });
          if (created) {
            handleSelectView({ type: 'list', id: created.id });
            setRenameModalList(created);
          }
        }}
        onToggleGroupExpand={(groupId) => {
          const g = db.groups.find((x) => x.id === groupId);
          if (g) store.updateGroup(groupId, { isExpanded: !g.isExpanded });
        }}
        onMoveGroup={(groupId, dir) => store.reorderGroup(groupId, dir)}
        onUngroupLists={(groupId) => {
          store.deleteGroup(groupId);
          showAppToast('已解散分组，组内列表已保留');
        }}
        onDeleteGroupWithLists={handleDeleteGroupWithConfirm}
        onToggleStep={store.toggleChecklistStep}
        onPromoteStep={store.promoteStepToTask}
        onMoveStep={(taskId, stepId, direction) => {
          const targetTask = db.tasks.find((t) => t.id === taskId);
          if (!targetTask) return;
          const idx = targetTask.checklistItems.findIndex((s) => s.id === stepId);
          if (idx === -1) return;
          const nextIdx = direction === 'up' ? idx - 1 : idx + 1;
          const targetStep = targetTask.checklistItems[nextIdx];
          if (targetStep) {
            store.reorderSteps(taskId, stepId, targetStep.id);
          }
        }}
        onFocusStep={(stepId) => {
          window.setTimeout(() => {
            const el = document.querySelector<HTMLInputElement>(`input[data-step-input="${stepId}"]`);
            el?.focus();
            el?.select();
          }, 20);
        }}
        onCopyStepText={(step) => {
          navigator.clipboard?.writeText(step.displayName).catch(() => {});
          showAppToast('已复制步骤内容');
        }}
        onDeleteStep={store.deleteChecklistStep}
      />

      {/* Modals */}
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        darkMode={darkMode}
        settings={db.settings}
        dbPath={store.dbPath}
        onClose={() => {
          setSettingsOpen(false);
          agent.scanClis();
        }}
        onUpdateSettings={store.updateSettings}
        onExportBackup={handleExportBackup}
        onExportMarkdown={handleExportMarkdown}
        onResetDemo={store.resetDatabase}
      />

      <AttachmentPreviewModal
        attachment={previewAttachment}
        darkMode={darkMode}
        onClose={() => setPreviewAttachment(null)}
      />

      <NoteEditorModal
        task={noteModalTask}
        darkMode={darkMode}
        accentColor={activeAccent}
        originRect={noteModalOrigin}
        onClose={() => setNoteModalTaskId(null)}
        onUpdateBody={(body) => {
          if (noteModalTask) {
            store.updateTask(noteModalTask.id, { body });
          }
        }}
        onUpdateTaskFor={(id, patch) => {
          store.updateTask(id, patch);
        }}
        snapshotMode={db.settings.noteSnapshotMode ?? 'onClose'}
        snapshotRetentionDays={db.settings.noteSnapshotRetentionDays ?? 30}
        snapshotSizeLimitMb={db.settings.snapshotSizeLimitMb ?? 0}
      />

      <TaskHistoryModal
        open={Boolean(taskHistoryId)}
        darkMode={darkMode}
        task={db.tasks.find((t) => t.id === taskHistoryId)}
        onClose={() => setTaskHistoryId(null)}
        onSaveNow={() => {
          const target = db.tasks.find((t) => t.id === taskHistoryId);
          if (target) saveTaskSnapshot(target);
        }}
        onRestore={(snapshot) => {
          if (!taskHistoryId) return;
          store.updateTask(taskHistoryId, {
            title: snapshot.title,
            body: snapshot.body,
            checklistItems: snapshot.checklistItems,
            dueDate: snapshot.dueDate,
            reminderDateTime: snapshot.reminderDateTime,
            importance: snapshot.importance,
            progress: snapshot.progress,
            status: snapshot.status,
            bodyLastModifiedDateTime: new Date().toISOString(),
          });
        }}
      />



      <RenameListModal
        list={renameModalList}
        darkMode={darkMode}
        onClose={() => setRenameModalList(null)}
        onConfirm={(lid, newName) => store.updateList(lid, { displayName: newName })}
      />

      <RenameListModal
        list={renameModalGroup}
        darkMode={darkMode}
        modalTitle="重命名任务组"
        placeholder="输入任务组名称"
        onClose={() => setRenameModalGroup(null)}
        onConfirm={(gid, newName) => store.updateGroup(gid, { displayName: newName })}
      />

      <ConfirmModal
        open={Boolean(confirmModal)}
        title={confirmModal?.title || ''}
        message={confirmModal?.message || ''}
        confirmText={confirmModal?.confirmText}
        darkMode={darkMode}
        onCancel={() => setConfirmModal(null)}
        onConfirm={() => confirmModal?.onConfirm()}
      />

      {appToast && (
        <div className="print:hidden fixed bottom-20 right-6 z-50 px-4 py-2.5 rounded-[4px] shadow-xl text-[13px] bg-[#323130] text-white border border-white/10 animate-toast-up">
          {appToast}
        </div>
      )}
    </div>
  );
}

export default App;
