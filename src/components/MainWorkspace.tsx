import React, { useRef,  useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ChevronDown,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardCopy,
  Edit3,
  Eye,
  EyeOff,
  Home,
  ImagePlus,
  Infinity as InfinityIcon,
  Lightbulb,
  List as ListIcon,
  Link2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Palette,
  Paperclip,
  Plus,
  Printer,
  Share2,
  Repeat,
  RotateCcw,
  Search,
  Settings,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppSettings,
  ListThemeId,
  RecurrencePattern,
  SmartListId,
  SortField,
  TodoList,
  TodoTask,
  TrashedTask,
  ViewPrefs,
} from '../types/todo';
import {
  addDaysStr,
  addMonthsStr,
  formatDaySectionTitle,
  formatDueDateLabel,
  formatHeaderToday,
  formatRecurrenceLabel,
  getNextWeekMondayStr,
  getTodayStr,
  getTomorrowStr,
  parseSmartDateFromTitle,
  toLocalDateStr,
} from '../utils/helpers';
import { LIST_THEMES } from '../utils/themes';
import { ActiveView } from './Sidebar';
import { DatePickerPopover } from './DatePickerPopover';
import { DueDateOptions } from './DueDateOptions';
import { TagCorrectionBubble, TagSuggestList } from './TagAssist';
import { useTagAssist } from '../hooks/useTagAssist';
import { TagSummary } from '../utils/tags';
import { normalizeProgress } from '../utils/progress';
import { TaskRow } from './TaskRow';
import { CopyMarkdownModal } from './CopyMarkdownModal';
import { useFieldUndo } from '../hooks/useFieldUndo';
import { blockReason, buildDependencyGroups, indexTasks, isBlocked } from '../utils/dependencies';
import { Virtuoso } from 'react-virtuoso';
import type { VirtuosoHandle } from 'react-virtuoso';

interface MainWorkspaceProps {
  /** 需要在主列表中定位并滚动的任务（配合 focusNonce 触发）。 */
  focusTaskId?: string;
  focusNonce?: number;
  activeView: ActiveView;
  searchQuery: string;
  lists: TodoList[];
  tasks: TodoTask[];
  trash?: TrashedTask[];
  settings: AppSettings;
  darkMode: boolean;
  smartListPrefs: Record<SmartListId, ViewPrefs>;
  selectedTaskId: string | null;
  selectedTaskIds: string[];
  suggestionsOpen: boolean;
  addInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectTask: (taskId: string, e: React.MouseEvent, visibleOrderIds: string[]) => void;
  onVisibleOrderChange?: (ids: string[]) => void;
  onSelectAllTasks: (ids: string[]) => void;
  onClearSelection: () => void;
  onBulkComplete: (ids: string[], completed: boolean) => void;
  onBulkMyDay: (ids: string[], inMyDay: boolean) => void;
  onBulkImportant: (ids: string[], important: boolean) => void;
  onBulkSetDueDate: (ids: string[], dueDate: string | null) => void;
  onBulkMoveToList: (ids: string[], listId: string) => void;
  onBulkDelete: (ids: string[]) => void;
  onNotify?: (message: string) => void;
  onTagClick: (tag: string) => void;
  allTags?: TagSummary[];
  onAddTask: (params: {
    title: string;
    listId: string;
    myDay?: boolean;
    important?: boolean;
    dueDate?: string | null;
    reminderDateTime?: string | null;
    recurrence?: RecurrencePattern | null;
  }) => void;
  onCreateTaskFromFiles?: (
    files: File[],
    params: {
      listId: string;
      myDay?: boolean;
      important?: boolean;
      dueDate?: string | null;
    }
  ) => void | Promise<void>;
  onToggleComplete: (taskId: string) => void;
  onToggleImportant: (taskId: string) => void;
  onToggleMyDay: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenGraph?: () => void;
  onTaskContextMenu: (e: React.MouseEvent, task: TodoTask) => void;
  onReorderTasks: (draggedId: string, targetId: string) => void;
  onUpdateList: (listId: string, patch: Partial<TodoList>) => void;
  onDeleteList: (listId: string) => void;
  onUpdateSmartPrefs: (smartId: SmartListId, patch: Partial<ViewPrefs>) => void;
  onToggleSuggestions: () => void;
  onPickListEmoji: (list: TodoList) => void;
  onRestoreFromTrash?: (taskIds: string[]) => void;
  onPermanentlyDeleteFromTrash?: (taskIds: string[]) => void;
  onEmptyTrash?: () => void;
  onOpenSettings?: () => void;
  miniMode: boolean;
  onToggleMiniMode: () => void;
}

const SWIPE_LABELS: Record<string, string> = {
  myDay: '☀ 我的一天',
  complete: '✓ 完成',
  important: '★ 重要',
  delete: '🗑 删除',
  none: '',
};

const SORT_LABELS: Record<SortField, string> = {
  manual: '默认顺序',
  importance: '重要性',
  dueDate: '截止日期',
  myDay: '已添加到“我的一天”',
  title: '按字母顺序',
  createdDateTime: '创建日期',
  progress: '进度',
};

// Flattened row model: every visible list (trash / planned / all / a list /
// my-day / important / completed ...) is projected into a flat row array and
// rendered by a single Virtuoso, so ANY list stays virtualized even with
// thousands of tasks — including lists created in the future.
type FlatRow =
  | { kind: 'task'; key: string; task: TodoTask }
  | { kind: 'trash'; key: string; item: TrashedTask }
  | { kind: 'custom'; key: string; node: React.ReactNode };

export const MainWorkspace: React.FC<MainWorkspaceProps> = ({
  activeView,
  focusTaskId,
  focusNonce = 0,
  searchQuery,
  lists,
  tasks,
  trash = [],
  settings,
  darkMode,
  smartListPrefs,
  selectedTaskId,
  selectedTaskIds,
  suggestionsOpen,
  addInputRef,
  onSelectTask,
  onVisibleOrderChange,
  onSelectAllTasks,
  onClearSelection,
  onBulkComplete,
  onBulkMyDay,
  onBulkImportant,
  onBulkSetDueDate,
  onBulkMoveToList,
  onBulkDelete,
  onNotify,
  onTagClick,
  allTags,
  onAddTask,
  onCreateTaskFromFiles,
  onToggleComplete,
  onToggleImportant,
  onToggleMyDay,
  onDeleteTask,
  onOpenGraph,
  onTaskContextMenu,
  onReorderTasks,
  onUpdateList,
  onDeleteList,
  onUpdateSmartPrefs,
  onToggleSuggestions,
  onPickListEmoji,
  onRestoreFromTrash,
  onPermanentlyDeleteFromTrash,
  onEmptyTrash,
  onOpenSettings,
  miniMode,
  onToggleMiniMode,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [ignoreSmartDate, setIgnoreSmartDate] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);

  // `#` autocomplete + typo suggestion for the quick add bar.
  const tagAssist = useTagAssist({
    value: newTitle,
    tags: allTags ?? [],
    onChange: (next) => setNewTitle(next),
    inputRef: addInputRef,
    aiEnabled: settings.aiEnabled !== false,
    aiContext: { title: newTitle, listName: '' },
  });
  const [draftDueDate, setDraftDueDate] = useState<string | null>(null);
  const [draftReminder, setDraftReminder] = useState<string | null>(null);
  const [draftRepeat, setDraftRepeat] = useState<RecurrencePattern | null>(null);
  const [draftListId, setDraftListId] = useState<string | null>(null);
  const [draftPopover, setDraftPopover] = useState<
    'due' | 'reminder' | 'repeat' | 'list' | null
  >(null);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkDueOpen, setBulkDueOpen] = useState(false);
  const [bulkDateAnchor, setBulkDateAnchor] = useState<{ x: number; y: number } | null>(null);
  const [draftDatePicker, setDraftDatePicker] = useState<{
    kind: 'due' | 'reminder';
    anchor: { x: number; y: number };
  } | null>(null);

  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [completedExpanded, setCompletedExpanded] = useState(true);
  const [printMode, setPrintMode] = useState(false);
  const [mdCopyOpen, setMdCopyOpen] = useState(false);
  const taskIndex = useMemo(() => indexTasks(tasks), [tasks]);
  // 从「关联任务」等地方跳转过来时，把选中任务滚动到可见区域
  useEffect(() => {
    if (!selectedTaskId) return;
    const el = document.querySelector(`.task-row[data-task-id="${selectedTaskId}"]`);
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [selectedTaskId]);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [renamingTitle, setRenamingTitle] = useState(false);
  const [renameText, setRenameText] = useState('');
  const renameUndo = useFieldUndo(renameText, setRenameText);
  const addUndo = useFieldUndo(newTitle, setNewTitle);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const wallpaperInputRef = React.useRef<HTMLInputElement | null>(null);
  const fileDragDepthRef = React.useRef(0);

  useEffect(() => {
    setRenamingTitle(false);
    setShowOptionsMenu(false);
    setShowSortMenu(false);
    setDraftListId(null);
    setDraftPopover(null);
  }, [activeView]);

  // Build the hidden print-only view only while printing; otherwise the
  // thousands of completed rows would sit in the DOM and make the page heavy.
  useEffect(() => {
    if (!printMode) return;
    const id = window.setTimeout(() => {
      try {
        window.print();
      } finally {
        window.setTimeout(() => setPrintMode(false), 300);
      }
    }, 120);
    return () => window.clearTimeout(id);
  }, [printMode]);

  // darkMode comes from App so ollow system and manual overrides apply everywhere.
  const today = getTodayStr();
  const tomorrow = getTomorrowStr();
  const listMap = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const defaultList = lists.find((l) => l.isDefault) || lists[0];

  const currentList =
    activeView.type === 'list' ? lists.find((l) => l.id === activeView.id) : undefined;

  const activePrefs =
    activeView.type === 'list' && currentList
      ? {
          themeId: currentList.themeId,
          customBgUrl: currentList.customBgUrl,
          showCompleted: currentList.showCompleted,
          sortBy: currentList.sortBy,
          sortDir: currentList.sortDir,
        }
      : activeView.type === 'smart'
      ? smartListPrefs[activeView.id]
      : {
          themeId: 'blue' as ListThemeId,
          customBgUrl: null,
          showCompleted: true,
          sortBy: 'createdDateTime' as SortField,
          sortDir: 'desc' as const,
        };

  const theme = LIST_THEMES[activePrefs.themeId] || LIST_THEMES.blue;
  const accentColor = darkMode ? theme.accentDark : theme.accent;

  const setPrefs = (patch: Partial<ViewPrefs>) => {
    if (activeView.type === 'list' && currentList) {
      onUpdateList(currentList.id, patch);
    } else if (activeView.type === 'smart') {
      onUpdateSmartPrefs(activeView.id, patch);
    }
  };

  // Determine Header Metadata
  const retentionDays =
    typeof settings.trashRetentionDays === 'number' ? settings.trashRetentionDays : 30;

  const headerInfo = useMemo(() => {
    if (activeView.type === 'trash') {
      return {
        title: '回收站',
        subtitle:
          retentionDays > 0
            ? `共 ${trash.length} 项任务 · 超过 ${retentionDays} 天自动彻底清空`
            : `共 ${trash.length} 项任务 · 当前设置为删除后直接清理`,
        icon: <Trash2 className="w-6 h-6" />,
      };
    }
    if (activeView.type === 'search') {
      return {
        title: `搜索“${searchQuery}”`,
        subtitle: '',
        icon: <Search className="w-6 h-6" />,
      };
    }
    if (activeView.type === 'smart') {
      switch (activeView.id) {
        case 'myDay':
          return {
            title: '我的一天',
            subtitle: formatHeaderToday(),
            icon: <Sun className="w-6 h-6" />,
          };
        case 'important':
          return {
            title: '重要',
            subtitle: '',
            icon: <Star className="w-6 h-6" />,
          };
        case 'planned':
          return {
            title: '计划内',
            subtitle: '',
            icon: <Calendar className="w-6 h-6" />,
          };
        case 'calendar':
          return {
            title: '日历',
            subtitle: '',
            icon: <Calendar className="w-6 h-6" />,
          };
        case 'all':
          return {
            title: '全部',
            subtitle: '',
            icon: <InfinityIcon className="w-6 h-6" />,
          };
        case 'completed':
          return {
            title: '已完成',
            subtitle: '',
            icon: <CheckCircle2 className="w-6 h-6" />,
          };
      }
    }
    return {
      title: currentList?.displayName || '任务',
      subtitle: '',
      icon: currentList?.isDefault ? (
        <Home className="w-6 h-6" />
      ) : currentList?.emoji ? (
        <span className="text-2xl leading-none">{currentList.emoji}</span>
      ) : (
        <ListIcon className="w-6 h-6" />
      ),
    };
  }, [activeView, currentList, searchQuery, trash.length, retentionDays]);

  // Filter tasks for the active view
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (activeView.type === 'trash') return [];
    if (activeView.type === 'search') {
      if (!q) return [];
      return tasks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.body.toLowerCase().includes(q) ||
          t.checklistItems.some((s) => s.displayName.toLowerCase().includes(q)) ||
          (listMap.get(t.listId)?.displayName.toLowerCase().includes(q) ?? false)
      );
    }

    if (activeView.type === 'list') {
      return tasks.filter((t) => t.listId === activeView.id);
    }

    if (activeView.type !== 'smart') {
      return [];
    }

    switch (activeView.id) {
      case 'myDay':
        return tasks.filter((t) => t.myDayDate === today);
      case 'important':
        return tasks.filter((t) => t.importance === 'high');
      case 'planned':
        return tasks.filter((t) => {
          if (!t.dueDate) return false;
          if (t.status === 'completed') {
            const completedDay = toLocalDateStr(t.completedDateTime) || t.dueDate;
            return Boolean(completedDay && completedDay >= today);
          }
          return true;
        });
      case 'calendar':
        return tasks;
      case 'all':
        return tasks;
      case 'completed':
        return tasks.filter((t) => t.status === 'completed');
    }
  }, [activeView, tasks, searchQuery, today, listMap]);

  // Sort helper
  const sortTasks = (arr: TodoTask[]) => {
    const copy = [...arr];
    const dir = activePrefs.sortDir === 'asc' ? 1 : -1;

    copy.sort((a, b) => {
      if (settings.moveStarredToTop && activePrefs.sortBy === 'manual') {
        if (a.importance === 'high' && b.importance !== 'high') return -1;
        if (a.importance !== 'high' && b.importance === 'high') return 1;
      }

      switch (activePrefs.sortBy) {
        case 'importance': {
          const score = (t: TodoTask) => (t.importance === 'high' ? 1 : 0);
          return (score(b) - score(a)) * dir;
        }
        case 'dueDate': {
          if (!a.dueDate && !b.dueDate) return 0;
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          return a.dueDate.localeCompare(b.dueDate) * dir;
        }
        case 'myDay': {
          const ma = a.myDayDate === today ? 1 : 0;
          const mb = b.myDayDate === today ? 1 : 0;
          return (mb - ma) * dir;
        }
        case 'title':
          return a.title.localeCompare(b.title, 'zh-CN') * dir;
        case 'createdDateTime':
          return a.createdDateTime.localeCompare(b.createdDateTime) * dir;
        case 'progress':
          return (normalizeProgress(a.progress) - normalizeProgress(b.progress)) * dir;
        default:
          return a.order - b.order;
      }
    });
    return copy;
  };

  // Memoized so `visibleTaskIds` (and the onVisibleOrderChange effect) stay stable
  // between re-renders instead of creating fresh arrays every render.
  // 平铺模式（关联任务关闭）下，只有标题、无日期/提醒/备注/附件的子任务不进入主列表
  const hideBareSubtasks = settings.relatedTasksEnabled === false;
  const isBareSubtask = (t: TodoTask) =>
    hideBareSubtasks &&
    (t.dependsOn || []).length > 0 &&
    !t.dueDate &&
    !t.reminderDateTime &&
    !(t.body || '').trim() &&
    (t.attachments || []).length === 0;

  const incomplete = useMemo(
    () => sortTasks(filteredTasks.filter((t) => t.status !== 'completed' && !isBareSubtask(t))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredTasks, activePrefs.sortBy, activePrefs.sortDir, settings.moveStarredToTop, settings.relatedTasksEnabled, today]
  );
  const completed = useMemo(
    () => sortTasks(filteredTasks.filter((t) => t.status === 'completed' && !isBareSubtask(t))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredTasks, activePrefs.sortBy, activePrefs.sortDir, settings.moveStarredToTop, today]
  );

  // Planned view grouping: per-day sections for the next two weeks, "稍晚" beyond that.
  // The bucket date is the EARLIER of due date and reminder date, so a reminder that
  // fires today surfaces under "今天" even when the task is due tomorrow.
  const plannedSections = useMemo(() => {
    if (!(activeView.type === 'smart' && activeView.id === 'planned')) return [];
    const horizon = addMonthsStr(today, 2);
    const plannedPool = activePrefs.showCompleted ? [...incomplete, ...completed] : incomplete;

    const anchorOf = (task: TodoTask): string | null => {
      const due = task.dueDate || null;
      const reminder = task.reminderDateTime ? task.reminderDateTime.slice(0, 10) : null;
      if (due && reminder) return due < reminder ? due : reminder;
      return due || reminder;
    };
    // Tasks with a reminder come first (earliest reminder first); the rest keep the sort.
    const sortSection = (items: TodoTask[]): TodoTask[] =>
      [...items].sort((a, b) => {
        const ra = a.reminderDateTime ? new Date(a.reminderDateTime).getTime() : null;
        const rb = b.reminderDateTime ? new Date(b.reminderDateTime).getTime() : null;
        if (ra !== null && rb !== null) return ra - rb;
        if (ra !== null) return -1;
        if (rb !== null) return 1;
        return 0;
      });

    const overdue: TodoTask[] = [];
    const dueToday: TodoTask[] = [];
    const dueTomorrow: TodoTask[] = [];
    const later: TodoTask[] = [];
    const byDate = new Map<string, TodoTask[]>();

    for (const task of plannedPool) {
      const anchor = anchorOf(task);
      if (!anchor) continue;
      if (anchor < today) overdue.push(task);
      else if (anchor === today) dueToday.push(task);
      else if (anchor === tomorrow) dueTomorrow.push(task);
      else if (anchor > horizon) later.push(task);
      else {
        const bucket = byDate.get(anchor);
        if (bucket) bucket.push(task);
        else byDate.set(anchor, [task]);
      }
    }

    const daySections = Array.from(byDate.entries())
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([date, items]) => ({
        key: `day:${date}`,
        title: formatDaySectionTitle(date),
        items: sortSection(items),
      }));

    return [
      {
        key: 'overdue',
        title: '已逾期',
        items: sortSection(overdue),
        isOverdue: overdue.some((t) => t.status !== 'completed'),
      },
      { key: 'today', title: '今天', items: sortSection(dueToday) },
      { key: 'tomorrow', title: '明天', items: sortSection(dueTomorrow) },
      ...daySections,
      { key: 'later', title: '稍晚', items: sortSection(later) },
    ].filter((sec) => sec.items.length > 0);
  }, [activeView, incomplete, completed, activePrefs.showCompleted, today, tomorrow]);

  // 一键展开 / 一键折叠所有分组与关联链
  const expandAllSections = () => setCollapsedSections({});
  const collapseAllSections = () => {
    const next: Record<string, boolean> = {};
    plannedSections.forEach((sec) => {
      next[sec.key] = true;
    });
    for (const t of tasks) {
      if (tasks.some((x) => (x.dependsOn || []).includes(t.id))) next['chain:' + t.id] = true;
    }
    setCollapsedSections(next);
  };

  // "All" view grouping by list
  const allListSections = useMemo(() => {
    if (!(activeView.type === 'smart' && activeView.id === 'all')) return [];
    const grouped = new Map<string, TodoTask[]>();
    for (const t of incomplete) {
      const arr = grouped.get(t.listId) || [];
      arr.push(t);
      grouped.set(t.listId, arr);
    }
    return lists
      .filter((l) => (grouped.get(l.id)?.length || 0) > 0)
      .map((l) => ({
        list: l,
        items: grouped.get(l.id)!,
      }));
  }, [activeView, incomplete, lists]);

  const sortedTrash = useMemo(
    () => [...trash].sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt)),
    [trash]
  );

  const visibleTaskIds = useMemo(() => {
    if (activeView.type === 'trash') {
      return sortedTrash.map((t) => t.id);
    }
    if (activeView.type === 'smart' && activeView.id === 'planned') {
      return plannedSections.flatMap((s) => s.items.map((t) => t.id));
    }
    if (activeView.type === 'smart' && activeView.id === 'all') {
      const ids = allListSections.flatMap((s) => s.items.map((t) => t.id));
      if (activePrefs.showCompleted) ids.push(...completed.map((t) => t.id));
      return ids;
    }
    if (activeView.type === 'smart' && activeView.id === 'completed') {
      return completed.map((t) => t.id);
    }
    const ids = incomplete.map((t) => t.id);
    if (activePrefs.showCompleted) ids.push(...completed.map((t) => t.id));
    return ids;
  }, [
    activeView,
    sortedTrash,
    plannedSections,
    allListSections,
    incomplete,
    completed,
    activePrefs.showCompleted,
  ]);

  useEffect(() => {
    onVisibleOrderChange?.(visibleTaskIds);
  }, [visibleTaskIds, onVisibleOrderChange]);

  const smartDateMatch = useMemo(() => {
    if (!(settings.smartDateRecognition ?? true) || ignoreSmartDate || draftDueDate) {
      return null;
    }
    return parseSmartDateFromTitle(newTitle);
  }, [newTitle, settings.smartDateRecognition, ignoreSmartDate, draftDueDate]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const targetListId =
      draftListId ||
      (activeView.type === 'list' && currentList
        ? currentList.id
        : defaultList?.id || lists[0]?.id);

    if (!targetListId) return;

    const finalTitle = smartDateMatch ? smartDateMatch.cleanTitle : newTitle.trim();
    const resolvedDueDate =
      draftDueDate ??
      smartDateMatch?.dueDate ??
      (activeView.type === 'smart' && activeView.id === 'planned' ? today : null);

    onAddTask({
      title: finalTitle,
      listId: targetListId,
      myDay: activeView.type === 'smart' && activeView.id === 'myDay',
      important: activeView.type === 'smart' && activeView.id === 'important',
      dueDate: resolvedDueDate,
      reminderDateTime: draftReminder,
      recurrence: draftRepeat,
    });

    setNewTitle('');
    setIgnoreSmartDate(false);
    setDraftDueDate(null);
    setDraftReminder(null);
    setDraftRepeat(null);
    setDraftPopover(null);
  };

  const handleWallpaperUpload = async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch('/api/wallpapers', { method: 'POST', body: formData });
      if (res.ok) {
        const data = (await res.json()) as { url: string };
        setPrefs({ customBgUrl: data.url });
        showToast('已更新列表自定义壁纸');
      }
    } catch {
      showToast('上传壁纸失败');
    }
  };

  const canAddTask =
    activeView.type !== 'search' &&
    activeView.type !== 'trash' &&
    !(activeView.type === 'smart' && activeView.id === 'completed');

  const showListBadge = activeView.type !== 'list';
  const showMyDayBadge = !(activeView.type === 'smart' && activeView.id === 'myDay');

  const virtuosoRef = useRef<VirtuosoHandle | null>(null);



  const flatRowsRef = useRef<FlatRow[]>([]);

  const toggleSection = (key: string) =>
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const showToast = (msg: string) => {
    setCopyToast(msg);
    window.setTimeout(() => {
      setCopyToast((cur) => (cur === msg ? null : cur));
    }, 3000);
  };

  const handleCopyTodayCompletedMarkdown = async () => {
    setShowOptionsMenu(false);

    const toLocalDateStr = (iso: string): string => {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
    };

    const formatCnHeadingDate = (dateStr: string): string => {
      const [y, m, d] = dateStr.split('-').map(Number);
      return `${y}年${m}月${d}日`;
    };

    const todayCompleted = filteredTasks.filter(
      (t) =>
        t.status === 'completed' &&
        t.completedDateTime &&
        toLocalDateStr(t.completedDateTime) === today
    );

    if (todayCompleted.length === 0) {
      showToast('当前列表今天暂无已完成任务');
      return;
    }

    const lines: string[] = [`### ${formatCnHeadingDate(today)}`, ''];

    for (const task of todayCompleted) {
      lines.push(`- ${task.title}`);

      const noteLines = task.body.trim() ? task.body.trim().split(/\r?\n/) : [];
      const stepLines = task.checklistItems.map(
        (step) => `- [${step.isChecked ? 'x' : ' '}] ${step.displayName}`
      );
      const detailLines = [...noteLines, ...stepLines];

      if (detailLines.length > 0) {
        lines.push('');
        for (const line of detailLines) {
          lines.push(line.trim() === '' ? '  >' : `  > ${line}`);
        }
      }

      lines.push('');
    }

    const markdown = lines.join('\n').trimEnd() + '\n';

    try {
      await navigator.clipboard.writeText(markdown);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = markdown;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }

    showToast(`已复制 ${todayCompleted.length} 条今日已完成任务（Markdown 格式）`);
  };

  const buildTaskRow = (
    task: TodoTask,
    animateEnter: boolean,
    extras?: { childCount?: number; childrenOpen?: boolean; onToggleChildren?: () => void }
  ) => (
    <TaskRow
      key={task.id}
      task={task}
      list={listMap.get(task.listId)}
      showProgress={settings.showProgress !== false}
      isSelected={selectedTaskId === task.id}
      isMultiSelected={selectedTaskIds.includes(task.id)}
      showListBadge={showListBadge}
      showMyDayBadge={showMyDayBadge}
      darkMode={darkMode}
      compactMode={settings.compactMode}
      accentColor={accentColor}
      animateEnter={animateEnter}
      childCount={extras?.childCount}
      childrenOpen={extras?.childrenOpen}
      onToggleChildren={extras?.onToggleChildren}
      onSelect={(e) => onSelectTask(task.id, e, visibleTaskIds)}
      onToggleComplete={() => onToggleComplete(task.id)}
      onToggleImportant={() => onToggleImportant(task.id)}
      onTagClick={onTagClick}
      swipeLeftLabel={SWIPE_LABELS[settings.swipeLeftAction || 'myDay'] || ''}
      swipeRightLabel={SWIPE_LABELS[settings.swipeRightAction || 'delete'] || ''}
      swipeInvert={settings.swipeInvert === true}
      swipeLeftAction={settings.swipeLeftAction || 'myDay'}
      swipeRightAction={settings.swipeRightAction || 'delete'}
      onSwipe={(direction) => {
        const action =
          direction === 'left'
            ? settings.swipeLeftAction || 'myDay'
            : settings.swipeRightAction || 'delete';
        if (action === 'none') return;
        if (action === 'myDay') {
          onToggleMyDay(task.id);
          showToast('已切换「我的一天」');
        } else if (action === 'complete') {
          onToggleComplete(task.id);
          showToast('已切换完成状态');
        } else if (action === 'important') {
          onToggleImportant(task.id);
          showToast('已切换重要标记');
        } else if (action === 'delete') {
          // 走确认流程，结果由确认框回调提示
          onDeleteTask(task.id);
        }
      }}      onContextMenu={(e) => onTaskContextMenu(e, task)}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/task-id', task.id);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const draggedId = e.dataTransfer.getData('text/task-id');
        if (draggedId && draggedId !== task.id) {
          onReorderTasks(draggedId, task.id);
        }
      }}
    />
  );
  const renderTaskRow = (task: TodoTask) => buildTaskRow(task, true);
  // Virtualized lists disable the per-row enter animation so fast scrolling stays jank-free.
  const renderTaskRowNoAnim = (task: TodoTask) => buildTaskRow(task, false);

  const renderPrintTask = (task: TodoTask) => {
    const isCompleted = task.status === 'completed';
    const isImportant = task.importance === 'high';
    const dueInfo = formatDueDateLabel(task.dueDate);
    const recLabel = formatRecurrenceLabel(task.recurrence);
    const srcList = listMap.get(task.listId);

    return (
      <div
        key={task.id}
        className="print-task-item py-2.5 border-b border-[#edebe9] flex items-start gap-3"
      >
        {/* Checkbox icon */}
        <span
          className={`mt-0.5 w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center shrink-0 text-[10px] font-bold ${
            isCompleted
              ? 'border-[#2564cf] bg-[#2564cf] text-white'
              : 'border-[#605e5c] text-transparent'
          }`}
        >
          ✓
        </span>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <span
              className={`text-[14px] leading-snug ${
                isCompleted ? 'line-through text-[#8a8886]' : 'text-[#1b1a19] font-medium'
              }`}
            >
              {task.title}
            </span>
            {isImportant && (
              <span className="text-[12px] text-[#2564cf] font-semibold shrink-0">★ 重要</span>
            )}
          </div>

          {/* Metadata */}
          {(showListBadge && srcList) ||
          task.dueDate ||
          task.recurrence ||
          task.categories.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] text-[#605e5c]">
              {showListBadge && srcList && (
                <span>
                  列表：{srcList.emoji ? `${srcList.emoji} ` : ''}
                  {srcList.displayName}
                </span>
              )}
              {task.dueDate && (
                <span className={dueInfo.isOverdue && !isCompleted ? 'text-[#c50f1f] font-medium' : ''}>
                  截止：{dueInfo.label} ({task.dueDate})
                </span>
              )}
              {task.recurrence && <span>重复：{recLabel}</span>}
            </div>
          ) : null}

          {/* Steps */}
          {task.checklistItems.length > 0 && (
            <ul className="mt-1.5 pl-1 space-y-1">
              {task.checklistItems.map((step) => (
                <li
                  key={step.id}
                  className={`flex items-center gap-2 text-[12px] ${
                    step.isChecked ? 'line-through text-[#8a8886]' : 'text-[#323130]'
                  }`}
                >
                  <span className="text-[11px]">{step.isChecked ? '☑' : '☐'}</span>
                  <span>{step.displayName}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Notes */}
          {task.body.trim().length > 0 && (
            <div className="mt-1.5 text-[12px] text-[#605e5c] whitespace-pre-wrap leading-relaxed pl-2 border-l-2 border-[#edebe9]">
              {task.body}
            </div>
          )}
        </div>
      </div>
    );
  };

  // ---- Shared renderers + flattened rows for the virtualized list ----
  const renderSectionHeader = (
    title: React.ReactNode,
    count: number,
    collapsed: boolean,
    onToggle: () => void,
    overdue = false
  ) => (
    <button
      type="button"
      onClick={onToggle}
      className={`flex items-center gap-2 mb-2 px-1 py-1 rounded text-[14px] font-semibold cursor-pointer transition-colors ${
        overdue ? 'text-[#d13438]' : darkMode ? 'text-[#e1dfdd]' : 'text-[#323130]'
      }`}
    >
      <ChevronRight
        className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          collapsed ? '' : 'rotate-90'
        }`}
      />
      <span>{title}</span>
      <span className="text-[12px] font-normal text-[#8a8886]">{count}</span>
    </button>
  );

  const renderCompletedHeader = () => (
    <button
      type="button"
      onClick={() => setCompletedExpanded((v) => !v)}
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[4px] text-[13px] font-semibold mb-2 cursor-pointer transition-colors ${
        darkMode
          ? 'bg-[#252423] text-[#e1dfdd] hover:bg-[#323130]'
          : 'bg-white/85 text-[#323130] hover:bg-white shadow-xs'
      }`}
    >
      <ChevronRight
        className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          completedExpanded ? 'rotate-90' : ''
        }`}
      />
      <span>已完成</span>
      <span className="text-[#8a8886] font-normal">{completed.length}</span>
    </button>
  );

  const renderTrashItem = (item: TrashedTask) => {
    const deletedMs = Date.parse(item.deletedAt);
    const remainDays =
      retentionDays > 0 && !Number.isNaN(deletedMs)
        ? Math.max(
            0,
            Math.ceil(
              (deletedMs + retentionDays * 24 * 60 * 60 * 1000 - Date.now()) /
                (24 * 60 * 60 * 1000)
            )
          )
        : 0;
    const deletedStr = Number.isNaN(deletedMs)
      ? item.deletedAt
      : new Date(deletedMs).toLocaleString('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
    const isTrashSelected = selectedTaskIds.includes(item.id);
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelectTask(item.id, e, visibleTaskIds);
        }}
        className={`group flex items-center justify-between gap-3 px-4 py-3 rounded-[4px] border shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors select-none cursor-pointer ${
          isTrashSelected
            ? darkMode
              ? 'bg-[#2564cf]/25 border-[#78a5f2] text-[#f3f2f1]'
              : 'bg-[#deecf9] border-[#2564cf] text-[#323130]'
            : darkMode
            ? 'bg-[#252423] hover:bg-[#2d2c2b] border-[#323130] text-[#f3f2f1]'
            : 'bg-white hover:bg-[#faf9f8] border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div
            className={`text-[14px] font-medium truncate ${
              item.status === 'completed' ? 'line-through text-[#8a8886]' : ''
            }`}
          >
            {item.title}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[12px] text-[#8a8886]">
            <span>
              原列表：{item.originalListName || listMap.get(item.listId)?.displayName || '任务'}
            </span>
            <span>删除于 {deletedStr}</span>
            {retentionDays > 0 && (
              <span className={remainDays <= 2 ? 'text-[#d13438] font-medium' : undefined}>
                {remainDays === 0 ? '即将自动清理' : `${remainDays} 天后自动清理`}
              </span>
            )}
            {item.attachments.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <Paperclip className="w-3 h-3" />
                {item.attachments.length} 个附件
              </span>
            )}
          </div>
        </div>
        <div
          className="flex items-center gap-1.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onRestoreFromTrash?.([item.id])}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded text-[12px] font-medium bg-[#2564cf]/12 text-[#2564cf] dark:text-[#78a5f2] hover:bg-[#2564cf]/20 transition-colors cursor-pointer"
            title="还原任务及其附件"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>还原</span>
          </button>
          <button
            type="button"
            onClick={() => onPermanentlyDeleteFromTrash?.([item.id])}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded text-[12px] font-medium bg-[#d13438]/12 text-[#d13438] hover:bg-[#d13438]/20 transition-colors cursor-pointer"
            title="彻底删除任务及对应本地附件"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>彻底删除</span>
          </button>
        </div>
      </div>
    );
  };

  const flatRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    const pushTask = (t: TodoTask) => rows.push({ kind: 'task', key: `t:${t.id}`, task: t });
    const pushCustom = (key: string, node: React.ReactNode) =>
      rows.push({ kind: 'custom', key, node });

    /**
     * 关联任务按先后折叠在一起：默认只显示当前可做的那一件，完成一件后自动显示下一件；
     * 点分组头可展开整条链。
     */
    const depById = indexTasks(tasks);
    const pushLinkedGroups = (sectionKey: string, items: TodoTask[]) => {
      const groups = buildDependencyGroups(items);
      if (groups.length === 0) {
        items.forEach(pushTask);
        return;
      }
      const groupOf = new Map<string, TodoTask[]>();
      for (const group of groups) for (const t of group) groupOf.set(t.id, group);
      const rendered = new Set<string>();
      for (const item of items) {
        const group = groupOf.get(item.id);
        if (!group) {
          pushTask(item);
          continue;
        }
        const groupKey = 'dep:' + sectionKey + ':' + group.map((t) => t.id).join(',');
        if (rendered.has(groupKey)) continue;
        rendered.add(groupKey);
        const open = Boolean(collapsedSections['open:' + groupKey]);
        const doneCount = group.filter((t) => t.status === 'completed').length;
        pushCustom(
          groupKey + '-header',
          renderSectionHeader(
            <>
              <Link2 className="w-3.5 h-3.5 inline-block mr-1" />
              关联任务 · 已完成 {doneCount}/{group.length}
            </>,
            group.length,
            !open,
            () => toggleSection('open:' + groupKey)
          )
        );
        const visible = open
          ? group
          : group.filter((t) => t.status !== 'completed' && !isBlocked(t, depById));
        visible.forEach(pushTask);
      }
    };

    if (activeView.type === 'trash') {
      if (sortedTrash.length === 0) {
        pushCustom(
          'trash-empty',
          <div className="text-center py-20 space-y-2">
            <div className="text-[15px] font-medium text-[#8a8886]">回收站是空的</div>
            <div className="text-[13px] text-[#a19f9d]">
              {retentionDays > 0
                ? `删除的任务及对应附件会暂存于此，超过 ${retentionDays} 天后自动彻底清空。`
                : '当前已设为立即彻底删除；可在设置中调整回收站保留期限。'}
            </div>
          </div>
        );
      } else {
        sortedTrash.forEach((item) => rows.push({ kind: 'trash', key: `x:${item.id}`, item }));
      }
      return rows;
    }

    if (activeView.type === 'smart' && activeView.id === 'all') {
      if (allListSections.length === 0 && !(activePrefs.showCompleted && completed.length > 0)) {
        pushCustom(
          'all-empty',
          <div className="text-center py-16 text-[14px] text-[#8a8886]">所有任务都已完成 🎉</div>
        );
      }
      allListSections.forEach((sec) => {
        const secKey = `all:${sec.list.id}`;
        const isCollapsed = Boolean(collapsedSections[secKey]);
        pushCustom(
          secKey,
          renderSectionHeader(
            <>
              {sec.list.emoji ? `${sec.list.emoji} ` : ''}
              {sec.list.displayName}
            </>,
            sec.items.length,
            isCollapsed,
            () => toggleSection(secKey)
          )
        );
        if (!isCollapsed) sec.items.forEach(pushTask);
      });
      if (activePrefs.showCompleted && completed.length > 0) {
        pushCustom('completed-header', <div className="pt-2">{renderCompletedHeader()}</div>);
        if (completedExpanded) completed.forEach(pushTask);
      }
      return rows;
    }

    if (activeView.type === 'smart' && activeView.id === 'planned') {
      if (plannedSections.length === 0) {
        pushCustom(
          'planned-empty',
          <div className="text-center py-16 text-[14px] text-[#8a8886]">
            {activePrefs.showCompleted
              ? '当前没有设置了截止日期的任务。'
              : '当前没有设置了截止日期的未完成任务。'}
          </div>
        );
      }
      // 计划内：关联任务折叠在当前主任务下面。完成一件后自动由下一件当主任务，
      // 已完成的排在组末（例如 A→B→C，完成 A 后显示 B 主、C 缩进、A 在最后）
      // 用全部任务建链：子任务即使没有截止/提醒日期，也会跟着父任务一起显示
      const plannedAll = tasks;
      const chains = settings.relatedTasksEnabled !== false ? buildDependencyGroups(plannedAll) : [];
      const chainOf = new Map<string, TodoTask[]>();
      for (const chain of chains) for (const t of chain) chainOf.set(t.id, chain);
      const renderedChain = new Set<string>();

      plannedSections.forEach((sec) => {
        const isCollapsed = Boolean(collapsedSections[sec.key]);
        pushCustom(
          sec.key,
          renderSectionHeader(sec.title, sec.items.length, isCollapsed, () => toggleSection(sec.key), sec.isOverdue)
        );
        if (isCollapsed) return;
        for (const item of sec.items) {
          const chain = chainOf.get(item.id);
          if (!chain) {
            pushTask(item);
            continue;
          }
          const lead = chain.find((t) => t.status !== 'completed') ?? chain[0];
          if (renderedChain.has(lead.id)) continue;
          if (!chain.some((t) => sec.items.some((it) => it.id === t.id))) continue;
          renderedChain.add(lead.id);
          const timeOf = (t: TodoTask) =>
            t.reminderDateTime || t.dueDate || t.createdDateTime || '';
          const sortGroup = (items: TodoTask[]) =>
            items.slice().sort((a, b) => {
              if (lead.subtaskManualOrder) return a.order - b.order;
              const ta = timeOf(a);
              const tb = timeOf(b);
              if (ta === tb) return a.order - b.order;
              return ta.localeCompare(tb);
            });
          // 未完成在前、已完成在最后（两组各自排序，不能混在一起排）
          const rest = [
            ...sortGroup(chain.filter((t) => t.id !== lead.id && t.status !== 'completed')),
            ...sortGroup(chain.filter((t) => t.status === 'completed')),
          ];
          const openKey = 'chain:' + lead.id;
          const open = collapsedSections[openKey] !== true;
          pushCustom(
            'chain-lead:' + lead.id,
            buildTaskRow(lead, false, {
              childCount: rest.length,
              childrenOpen: open,
              onToggleChildren: () => toggleSection(openKey),
            })
          );
          if (rest.length === 0) continue;
          if (open) {
            for (const rel of rest) {
              pushCustom(
                'chain-row:' + rel.id,
                <div className="ml-6 border-l border-dashed border-[#d1cfcd] dark:border-[#4a4a49] pl-2">
                  {buildTaskRow(rel, false)}
                </div>
              );
            }
          }
        }
      });
      return rows;
    }

    if (activeView.type === 'smart' && activeView.id === 'completed') {
      if (completed.length === 0) {
        pushCustom(
          'completed-empty',
          <div className="text-center py-16 text-[14px] text-[#8a8886]">还没有已完成的任务。</div>
        );
      } else {
        completed.forEach(pushTask);
      }
      return rows;
    }

    // Default: a specific list / 我的一天 / 重要 / 搜索
    incomplete.forEach(pushTask);
    if (incomplete.length === 0 && completed.length === 0) {
      pushCustom(
        'default-empty',
        <div className="text-center py-16 space-y-2">
          <div className="text-[15px] font-medium text-[#8a8886]">
            {activeView.type === 'search'
              ? '未找到匹配的任务'
              : activeView.type === 'smart' && activeView.id === 'myDay'
              ? '专注于今天最重要的事项'
              : '这里暂时没有任务'}
          </div>
          <div className="text-[13px] text-[#a19f9d]">
            {activeView.type === 'smart' && activeView.id === 'myDay'
              ? '点击右上角“建议”可将待办事项快速加入今天，或直接在下方输入添加。'
              : activeView.type === 'search'
              ? '尝试换个关键词搜索任务标题、备注或步骤。'
              : '在下方输入框中键入内容即可快速创建任务。'}
          </div>
        </div>
      );
    }
    if (activePrefs.showCompleted && completed.length > 0) {
      pushCustom('completed-header', <div className="pt-2">{renderCompletedHeader()}</div>);
      if (completedExpanded) completed.forEach(pushTask);
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeView,
    sortedTrash,
    plannedSections,
    allListSections,
    incomplete,
    completed,
    collapsedSections,
    completedExpanded,
    activePrefs.showCompleted,
    retentionDays,
    darkMode,
    selectedTaskId,
    selectedTaskIds,
    settings.relatedTasksEnabled,
  ]);

  // 选中任务后让虚拟列表滚动到该行
  useEffect(() => {
    if (!focusTaskId) return;
    const index = flatRows.findIndex((row) => row.kind === 'task' && row.task.id === focusTaskId);
    if (index < 0) return;
    const timer = window.setTimeout(() => {
      virtuosoRef.current?.scrollToIndex({ index, align: 'center', behavior: 'smooth' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [focusTaskId, focusNonce, flatRows]);

  // FLIP: smoothly animate rows when the list order changes (e.g. after a bulk due-date change).
  const listScrollRef = React.useRef<HTMLDivElement | null>(null);
  const rowRectsRef = React.useRef(new Map<string, DOMRect>());
  const rowsSignatureRef = React.useRef('');

  useLayoutEffect(() => {
    const container = listScrollRef.current;
    if (!container) return;
    const signature = flatRows.map((row) => row.key).join('|');
    const prevRects = rowRectsRef.current;
    const elements = Array.from(
      container.querySelectorAll<HTMLElement>('.task-row[data-task-id]')
    );
    const nextRects = new Map<string, DOMRect>();
    for (const el of elements) {
      const id = el.dataset.taskId;
      if (id) nextRects.set(id, el.getBoundingClientRect());
    }
    if (signature !== rowsSignatureRef.current && prevRects.size > 0) {
      for (const el of elements) {
        const id = el.dataset.taskId;
        if (!id) continue;
        const prev = prevRects.get(id);
        const next = nextRects.get(id);
        if (!prev || !next) continue;
        const dy = prev.top - next.top;
        if (Math.abs(dy) < 2) continue;
        el.style.transition = 'none';
        el.style.transform = `translateY(${dy}px)`;
        el.style.zIndex = '1';
        void el.offsetHeight;
        window.requestAnimationFrame(() => {
          el.style.transition = 'transform 260ms cubic-bezier(0.22,1,0.36,1)';
          el.style.transform = 'translateY(0)';
          window.setTimeout(() => {
            el.style.transition = '';
            el.style.transform = '';
            el.style.zIndex = '';
          }, 320);
        });
      }
    }
    rowRectsRef.current = nextRects;
    rowsSignatureRef.current = signature;
  }, [flatRows]);

  const renderFlatRow = (row: FlatRow) => {
    if (row.kind === 'task') {
      return <div className="px-10 py-[1px]">{renderTaskRowNoAnim(row.task)}</div>;
    }
    if (row.kind === 'trash') {
      return <div className="px-10 py-[1px]">{renderTrashItem(row.item)}</div>;
    }
    return <div className="px-10">{row.node}</div>;
  };
  const hasCustomBg = Boolean(activePrefs.customBgUrl);
  const canDropFilesToCreateTask = Boolean(
    onCreateTaskFromFiles && activeView.type !== 'trash'
  );
  const isExternalFileDrag = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types || []).includes('Files') &&
    !Array.from(e.dataTransfer?.types || []).includes('text/task-id') &&
    !Array.from(e.dataTransfer?.types || []).includes('text/list-id');

  return (
    <main
      className="flex-1 min-w-0 flex flex-col relative overflow-hidden transition-colors print:overflow-visible print:block print:!bg-white print:!bg-none print:text-[#1b1a19]"
      style={
        hasCustomBg
          ? {
              backgroundImage: `url("${activePrefs.customBgUrl}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : {
              background: darkMode ? theme.pageBgDark : theme.pageBg,
            }
      }
      onDragEnter={(e) => {
        if (!canDropFilesToCreateTask || !isExternalFileDrag(e)) return;
        e.preventDefault();
        fileDragDepthRef.current += 1;
        setIsFileDragOver(true);
      }}
      onDragOver={(e) => {
        if (!canDropFilesToCreateTask || !isExternalFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        if (!isFileDragOver) setIsFileDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!canDropFilesToCreateTask || !isExternalFileDrag(e)) return;
        fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
        if (fileDragDepthRef.current === 0) {
          setIsFileDragOver(false);
        }
      }}
      onDrop={(e) => {
        if (!canDropFilesToCreateTask || !e.dataTransfer?.files?.length) return;
        e.preventDefault();
        e.stopPropagation();
        fileDragDepthRef.current = 0;
        setIsFileDragOver(false);
        const files = Array.from(e.dataTransfer.files);
        const targetListId = currentList
          ? currentList.id
          : defaultList?.id || 'list_default_tasks';
        onCreateTaskFromFiles?.(files, {
          listId: targetListId,
          myDay: activeView.type === 'smart' && activeView.id === 'myDay',
          important: activeView.type === 'smart' && activeView.id === 'important',
          dueDate:
            activeView.type === 'smart' && activeView.id === 'planned' ? today : draftDueDate,
        });
      }}
      onClick={() => {
        setShowSortMenu(false);
        setShowOptionsMenu(false);
        setDraftPopover(null);
        setBulkMoveOpen(false);
      }}
    >
      {isFileDragOver && canDropFilesToCreateTask && (
        <div className="absolute inset-3 z-40 rounded-xl border-2 border-dashed border-[#2564cf] bg-[#eff6fc]/92 dark:bg-[#1b1a19]/92 backdrop-blur-[2px] flex items-center justify-center pointer-events-none animate-fade-scale">
          <div
            className={`px-6 py-4 rounded-xl border shadow-xl flex items-center gap-3 ${
              darkMode
                ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
                : 'bg-white border-[#edebe9] text-[#323130]'
            }`}
          >
            <Paperclip className="w-6 h-6 text-[#2564cf] shrink-0" />
            <div>
              <div className="text-[14px] font-semibold">
                松开鼠标即可根据文件新建任务并添加附件
              </div>
              <div className="text-[12px] text-[#8a8886]">
                将自动以文件名作为任务标题，并把文件保存至当前任务的本地附件中
              </div>
            </div>
          </div>
        </div>
      )}
      <div
        className={`flex-1 min-h-0 flex flex-col print:hidden ${
          hasCustomBg ? (darkMode ? 'bg-black/55' : 'bg-white/55 backdrop-blur-[1px]') : ''
        }`}
      >
      {/* Dynamic List Header Banner (Microsoft To Do style) */}
      <div
        className={`px-10 pt-5 pb-4 shrink-0 relative z-30 transition-[background,color] duration-300 ease-out ${
          darkMode && !hasCustomBg ? 'border-b border-[#292827]' : ''
        }`}
        style={{
          background: hasCustomBg
            ? 'rgba(0, 0, 0, 0.32)'
            : darkMode
            ? '#1b1a19'
            : activeView.type === 'trash'
            ? 'linear-gradient(135deg, #52504e 0%, #6b6966 100%)'
            : theme.headerBg,
          color: darkMode ? '#f3f2f1' : theme.headerText,
        }}
      >
        {/* Subtle Scenic SVG Wave Decoration (light mode only, matching Microsoft To Do) */}
        {!darkMode && theme.isScenic && (
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <svg
              className="absolute right-0 bottom-0 h-full w-72 opacity-20"
              viewBox="0 0 300 120"
              preserveAspectRatio="none"
            >
              <path d="M0,120 C70,50 150,95 300,25 L300,120 Z" fill="white" />
              <circle cx="240" cy="34" r="18" fill="white" />
            </svg>
          </div>
        )}

        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span
                className="shrink-0 cursor-pointer"
                onClick={() => {
                  if (currentList && !currentList.isDefault) {
                    onPickListEmoji(currentList);
                  }
                }}
                title={currentList && !currentList.isDefault ? '点击更换图标' : undefined}
              >
                {headerInfo.icon}
              </span>

              {renamingTitle && currentList ? (
                <input
                  autoFocus
                  value={renameText}
                  onChange={(e) => renameUndo.apply(e.target.value)}
                  onBlur={() => {
                    if (renameText.trim()) {
                      onUpdateList(currentList.id, { displayName: renameText.trim() });
                    }
                    setRenamingTitle(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (renameText.trim()) {
                        onUpdateList(currentList.id, { displayName: renameText.trim() });
                      }
                      setRenamingTitle(false);
                    } else if (e.key === 'Escape') {
                      setRenamingTitle(false);
                    }
                  }}
                  className="text-[22px] font-bold bg-white/20 px-2 py-0.5 rounded outline-none text-white"
                />
              ) : (
                <h1
                  onDoubleClick={() => {
                    if (currentList && !currentList.isDefault) {
                      setRenameText(currentList.displayName);
                      setRenamingTitle(true);
                    }
                  }}
                  className="text-[22px] font-bold tracking-tight truncate"
                >
                  {headerInfo.title}
                </h1>
              )}
            </div>

            {headerInfo.subtitle && (
              <div className="text-[13px] text-white/90 mt-0.5">{headerInfo.subtitle}</div>
            )}
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-1.5 relative" onClick={(e) => e.stopPropagation()}>
            {activeView.type === 'trash' && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenSettings?.()}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[13px] bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
                  title="设置回收站自动清空期限"
                >
                  <Settings className="w-4 h-4" />
                  <span className="hidden sm:inline">保留期限</span>
                </button>
                {trash.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onEmptyTrash?.()}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[13px] bg-[#c4314b]/85 hover:bg-[#c4314b] text-white transition-colors cursor-pointer"
                    title="彻底清空回收站中所有任务及其附件"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>清空回收站</span>
                  </button>
                )}
              </>
            )}

            {activeView.type === 'smart' && activeView.id === 'myDay' && (
              <button
                type="button"
                onClick={onToggleSuggestions}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[13px] transition-colors cursor-pointer ${
                  suggestionsOpen ? 'bg-white/28' : 'bg-white/15 hover:bg-white/25'
                }`}
              >
                <Lightbulb className="w-4 h-4" />
                <span className="hidden sm:inline">建议</span>
              </button>
            )}

            {/* Mini Window Button */}
            {activeView.type !== 'search' && activeView.type !== 'trash' && (
              <button
                type="button"
                onClick={onToggleMiniMode}
                title={miniMode ? '退出小窗' : '小窗模式'}
                className="p-1.5 rounded bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
              >
                {miniMode ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
              </button>
            )}

            {/* List Options (...) Button */}
            {activeView.type !== 'search' && activeView.type !== 'trash' && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowOptionsMenu((v) => !v);
                    setShowSortMenu(false);
                  }}
                  title="列表选项"
                  className="p-1.5 rounded bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {showOptionsMenu && (
                  <div
                    className={`absolute right-0 mt-1.5 w-64 rounded-[4px] shadow-xl border py-2 z-40 animate-fade-scale ${
                      darkMode
                        ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                        : 'bg-white border-[#edebe9] text-[#323130]'
                    }`}
                  >
                    {/* 展开 / 折叠 */}
                    <div className="px-3.5 pb-2.5 border-b border-[#edebe9] dark:border-[#3b3a39]">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#8a8886] mb-2">
                        <ChevronDown className="w-3.5 h-3.5" />
                        <span>分组显示</span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            expandAllSections();
                            setShowOptionsMenu(false);
                          }}
                          className={`flex-1 px-2 py-1.5 rounded text-[13px] cursor-pointer transition-colors ${
                            darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                          }`}
                        >
                          全部展开
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            collapseAllSections();
                            setShowOptionsMenu(false);
                          }}
                          className={`flex-1 px-2 py-1.5 rounded text-[13px] cursor-pointer transition-colors ${
                            darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                          }`}
                        >
                          全部折叠
                        </button>
                      </div>
                    </div>

                    {/* Sort Section */}
                    <div className="px-3.5 pb-2.5 border-b border-[#edebe9] dark:border-[#3b3a39]">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#8a8886] mb-2">
                        <ArrowUpDown className="w-3.5 h-3.5" />
                        <span>排序方式</span>
                      </div>
                      <div className="space-y-0.5">
                        {(Object.keys(SORT_LABELS) as SortField[]).map((field) => (
                          <button
                            key={field}
                            type="button"
                            onClick={() => setPrefs({ sortBy: field })}
                            className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-[13px] cursor-pointer transition-colors ${
                              darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                            } ${activePrefs.sortBy === field ? 'font-semibold text-[#2564cf] dark:text-[#78a5f2]' : ''}`}
                          >
                            <span>{SORT_LABELS[field]}</span>
                            {activePrefs.sortBy === field && <span className="text-[11px]">✓</span>}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPrefs({ sortDir: activePrefs.sortDir === 'asc' ? 'desc' : 'asc' })
                        }
                        className={`mt-1 w-full flex items-center gap-2 px-2 py-1.5 rounded text-[12px] cursor-pointer transition-colors ${
                          darkMode
                            ? 'hover:bg-[#323130] text-[#a19f9d]'
                            : 'hover:bg-[#f3f2f1] text-[#605e5c]'
                        }`}
                      >
                        {activePrefs.sortDir === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5" />
                        )}
                        <span>{activePrefs.sortDir === 'asc' ? '升序' : '降序'}（点击切换）</span>
                      </button>
                    </div>

                    {/* Theme Picker */}
                    <div className="px-3.5 pb-2.5 border-b border-[#edebe9] dark:border-[#3b3a39]">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#8a8886] mb-2">
                        <Palette className="w-3.5 h-3.5" />
                        <span>更改主题背景</span>
                      </div>
                      <div className="grid grid-cols-6 gap-1.5">
                        {(Object.keys(LIST_THEMES) as ListThemeId[]).map((tid) => {
                          const t = LIST_THEMES[tid];
                          const isCur = activePrefs.themeId === tid && !activePrefs.customBgUrl;
                          return (
                            <button
                              key={tid}
                              type="button"
                              title={t.name}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPrefs({ themeId: tid, customBgUrl: null });
                              }}
                              className={`w-7 h-7 rounded-full cursor-pointer transition-transform hover:scale-110 flex items-center justify-center text-white text-[11px] font-bold ${
                                isCur ? 'ring-2 ring-offset-2 ring-[#2564cf]' : ''
                              }`}
                              style={{ background: t.headerBg }}
                            >
                              {isCur ? '✓' : null}
                            </button>
                          );
                        })}
                      </div>

                      {/* Custom Wallpaper Upload */}
                      <div className="mt-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => wallpaperInputRef.current?.click()}
                          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-[12px] border cursor-pointer ${
                            darkMode
                              ? 'border-[#3b3a39] hover:bg-[#323130]'
                              : 'border-[#edebe9] hover:bg-[#f3f2f1]'
                          }`}
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>上传本地壁纸</span>
                        </button>
                        {activePrefs.customBgUrl && (
                          <button
                            type="button"
                            onClick={() => setPrefs({ customBgUrl: null })}
                            className="px-2 py-1.5 rounded text-[12px] text-[#d13438] hover:bg-red-500/10 cursor-pointer"
                          >
                            移除
                          </button>
                        )}
                        <input
                          ref={wallpaperInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleWallpaperUpload(f);
                            e.target.value = '';
                          }}
                        />
                      </div>
                    </div>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setPrefs({ showCompleted: !activePrefs.showCompleted });
                          setShowOptionsMenu(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] cursor-pointer ${
                          darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                        }`}
                      >
                        {activePrefs.showCompleted ? (
                          <>
                            <EyeOff className="w-4 h-4 text-[#8a8886]" />
                            <span>隐藏已完成任务</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-4 h-4 text-[#8a8886]" />
                            <span>显示已完成任务</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowOptionsMenu(false);
                          setPrintMode(true);
                        }}
                        className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] cursor-pointer ${
                          darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                        }`}
                      >
                        <Printer className="w-4 h-4 text-[#8a8886]" />
                        <span>打印列表</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowOptionsMenu(false);
                          setMdCopyOpen(true);
                        }}
                        title="选择范围（今天 / 自定义日期）后复制为 Markdown"
                        className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] cursor-pointer ${
                          darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                        }`}
                      >
                        <ClipboardCopy className="w-4 h-4 text-[#8a8886]" />
                        <span>复制为 Markdown…</span>
                      </button>


                      {currentList && !currentList.isDefault && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRenameText(currentList.displayName);
                              setRenamingTitle(true);
                              setShowOptionsMenu(false);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] cursor-pointer ${
                              darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                            }`}
                          >
                            <Edit3 className="w-4 h-4 text-[#8a8886]" />
                            <span>重命名列表</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowOptionsMenu(false);
                              onDeleteList(currentList.id);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-[#d13438] cursor-pointer ${
                              darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>删除列表</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Select Bulk Action Bar */}
      {selectedTaskIds.length > 0 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative z-30 mx-6 mt-2 px-4 py-2 rounded-[4px] border shadow-sm flex flex-wrap items-center justify-between gap-2 text-[12px] shrink-0 animate-fade-scale ${
            darkMode
              ? 'bg-[#292827] border-[#78a5f2]/50 text-[#f3f2f1]'
              : 'bg-[#eff6fc] border-[#2564cf]/40 text-[#323130]'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <span>已选中 {selectedTaskIds.length} 项</span>
            <button
              type="button"
              onClick={() => onSelectAllTasks(visibleTaskIds)}
              className="text-[#2564cf] dark:text-[#78a5f2] hover:underline cursor-pointer"
            >
              全选 ({visibleTaskIds.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 relative">
            {activeView.type === 'trash' ? (
              <>
                <button
                  type="button"
                  onClick={() => onRestoreFromTrash?.(selectedTaskIds)}
                  className="px-2.5 py-1 rounded bg-[#2564cf]/12 text-[#2564cf] dark:text-[#78a5f2] hover:bg-[#2564cf]/20 cursor-pointer flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>批量还原</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPermanentlyDeleteFromTrash?.(selectedTaskIds)}
                  className="px-2.5 py-1 rounded bg-[#d13438]/12 text-[#d13438] hover:bg-[#d13438]/20 cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>彻底删除</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onBulkComplete(selectedTaskIds, true);
                    onNotify?.(`已完成 ${selectedTaskIds.length} 项任务`);
                    onClearSelection();
                  }}
                  className="px-2 py-1 rounded bg-[#107c41]/12 text-[#107c41] dark:text-emerald-400 hover:bg-[#107c41]/20 cursor-pointer transition-all duration-150 ease-out active:scale-[0.97]"
                >
                  完成
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBulkMyDay(selectedTaskIds, true);
                    onNotify?.(`已将 ${selectedTaskIds.length} 项任务加入我的一天`);
                    onClearSelection();
                  }}
                  className="px-2 py-1 rounded bg-[#5c7cfa]/12 text-[#2564cf] dark:text-[#78a5f2] hover:bg-[#5c7cfa]/20 cursor-pointer transition-all duration-150 ease-out active:scale-[0.97]"
                >
                  我的一天
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setBulkDueOpen((v) => !v)}
                    className="px-2 py-1 rounded hover:bg-black/8 cursor-pointer transition-all duration-150 ease-out active:scale-[0.97]"
                  >
                    到期时间
                  </button>
                  {bulkDueOpen && (
                    <div
                      className={`absolute right-0 top-7 z-40 w-40 rounded shadow-xl border py-1 animate-fade-scale origin-top-right ${
                        darkMode ? 'bg-[#292827] border-[#3b3a39]' : 'bg-white border-[#edebe9]'
                      }`}
                    >
                      {[
                        { label: '今天到期', date: today },
                        { label: '明天到期', date: tomorrow },
                        { label: '下周到期', date: getNextWeekMondayStr() },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            onBulkSetDueDate(selectedTaskIds, opt.date);
                            onNotify?.(`已将 ${selectedTaskIds.length} 项任务设为${opt.label}`);
                            setBulkDueOpen(false);
                            onClearSelection();
                          }}
                          className={`w-full text-left px-3 py-1.5 text-[12px] cursor-pointer transition-colors ${
                            darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={(e) => {
                          setBulkDueOpen(false);
                          setBulkDateAnchor({ x: e.clientX, y: e.clientY });
                        }}
                        className={`w-full text-left px-3 py-1.5 text-[12px] cursor-pointer transition-colors ${
                          darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                        }`}
                      >
                        选择日期…
                      </button>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setBulkMoveOpen((v) => !v)}
                    className="px-2 py-1 rounded hover:bg-black/8 cursor-pointer transition-all duration-150 ease-out active:scale-[0.97]"
                  >
                    移动到...
                  </button>
                  {bulkMoveOpen && (
                    <div
                      className={`absolute right-0 top-7 z-40 w-44 rounded shadow-xl border py-1 max-h-56 overflow-y-auto animate-fade-scale origin-top-right ${
                        darkMode ? 'bg-[#292827] border-[#3b3a39]' : 'bg-white border-[#edebe9]'
                      }`}
                    >
                      {lists.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => {
                            onBulkMoveToList(selectedTaskIds, l.id);
                            onNotify?.(`已移动 ${selectedTaskIds.length} 项任务到「${l.displayName}」`);
                            setBulkMoveOpen(false);
                            onClearSelection();
                          }}
                          className={`w-full text-left px-3 py-1.5 truncate cursor-pointer transition-colors ${
                            darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                          }`}
                        >
                          {l.emoji ? `${l.emoji} ` : ''}
                          {l.displayName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onBulkDelete(selectedTaskIds)}
                  className="px-2 py-1 rounded bg-[#d13438]/12 text-[#d13438] hover:bg-[#d13438]/20 cursor-pointer transition-all duration-150 ease-out active:scale-[0.97]"
                >
                  删除
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClearSelection}
              title="取消多选"
              className="p-1 rounded hover:bg-black/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {bulkDateAnchor && (
        <DatePickerPopover
          anchor={bulkDateAnchor}
          initialDate={null}
          accentColor={accentColor}
          darkMode={darkMode}
          onCancel={() => setBulkDateAnchor(null)}
          onSave={(date) => {
            setBulkDateAnchor(null);
            if (date) {
              onBulkSetDueDate(selectedTaskIds, date);
              onNotify?.(`已将 ${selectedTaskIds.length} 项任务设为 ${date.slice(5).replace('-', '月')}日`);
            }
            onClearSelection();
          }}
        />
      )}

      {draftDatePicker && (
        <DatePickerPopover
          anchor={draftDatePicker.anchor}
          initialDate={
            draftDatePicker.kind === 'due'
              ? draftDueDate
              : draftReminder
              ? draftReminder.slice(0, 10)
              : null
          }
          initialTime={draftReminder ? draftReminder.slice(11, 16) : '09:00'}
          withTime={draftDatePicker.kind === 'reminder'}
          accentColor={accentColor}
          darkMode={darkMode}
          onCancel={() => setDraftDatePicker(null)}
          onSave={(date, time) => {
            if (draftDatePicker.kind === 'due') {
              setDraftDueDate(date);
            } else if (date) {
              setDraftReminder(`${date}T${time || '09:00'}`);
            }
            setDraftDatePicker(null);
          }}
        />
      )}

      {/* Scrollable Task List Area (single virtualized list for every view) */}
      <div ref={listScrollRef} className="flex-1 min-h-0 relative">
        <Virtuoso
          ref={virtuosoRef}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
          data={flatRows}
          computeItemKey={(_, row) => row.key}
          itemContent={(_, row) => renderFlatRow(row)}
        />
      </div>

      {/* Bottom Add Task Input Bar (Microsoft To Do desktop style) */}
      {canAddTask && (
        <div className="px-10 pt-2 pb-5 shrink-0" onClick={(e) => e.stopPropagation()}>
          <form
            onSubmit={handleAddSubmit}
            className={`rounded-[4px] border origin-bottom will-change-transform transition-[transform,box-shadow,background-color,border-color] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              inputFocused
                ? 'relative z-20 -translate-y-1.5 scale-[1.015] shadow-lg'
                : 'translate-y-0 scale-100 shadow-sm'
            } ${
              darkMode
                ? 'bg-[#252423] border-[#3b3a39]'
                : 'bg-white border-[#edebe9]'
            }`}
          >
            <div className="flex items-center gap-2 px-4 py-2 relative min-h-[45px]">
              {inputFocused || newTitle ? (
                <Plus className="w-[18px] h-[18px] shrink-0" style={{ color: accentColor }} />
              ) : (
                <span
                  className="w-[18px] h-[18px] rounded-full border-[1.5px] shrink-0"
                  style={{ borderColor: accentColor }}
                />
              )}

              <input
                ref={addInputRef}
                type="text"
                value={newTitle}
                onFocus={() => setInputFocused(true)}
                onBlur={() => {
                  setInputFocused(false);
                  tagAssist.close();
                }}
                onKeyDown={(e) => {
                  if (addUndo.onKeyDown(e)) return;
                  tagAssist.onKeyDown(e);
                }}
                onSelect={() => tagAssist.syncToken()}
                onClick={() => tagAssist.syncToken()}
                onChange={(e) => {
                  addUndo.apply(e.target.value);
                  setIgnoreSmartDate(false);
                  window.requestAnimationFrame(() => tagAssist.syncToken());
                }}
                placeholder="添加任务"
                title="输入任务标题，支持智能识别日期（如“明天 开会”），按 Enter 创建"
                className={`flex-1 min-w-0 bg-transparent text-[14px] outline-none ${
                  darkMode
                    ? 'text-white placeholder:text-[#a19f9d]'
                    : 'text-[#323130] placeholder:text-[#2564cf]'
                }`}
              />

              {tagAssist.token && (
                <TagSuggestList
                  items={tagAssist.items}
                  activeIndex={tagAssist.activeIndex}
                  darkMode={darkMode}
                  accentColor={accentColor}
                  onPick={tagAssist.applyTag}
                  placement="above"
                  aiTags={tagAssist.aiItems}
                  aiLoading={tagAssist.aiLoading}
                  onRefreshAi={tagAssist.refreshAi}
                />
              )}
              {tagAssist.correction && (
                <TagCorrectionBubble
                  original={tagAssist.correction.original}
                  suggestion={tagAssist.correction.suggestion}
                  darkMode={darkMode}
                  accentColor={accentColor}
                  onApply={tagAssist.applyCorrection}
                  onDismiss={tagAssist.dismissCorrection}
                  className="absolute left-4 right-4 bottom-full mb-1 z-40"
                />
              )}

              {smartDateMatch && (
                <span
                  title="已识别日期（点击可忽略）"
                  onClick={() => setIgnoreSmartDate(true)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[#2564cf]/12 text-[#2564cf] dark:text-[#78a5f2] cursor-pointer shrink-0"
                >
                  <Calendar className="w-3 h-3" />
                  <span>{smartDateMatch.matchedText}</span>
                  <X className="w-3 h-3" />
                </span>
              )}

              {/* Quick actions — only shown while composing a task (Microsoft To Do style) */}
              <div
                className={`flex items-center gap-0.5 shrink-0 animate-fade-scale ${
                  inputFocused ||
                  newTitle.trim() ||
                  draftDueDate ||
                  draftReminder ||
                  draftRepeat ||
                  draftListId
                    ? ''
                    : 'hidden'
                }`}
              >
                {/* Task / list picker */}
                <div className="relative">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setDraftPopover(draftPopover === 'list' ? null : 'list')}
                    title={
                      draftListId
                        ? `添加到：${lists.find((l) => l.id === draftListId)?.displayName || ''}`
                        : '添加到列表'
                    }
                    className={`flex items-center gap-1 px-1.5 py-1 rounded text-[12px] hover:bg-black/10 cursor-pointer ${
                      draftListId
                        ? 'font-medium text-[#2564cf] dark:text-[#78a5f2]'
                        : darkMode
                        ? 'text-[#a19f9d]'
                        : 'text-[#605e5c]'
                    }`}
                  >
                    <ListIcon className="w-4 h-4" />
                    <span className="hidden sm:inline">
                      {draftListId
                        ? lists.find((l) => l.id === draftListId)?.displayName || '任务'
                        : '任务'}
                    </span>
                  </button>
                  {draftPopover === 'list' && (
                    <div
                      className={`absolute right-0 bottom-9 z-40 w-48 max-h-56 overflow-y-auto rounded shadow-lg border py-1 animate-popover-up ${
                        darkMode
                          ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                          : 'bg-white border-[#edebe9] text-[#323130]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDraftListId(null);
                          setDraftPopover(null);
                        }}
                        className="w-full text-left px-3 py-1.5 text-[13px] hover:bg-black/8 cursor-pointer"
                      >
                        当前列表
                      </button>
                      {lists.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => {
                            setDraftListId(l.id);
                            setDraftPopover(null);
                          }}
                          className="w-full flex items-center gap-1.5 text-left px-3 py-1.5 text-[13px] hover:bg-black/8 cursor-pointer"
                        >
                          <span>{l.emoji || '📋'}</span>
                          <span className="truncate">{l.displayName}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Today */}
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setDraftDueDate(today)}
                  title="今天到期"
                  className={`flex items-center gap-1 px-1.5 py-1 rounded text-[12px] hover:bg-black/10 cursor-pointer ${
                    draftDueDate === today
                      ? 'font-medium text-[#2564cf] dark:text-[#78a5f2]'
                      : darkMode
                      ? 'text-[#a19f9d]'
                      : 'text-[#605e5c]'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                  <span className="hidden sm:inline">今天</span>
                </button>

                {/* Reminder */}
                <div className="relative">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setDraftPopover(draftPopover === 'reminder' ? null : 'reminder')
                    }
                    title="提醒"
                    className={`flex items-center gap-1 px-1.5 py-1 rounded text-[12px] hover:bg-black/10 cursor-pointer ${
                      draftReminder
                        ? 'font-medium text-[#2564cf] dark:text-[#78a5f2]'
                        : darkMode
                        ? 'text-[#a19f9d]'
                        : 'text-[#605e5c]'
                    }`}
                  >
                    <Bell className="w-4 h-4" />
                    <span className="hidden sm:inline">
                      {draftReminder ? draftReminder.replace('T', ' ') : '提醒'}
                    </span>
                  </button>
                  {draftPopover === 'reminder' && (
                    <div
                      className={`absolute right-0 bottom-9 z-40 w-56 rounded shadow-lg border p-1.5 animate-popover-up ${
                        darkMode
                          ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                          : 'bg-white border-[#edebe9] text-[#323130]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const now = new Date();
                          const soon = new Date(now.getTime() + 3 * 60 * 60 * 1000);
                          const pad = (n: number) => String(n).padStart(2, '0');
                          const sameDay = soon.toDateString() === now.toDateString();
                          setDraftReminder(
                            sameDay
                              ? `${today}T${pad(soon.getHours())}:${pad(soon.getMinutes())}`
                              : `${today}T23:50`
                          );
                          setDraftPopover(null);
                        }}
                        className="w-full flex items-center gap-2 text-left px-2.5 py-1.5 rounded text-[13px] hover:bg-black/8 cursor-pointer"
                      >
                        <Sun className="w-4 h-4" />
                        <span>今天</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftReminder(`${tomorrow}T09:00`);
                          setDraftPopover(null);
                        }}
                        className="w-full flex items-center gap-2 text-left px-2.5 py-1.5 rounded text-[13px] hover:bg-black/8 cursor-pointer"
                      >
                        <CalendarClock className="w-4 h-4" />
                        <span>明天</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          setDraftPopover(null);
                          setDraftDatePicker({ kind: 'reminder', anchor: { x: e.clientX, y: e.clientY } });
                        }}
                        className="w-full flex items-center gap-2 text-left px-2.5 py-1.5 rounded text-[13px] hover:bg-black/8 cursor-pointer"
                      >
                        <CalendarClock className="w-4 h-4" />
                        <span>选择日期和时间</span>
                      </button>
                      {draftReminder && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftReminder(null);
                            setDraftPopover(null);
                          }}
                          className="w-full text-left px-2.5 py-1 rounded text-[12px] text-[#d13438] hover:bg-black/8 cursor-pointer"
                        >
                          清除提醒
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Due date */}
                <div className="relative">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setDraftPopover(draftPopover === 'due' ? null : 'due')}
                    title="截止日期"
                    className={`flex items-center gap-1 px-1.5 py-1 rounded text-[12px] hover:bg-black/10 cursor-pointer ${
                      draftDueDate
                        ? 'font-medium text-[#2564cf] dark:text-[#78a5f2]'
                        : darkMode
                        ? 'text-[#a19f9d]'
                        : 'text-[#605e5c]'
                    }`}
                  >
                    <Calendar className="w-4 h-4" />
                    <span className="hidden sm:inline">
                      {draftDueDate ? formatDueDateLabel(draftDueDate).label : '截止日期'}
                    </span>
                  </button>
                  {draftPopover === 'due' && (
                    <div
                      className={`absolute right-0 bottom-9 z-40 w-52 rounded shadow-lg border p-1.5 animate-popover-up ${
                        darkMode
                          ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                          : 'bg-white border-[#edebe9] text-[#323130]'
                      }`}
                    >
                      <DueDateOptions
                        darkMode={darkMode}
                        onPick={(date) => {
                          setDraftDueDate(date);
                          setDraftPopover(null);
                        }}
                        onOpenCalendar={(e) => {
                          setDraftPopover(null);
                          setDraftDatePicker({ kind: 'due', anchor: { x: e.clientX, y: e.clientY } });
                        }}
                      />
                      {draftDueDate && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftDueDate(null);
                            setDraftPopover(null);
                          }}
                          className="w-full text-left px-3 py-1.5 rounded text-[12px] text-[#d13438] hover:bg-black/8 cursor-pointer"
                        >
                          清除截止日期
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Repeat */}
                <div className="relative">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setDraftPopover(draftPopover === 'repeat' ? null : 'repeat')}
                    title="重复"
                    className={`flex items-center gap-1 px-1.5 py-1 rounded text-[12px] hover:bg-black/10 cursor-pointer ${
                      draftRepeat
                        ? 'font-medium text-[#2564cf] dark:text-[#78a5f2]'
                        : darkMode
                        ? 'text-[#a19f9d]'
                        : 'text-[#605e5c]'
                    }`}
                  >
                    <Repeat className="w-4 h-4" />
                    <span className="hidden sm:inline">
                      {draftRepeat ? formatRecurrenceLabel(draftRepeat) : '重复'}
                    </span>
                  </button>
                  {draftPopover === 'repeat' && (
                    <div
                      className={`absolute right-0 bottom-9 z-40 w-40 rounded shadow-lg border p-1 space-y-0.5 animate-popover-up ${
                        darkMode
                          ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                          : 'bg-white border-[#edebe9] text-[#323130]'
                      }`}
                    >
                      {[
                        { label: '每天', type: 'daily' as const },
                        { label: '工作日', type: 'weekdays' as const },
                        { label: '每周', type: 'weekly' as const },
                        { label: '每月', type: 'monthly' as const },
                        { label: '每年', type: 'yearly' as const },
                      ].map((opt) => (
                        <button
                          key={opt.type}
                          type="button"
                          onClick={() => {
                            setDraftRepeat({ type: opt.type, interval: 1 });
                            setDraftPopover(null);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded hover:bg-black/8 cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      ))}
                      {draftRepeat && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftRepeat(null);
                            setDraftPopover(null);
                          }}
                          className="w-full text-left px-2.5 py-1.5 text-[#d13438] hover:bg-black/8 cursor-pointer"
                        >
                          不重复
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {newTitle.trim() && (
                <button
                  type="submit"
                  className="px-3 py-1 rounded text-[12px] font-medium text-white cursor-pointer shrink-0"
                  style={{ backgroundColor: accentColor }}
                >
                  添加
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {copyToast && (
        <div className="fixed bottom-20 right-6 z-50 px-4 py-2.5 rounded-[4px] shadow-xl text-[13px] bg-[#323130] text-white border border-white/10 animate-toast-up">
          {copyToast}
        </div>
      )}
      </div>

      {/* Dedicated Microsoft To Do Print-Only List View (only built while printing) */}
      {printMode && (
      <div className="hidden print:block bg-white text-[#1b1a19]">
        <div
          className="pb-3 mb-4 border-b-2 flex items-end justify-between"
          style={{ borderColor: theme.accent }}
        >
          <div>
            <div className="flex items-center gap-2">
              {currentList?.emoji && <span className="text-2xl">{currentList.emoji}</span>}
              <h1 className="text-[22px] font-bold" style={{ color: theme.accent }}>
                {headerInfo.title}
              </h1>
            </div>
            {headerInfo.subtitle && (
              <div className="text-[13px] text-[#605e5c] mt-0.5">{headerInfo.subtitle}</div>
            )}
          </div>
          <div className="text-right text-[11px] text-[#605e5c]">
            <div>Microsoft To Do (本地版)</div>
            <div>打印日期：{today}</div>
          </div>
        </div>

        {/* Print Tasks */}
        {activeView.type === 'smart' && activeView.id === 'planned' ? (
          <div className="space-y-4">
            {plannedSections.length === 0 && (
              <div className="py-8 text-[13px] text-[#8a8886]">暂无计划内待办事项</div>
            )}
            {plannedSections.map((sec) => (
              <div key={sec.key}>
                <h2
                  className={`text-[14px] font-bold pb-1 border-b border-[#edebe9] ${
                    sec.isOverdue ? 'text-[#c50f1f]' : 'text-[#323130]'
                  }`}
                >
                  {sec.title}（{sec.items.length}）
                </h2>
                <div>{sec.items.map(renderPrintTask)}</div>
              </div>
            ))}
          </div>
        ) : activeView.type === 'smart' && activeView.id === 'all' ? (
          <div className="space-y-4">
            {allListSections.length === 0 && !(activePrefs.showCompleted && completed.length > 0) && (
              <div className="py-8 text-[13px] text-[#8a8886]">暂无待办事项</div>
            )}
            {allListSections.map((sec) => (
              <div key={sec.list.id}>
                <h2 className="text-[14px] font-bold pb-1 border-b border-[#edebe9] text-[#323130]">
                  {sec.list.emoji ? `${sec.list.emoji} ` : ''}
                  {sec.list.displayName}（{sec.items.length}）
                </h2>
                <div>{sec.items.map(renderPrintTask)}</div>
              </div>
            ))}
            {activePrefs.showCompleted && completed.length > 0 && (
              <div className="mt-6">
                <h2 className="text-[13px] font-bold text-[#605e5c] pb-1 border-b border-[#edebe9]">
                  已完成（{completed.length}）
                </h2>
                {completed.map(renderPrintTask)}
              </div>
            )}
          </div>
        ) : activeView.type === 'smart' && activeView.id === 'completed' ? (
          <div>
            {completed.length === 0 ? (
              <div className="py-8 text-[13px] text-[#8a8886]">暂无已完成事项</div>
            ) : (
              completed.map(renderPrintTask)
            )}
          </div>
        ) : (
          <div>
            {incomplete.length === 0 && completed.length === 0 ? (
              <div className="py-8 text-[13px] text-[#8a8886]">当前列表暂无待办事项</div>
            ) : (
              <>
                {incomplete.map(renderPrintTask)}
                {activePrefs.showCompleted && completed.length > 0 && (
                  <div className="mt-6">
                    <h2 className="text-[13px] font-bold text-[#605e5c] pb-1 border-b border-[#edebe9]">
                      已完成（{completed.length}）
                    </h2>
                    {completed.map(renderPrintTask)}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      )}
      <CopyMarkdownModal
        open={mdCopyOpen}
        darkMode={darkMode}
        tasks={filteredTasks}
        lists={currentList ? [currentList] : lists}
        currentListId={currentList?.id ?? null}
        currentListName={currentList?.displayName}
        onClose={() => setMdCopyOpen(false)}
      />
    </main>
  );
};
