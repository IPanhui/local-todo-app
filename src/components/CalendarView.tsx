import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  FileText,
  Inbox,
  ListChecks,
  Paperclip,
  Plus,
  Repeat,
  Star,
  Sun,
  X,
} from 'lucide-react';
import {
  AppSettings,
  ListThemeId,
  SortField,
  TodoList,
  TodoTask,
} from '../types/todo';
import {
  addDaysStr,
  formatDueDateLabel,
  formatFileSize,
  formatRecurrenceLabel,
  formatReminderLabel,
  getTodayStr,
} from '../utils/helpers';
import { CATEGORY_STYLES, LIST_THEMES } from '../utils/themes';

interface CalendarViewProps {
  lists: TodoList[];
  tasks: TodoTask[];
  settings: AppSettings;
  prefs: {
    themeId: ListThemeId;
    showCompleted: boolean;
    sortBy: SortField;
    sortDir: 'asc' | 'desc';
  };
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onToggleComplete: (taskId: string) => void;
  onToggleImportant: (taskId: string) => void;
  onSetTaskDueDate: (taskId: string, dueDate: string | null) => void;
  onAddTask: (params: { title: string; listId: string; dueDate?: string | null }) => void;
  onTaskContextMenu: (e: React.MouseEvent, task: TodoTask) => void;
  onUpdatePrefs: (
    patch: Partial<{ themeId: ListThemeId; showCompleted: boolean }>
  ) => void;
  miniMode?: boolean;
}

type CalendarMode = 'month' | 'week';

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Monday-first 42-cell month grid */
function getMonthGrid(anchorDateStr: string): Array<{ dateStr: string; inMonth: boolean; dayNum: number }> {
  const anchor = parseDateStr(anchorDateStr);
  const year = anchor.getFullYear();
  const month = anchor.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  // JS getDay(): 0=Sun..6=Sat -> convert to Monday=0..Sunday=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - startOffset);

  const cells: Array<{ dateStr: string; inMonth: boolean; dayNum: number }> = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(gridStart);
    dt.setDate(gridStart.getDate() + i);
    cells.push({
      dateStr: toDateStr(dt),
      inMonth: dt.getMonth() === month,
      dayNum: dt.getDate(),
    });
  }
  return cells;
}

/** Monday-first 7-day week grid */
function getWeekGrid(anchorDateStr: string): Array<{ dateStr: string; dayNum: number; monthNum: number; weekday: string }> {
  const anchor = parseDateStr(anchorDateStr);
  const offset = (anchor.getDay() + 6) % 7;
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() - offset);

  return Array.from({ length: 7 }, (_, idx) => {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + idx);
    return {
      dateStr: toDateStr(dt),
      dayNum: dt.getDate(),
      monthNum: dt.getMonth() + 1,
      weekday: WEEKDAY_NAMES[idx],
    };
  });
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  lists,
  tasks,
  settings,
  prefs,
  selectedTaskId,
  onSelectTask,
  onToggleComplete,
  onToggleImportant,
  onSetTaskDueDate,
  onAddTask,
  onTaskContextMenu,
  onUpdatePrefs,
  miniMode,
}) => {
  const today = getTodayStr();
  const darkMode = settings.darkMode;
  const theme = LIST_THEMES[prefs.themeId] || LIST_THEMES.blue;
  const accentColor = darkMode ? theme.accentDark : theme.accent;

  const [mode, setMode] = useState<CalendarMode>('month');
  const [anchorDate, setAnchorDate] = useState<string>(today);
  const [filterListId, setFilterListId] = useState<string>('all');
  const [showBacklog, setShowBacklog] = useState<boolean>(!miniMode);
  // In the mini window the backlog panel cramps the calendar — keep it closed by default.
  useEffect(() => {
    if (miniMode) setShowBacklog(false);
  }, [miniMode]);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [quickAddDate, setQuickAddDate] = useState<string | null>(null);
  const [quickAddText, setQuickAddText] = useState('');
  const [backlogNewText, setBacklogNewText] = useState('');
  const [hoverPreview, setHoverPreview] = useState<{
    taskId: string;
    rect: { left: number; top: number; right: number; bottom: number };
  } | null>(null);
  const [previewPos, setPreviewPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: 0,
    top: 0,
    ready: false,
  });
  const previewRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const defaultList = lists.find((l) => l.isDefault) || lists[0];
  const listMap = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);

  const hoveredTask = useMemo(
    () => (hoverPreview ? tasks.find((t) => t.id === hoverPreview.taskId) || null : null),
    [hoverPreview, tasks]
  );

  const clearHoverPreview = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoverPreview(null);
    setPreviewPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
  };

  const scheduleHoverPreview = (taskId: string, el: HTMLElement) => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
    }
    const r = el.getBoundingClientRect();
    const snap = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      setHoverPreview({ taskId, rect: snap });
    }, 180);
  };

  useLayoutEffect(() => {
    if (!hoverPreview || !hoveredTask || !previewRef.current) return;
    const card = previewRef.current.getBoundingClientRect();
    const pad = 10;
    const gap = 10;
    const preferRight = hoverPreview.rect.right + gap + card.width <= window.innerWidth - pad;
    const left = preferRight
      ? hoverPreview.rect.right + gap
      : Math.max(pad, hoverPreview.rect.left - card.width - gap);
    const top = Math.max(
      pad,
      Math.min(hoverPreview.rect.top - 4, window.innerHeight - card.height - pad)
    );
    setPreviewPos({ left, top, ready: true });
  }, [hoverPreview, hoveredTask]);

  useEffect(() => {
    const dismiss = () => clearHoverPreview();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('keydown', handleKey);
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  const visibleTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (!prefs.showCompleted && t.status === 'completed') return false;
      if (filterListId !== 'all' && t.listId !== filterListId) return false;
      return true;
    });
  }, [tasks, prefs.showCompleted, filterListId]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TodoTask[]>();
    for (const t of visibleTasks) {
      if (!t.dueDate) continue;
      const arr = map.get(t.dueDate) || [];
      arr.push(t);
      map.set(t.dueDate, arr);
    }
    for (const [k, arr] of map.entries()) {
      arr.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'completed' ? 1 : -1;
        if (a.importance !== b.importance) return a.importance === 'high' ? -1 : 1;
        if (a.reminderDateTime && b.reminderDateTime) {
          return a.reminderDateTime.localeCompare(b.reminderDateTime);
        }
        return a.order - b.order;
      });
      map.set(k, arr);
    }
    return map;
  }, [visibleTasks]);

  const overdueTasks = useMemo(
    () =>
      visibleTasks
        .filter((t) => t.status !== 'completed' && t.dueDate && t.dueDate < today)
        .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    [visibleTasks, today]
  );

  const unscheduledTasks = useMemo(
    () =>
      visibleTasks
        .filter((t) => !t.dueDate)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'completed' ? 1 : -1;
          if (a.importance !== b.importance) return a.importance === 'high' ? -1 : 1;
          return a.order - b.order;
        }),
    [visibleTasks]
  );

  const monthCells = useMemo(() => getMonthGrid(anchorDate), [anchorDate]);
  const weekDays = useMemo(() => getWeekGrid(anchorDate), [anchorDate]);

  const periodTitle = useMemo(() => {
    const dt = parseDateStr(anchorDate);
    if (mode === 'month') {
      return `${dt.getFullYear()}年 ${dt.getMonth() + 1}月`;
    }
    const first = weekDays[0];
    const last = weekDays[6];
    const y1 = parseDateStr(first.dateStr).getFullYear();
    const y2 = parseDateStr(last.dateStr).getFullYear();
    if (y1 === y2) {
      return `${y1}年 ${first.monthNum}月${first.dayNum}日 – ${last.monthNum}月${last.dayNum}日`;
    }
    return `${first.dateStr} – ${last.dateStr}`;
  }, [anchorDate, mode, weekDays]);

  const stepPeriod = (delta: number) => {
    if (mode === 'week') {
      setAnchorDate(addDaysStr(anchorDate, delta * 7));
      return;
    }
    const dt = parseDateStr(anchorDate);
    dt.setDate(1);
    dt.setMonth(dt.getMonth() + delta);
    setAnchorDate(toDateStr(dt));
  };

  const getTaskColor = (task: TodoTask): string => {
    if (task.categories.length > 0) {
      return CATEGORY_STYLES[task.categories[0]].dot;
    }
    const srcList = listMap.get(task.listId);
    if (srcList) {
      return LIST_THEMES[srcList.themeId]?.swatchColor || accentColor;
    }
    return accentColor;
  };

  const handleQuickAddSubmit = (e: React.FormEvent, dateStr: string) => {
    e.preventDefault();
    if (!quickAddText.trim()) {
      setQuickAddDate(null);
      return;
    }
    const targetListId =
      filterListId !== 'all' ? filterListId : defaultList?.id || lists[0]?.id;
    if (targetListId) {
      onAddTask({ title: quickAddText.trim(), listId: targetListId, dueDate: dateStr });
    }
    setQuickAddText('');
    setQuickAddDate(null);
  };

  const handleBacklogAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!backlogNewText.trim()) return;
    const targetListId =
      filterListId !== 'all' ? filterListId : defaultList?.id || lists[0]?.id;
    if (targetListId) {
      onAddTask({ title: backlogNewText.trim(), listId: targetListId, dueDate: null });
    }
    setBacklogNewText('');
  };

  const handleDropOnDate = (e: React.DragEvent, targetDate: string | null) => {
    e.preventDefault();
    setDragOverTarget(null);
    const taskId = e.dataTransfer.getData('text/task-id');
    if (taskId) {
      onSetTaskDueDate(taskId, targetDate);
    }
  };

  const renderCalendarChip = (task: TodoTask, rich = false) => {
    const isCompleted = task.status === 'completed';
    const isSelected = selectedTaskId === task.id;
    const color = getTaskColor(task);
    const srcList = listMap.get(task.listId);
    const rem = task.reminderDateTime ? formatReminderLabel(task.reminderDateTime) : null;
    const doneSteps = task.checklistItems.filter((s) => s.isChecked).length;

    return (
      <div
        key={task.id}
        draggable
        onMouseEnter={(e) => scheduleHoverPreview(task.id, e.currentTarget)}
        onMouseLeave={() => clearHoverPreview()}
        onDragStart={(e) => {
          e.stopPropagation();
          clearHoverPreview();
          e.dataTransfer.setData('text/task-id', task.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onClick={(e) => {
          e.stopPropagation();
          clearHoverPreview();
          onSelectTask(task.id);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearHoverPreview();
          onTaskContextMenu(e, task);
        }}
        className={`group flex items-start gap-1.5 rounded-[4px] border-l-[3px] px-1.5 py-1 text-[12px] cursor-grab active:cursor-grabbing transition-all duration-150 ease-out hover:-translate-y-[1px] hover:shadow-sm active:translate-y-0 ${
          isSelected
            ? darkMode
              ? 'bg-[#323130] ring-1 ring-[#78a5f2]'
              : 'bg-[#eff6fc] ring-1 ring-[#2564cf]'
            : darkMode
            ? 'bg-[#292827] hover:bg-[#323130] text-[#f3f2f1]'
            : 'bg-white hover:bg-[#f3f2f1] text-[#323130] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
        } ${isCompleted ? 'opacity-60' : ''}`}
        style={{ borderLeftColor: color }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete(task.id);
          }}
          title={isCompleted ? '标记为未完成' : '标记为已完成'}
          className={`mt-0.5 w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-all duration-150 hover:scale-110 active:scale-95 ${
            isCompleted
              ? 'border-transparent text-white'
              : 'border-[#8a8886] text-transparent hover:text-[#2564cf]'
          }`}
          style={isCompleted ? { backgroundColor: color } : undefined}
        >
          <Check className={`w-2.5 h-2.5 stroke-[3] ${isCompleted ? 'animate-check-pop' : ''}`} />
        </button>

        <div className="flex-1 min-w-0">
          <div
            className={`leading-tight ${
              rich ? 'break-words' : 'truncate'
            } ${isCompleted ? 'line-through text-[#8a8886]' : ''}`}
          >
            {task.title}
          </div>

          {rich && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] text-[#8a8886]">
              {srcList && <span>{srcList.emoji ? `${srcList.emoji} ` : ''}{srcList.displayName}</span>}
              {rem && <span>{rem.label.split(' ')[1]}</span>}
              {task.checklistItems.length > 0 && (
                <span>
                  {doneSteps}/{task.checklistItems.length}
                </span>
              )}
            </div>
          )}
        </div>

        {task.importance === 'high' && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleImportant(task.id);
            }}
            className="shrink-0 mt-0.5 cursor-pointer"
            style={{ color: accentColor }}
          >
            <Star className="w-3 h-3 fill-current" />
          </button>
        )}
      </div>
    );
  };

  return (
    <main
      className={`flex-1 min-w-0 flex flex-col overflow-hidden ${
        darkMode ? 'bg-[#1b1a19] text-[#f3f2f1]' : 'bg-[#faf9f8] text-[#323130]'
      }`}
    >
      {/* Google Calendar + Fluent Top Toolbar */}
      <div
        className={`px-5 py-3.5 shrink-0 flex flex-wrap items-center justify-between gap-3 text-white ${
          darkMode ? 'border-b border-[#323130]' : 'shadow-sm'
        }`}
        style={{
          background: darkMode ? '#1b1a19' : theme.headerBg,
        }}
      >
        {/* Left: Title + Today + Nav + Period */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 mr-1">
            <CalendarDays className="w-6 h-6" />
            <h1 className="text-[20px] font-bold tracking-tight">日历</h1>
          </div>

          <button
            type="button"
            onClick={() => setAnchorDate(today)}
            className="px-3 py-1 rounded text-[13px] font-medium bg-white/18 hover:bg-white/28 transition-colors cursor-pointer"
          >
            今天
          </button>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              title={mode === 'month' ? '上个月' : '上一周'}
              className="p-1.5 rounded-full hover:bg-white/20 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              title={mode === 'month' ? '下个月' : '下一周'}
              className="p-1.5 rounded-full hover:bg-white/20 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <span className="text-[17px] font-semibold tracking-tight">{periodTitle}</span>
        </div>

        {/* Right: Filter, Mode Switch, Completed Toggle, Backlog Drawer */}
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={filterListId}
            onChange={(e) => setFilterListId(e.target.value)}
            className="px-2.5 py-1 rounded text-[12px] bg-white/18 hover:bg-white/25 text-white outline-none cursor-pointer [&>option]:text-[#323130]"
          >
            <option value="all">全部列表</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.emoji ? `${l.emoji} ` : ''}
                {l.displayName}
              </option>
            ))}
          </select>

          <div className="flex rounded overflow-hidden bg-white/15 text-[12px]">
            <button
              type="button"
              onClick={() => setMode('month')}
              className={`px-3 py-1 font-medium cursor-pointer transition-colors ${
                mode === 'month' ? 'bg-white text-[#2564cf]' : 'hover:bg-white/15'
              }`}
            >
              月视图
            </button>
            <button
              type="button"
              onClick={() => setMode('week')}
              className={`px-3 py-1 font-medium cursor-pointer transition-colors ${
                mode === 'week' ? 'bg-white text-[#2564cf]' : 'hover:bg-white/15'
              }`}
            >
              周视图
            </button>
          </div>

          <button
            type="button"
            onClick={() => onUpdatePrefs({ showCompleted: !prefs.showCompleted })}
            title={prefs.showCompleted ? '隐藏已完成任务' : '显示已完成任务'}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[12px] bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            {prefs.showCompleted ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">已完成</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBacklog((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] cursor-pointer transition-colors ${
              showBacklog ? 'bg-white text-[#2564cf] font-medium' : 'bg-white/15 hover:bg-white/25'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>待排期</span>
            {unscheduledTasks.length + overdueTasks.length > 0 && (
              <span
                className={`px-1.5 rounded-full text-[11px] ${
                  showBacklog ? 'bg-[#2564cf]/12 text-[#2564cf]' : 'bg-white/25'
                }`}
              >
                {unscheduledTasks.length + overdueTasks.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Content: Calendar Grid + Backlog Drag-Source Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left: Month or Week Grid */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {mode === 'month' ? (
            <>
              {/* Weekday Header Row */}
              <div
                className={`grid grid-cols-7 border-b text-[12px] font-semibold shrink-0 ${
                  darkMode
                    ? 'bg-[#201f1e] border-[#323130] text-[#a19f9d]'
                    : 'bg-white border-[#edebe9] text-[#605e5c]'
                }`}
              >
                {WEEKDAY_NAMES.map((w) => (
                  <div key={w} className="py-2 text-center border-r last:border-r-0 border-inherit">
                    {w}
                  </div>
                ))}
              </div>

              {/* 6x7 Month Cells */}
              <div className="flex-1 grid grid-cols-7 grid-rows-6 min-h-0 overflow-y-auto">
                {monthCells.map((cell) => {
                  const isToday = cell.dateStr === today;
                  const cellTasks = tasksByDate.get(cell.dateStr) || [];
                  const isDragOver = dragOverTarget === cell.dateStr;

                  return (
                    <div
                      key={cell.dateStr}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverTarget !== cell.dateStr) {
                          setDragOverTarget(cell.dateStr);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverTarget === cell.dateStr) setDragOverTarget(null);
                      }}
                      onDrop={(e) => handleDropOnDate(e, cell.dateStr)}
                      onDoubleClick={() => {
                        setQuickAddDate(cell.dateStr);
                        setQuickAddText('');
                      }}
                      className={`group/cell border-r border-b p-1.5 flex flex-col min-h-[108px] transition-colors overflow-hidden ${
                        darkMode ? 'border-[#323130]' : 'border-[#edebe9]'
                      } ${
                        isDragOver
                          ? darkMode
                            ? 'bg-[#2564cf]/25 ring-2 ring-inset ring-[#78a5f2]'
                            : 'bg-[#eff6fc] ring-2 ring-inset ring-[#2564cf]'
                          : !cell.inMonth
                          ? darkMode
                            ? 'bg-[#171615] opacity-60'
                            : 'bg-[#f6f5f4]'
                          : darkMode
                          ? 'bg-[#1b1a19]'
                          : 'bg-white'
                      }`}
                    >
                      {/* Cell Header: Date Number + Quick Add */}
                      <div className="flex items-center justify-between mb-1 shrink-0">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[12px] font-semibold ${
                            isToday
                              ? 'text-white'
                              : cell.inMonth
                              ? darkMode
                                ? 'text-[#f3f2f1]'
                                : 'text-[#323130]'
                              : 'text-[#8a8886]'
                          }`}
                          style={isToday ? { backgroundColor: accentColor } : undefined}
                        >
                          {cell.dayNum === 1 ? `${parseDateStr(cell.dateStr).getMonth() + 1}/1` : cell.dayNum}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setQuickAddDate(cell.dateStr);
                            setQuickAddText('');
                          }}
                          title="在此日期添加任务"
                          className="opacity-0 group-hover/cell:opacity-100 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 text-[#8a8886] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Inline Quick Add Input */}
                      {quickAddDate === cell.dateStr && (
                        <form
                          onSubmit={(e) => handleQuickAddSubmit(e, cell.dateStr)}
                          className="mb-1 shrink-0"
                        >
                          <input
                            autoFocus
                            type="text"
                            value={quickAddText}
                            onChange={(e) => setQuickAddText(e.target.value)}
                            onBlur={() => setQuickAddDate(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setQuickAddDate(null);
                            }}
                            placeholder="新任务..."
                            className={`w-full px-1.5 py-0.5 text-[12px] rounded border outline-none ${
                              darkMode
                                ? 'bg-[#292827] border-[#78a5f2] text-white'
                                : 'bg-white border-[#2564cf] text-[#323130]'
                            }`}
                          />
                        </form>
                      )}

                      {/* Scheduled Tasks */}
                      <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
                        {cellTasks.map((t) => renderCalendarChip(t, false))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* Week View: 7 Columns */
            <div className="flex-1 grid grid-cols-7 min-h-0 overflow-hidden">
              {weekDays.map((day) => {
                const isToday = day.dateStr === today;
                const dayTasks = tasksByDate.get(day.dateStr) || [];
                const isDragOver = dragOverTarget === day.dateStr;

                return (
                  <div
                    key={day.dateStr}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverTarget !== day.dateStr) setDragOverTarget(day.dateStr);
                    }}
                    onDragLeave={() => {
                      if (dragOverTarget === day.dateStr) setDragOverTarget(null);
                    }}
                    onDrop={(e) => handleDropOnDate(e, day.dateStr)}
                    className={`flex flex-col border-r last:border-r-0 min-h-0 transition-colors ${
                      darkMode ? 'border-[#323130]' : 'border-[#edebe9]'
                    } ${
                      isDragOver
                        ? darkMode
                          ? 'bg-[#2564cf]/20 ring-2 ring-inset ring-[#78a5f2]'
                          : 'bg-[#eff6fc] ring-2 ring-inset ring-[#2564cf]'
                        : darkMode
                        ? 'bg-[#1b1a19]'
                        : 'bg-white'
                    }`}
                  >
                    {/* Day Column Header */}
                    <div
                      className={`py-2.5 px-2 text-center border-b shrink-0 ${
                        darkMode ? 'border-[#323130] bg-[#201f1e]' : 'border-[#edebe9] bg-[#faf9f8]'
                      }`}
                    >
                      <div className="text-[11px] text-[#8a8886] font-medium">{day.weekday}</div>
                      <div className="mt-1 flex items-center justify-center">
                        <span
                          className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-[15px] font-bold ${
                            isToday ? 'text-white' : ''
                          }`}
                          style={isToday ? { backgroundColor: accentColor } : undefined}
                        >
                          {day.dayNum}
                        </span>
                      </div>
                    </div>

                    {/* Day Tasks */}
                    <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                      {dayTasks.map((t) => renderCalendarChip(t, true))}

                      {quickAddDate === day.dateStr ? (
                        <form onSubmit={(e) => handleQuickAddSubmit(e, day.dateStr)}>
                          <input
                            autoFocus
                            type="text"
                            value={quickAddText}
                            onChange={(e) => setQuickAddText(e.target.value)}
                            onBlur={() => setQuickAddDate(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setQuickAddDate(null);
                            }}
                            placeholder="输入任务回车..."
                            className={`w-full px-2 py-1 text-[12px] rounded border outline-none ${
                              darkMode
                                ? 'bg-[#292827] border-[#78a5f2] text-white'
                                : 'bg-white border-[#2564cf] text-[#323130]'
                            }`}
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickAddDate(day.dateStr);
                            setQuickAddText('');
                          }}
                          className={`w-full flex items-center justify-center gap-1 py-1.5 rounded text-[12px] text-[#8a8886] hover:text-[#2564cf] cursor-pointer ${
                            darkMode ? 'hover:bg-[#292827]' : 'hover:bg-[#f3f2f1]'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>添加</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Backlog Drawer: Drag Tasks onto Any Calendar Day */}
        {showBacklog && (
          <aside
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOverTarget !== 'unschedule') setDragOverTarget('unschedule');
            }}
            onDragLeave={() => {
              if (dragOverTarget === 'unschedule') setDragOverTarget(null);
            }}
            onDrop={(e) => handleDropOnDate(e, null)}
            className={`w-[270px] shrink-0 border-l flex flex-col min-h-0 transition-colors ${
              darkMode
                ? 'bg-[#201f1e] border-[#323130]'
                : 'bg-[#faf9f8] border-[#edebe9]'
            } ${
              dragOverTarget === 'unschedule'
                ? 'ring-2 ring-inset ring-[#2564cf] bg-[#eff6fc]/60 dark:bg-[#2564cf]/15'
                : ''
            }`}
          >
            <div
              className={`px-3.5 py-2.5 border-b flex items-center justify-between shrink-0 ${
                darkMode ? 'border-[#323130]' : 'border-[#edebe9]'
              }`}
            >
              <div>
                <div className="text-[13px] font-semibold">待排期任务</div>
                <div className="text-[11px] text-[#8a8886]">拖拽任务到左侧任意日期</div>
              </div>
              <button
                type="button"
                onClick={() => setShowBacklog(false)}
                className="p-1 rounded hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4 text-[#8a8886]" />
              </button>
            </div>

            {/* Quick Add Unscheduled Task */}
            <form
              onSubmit={handleBacklogAddSubmit}
              className={`p-2.5 border-b shrink-0 ${
                darkMode ? 'border-[#323130]' : 'border-[#edebe9]'
              }`}
            >
              <div
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-[12px] ${
                  darkMode
                    ? 'bg-[#292827] border-[#3b3a39]'
                    : 'bg-white border-[#edebe9]'
                }`}
              >
                <Plus className="w-3.5 h-3.5 text-[#2564cf] shrink-0" />
                <input
                  type="text"
                  value={backlogNewText}
                  onChange={(e) => setBacklogNewText(e.target.value)}
                  placeholder="新建未排期任务..."
                  className="flex-1 bg-transparent outline-none"
                />
              </div>
            </form>

            {/* Drop hint when dragging */}
            {dragOverTarget === 'unschedule' && (
              <div className="mx-3 mt-2 p-2 rounded border border-dashed border-[#2564cf] text-center text-[12px] text-[#2564cf]">
                松开即可清除该任务的截止日期
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
              {/* Overdue tasks */}
              {overdueTasks.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-[#d13438] mb-1.5 px-1">
                    已逾期（{overdueTasks.length}）— 可拖到今天重新安排
                  </div>
                  <div className="space-y-1.5">
                    {overdueTasks.map((t) => renderCalendarChip(t, true))}
                  </div>
                </div>
              )}

              {/* Unscheduled tasks */}
              <div>
                <div className="text-[11px] font-semibold text-[#8a8886] mb-1.5 px-1 flex items-center justify-between">
                  <span>未设置日期（{unscheduledTasks.length}）</span>
                </div>
                {unscheduledTasks.length === 0 ? (
                  <div className="text-[12px] text-[#8a8886] text-center py-6">
                    所有未完成任务都已安排到日历中 🎉
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {unscheduledTasks.map((t) => (
                      <div key={t.id} className="relative">
                        {renderCalendarChip(t, true)}
                        {t.myDayDate === today && (
                          <span className="absolute right-6 top-1.5 text-[#5c7cfa]" title="在“我的一天”中">
                            <Sun className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Hover Task Detailed Preview Card */}
      {hoveredTask && (() => {
        const previewColor = getTaskColor(hoveredTask);
        const srcList = listMap.get(hoveredTask.listId);
        const dueInfo = hoveredTask.dueDate ? formatDueDateLabel(hoveredTask.dueDate) : null;
        const remInfo = hoveredTask.reminderDateTime
          ? formatReminderLabel(hoveredTask.reminderDateTime)
          : null;
        const recLabel = hoveredTask.recurrence
          ? formatRecurrenceLabel(hoveredTask.recurrence)
          : '';
        const steps = hoveredTask.checklistItems || [];
        const doneSteps = steps.filter((s) => s.isChecked).length;
        const attachments = hoveredTask.attachments || [];
        const isCompleted = hoveredTask.status === 'completed';

        return (
          <div
            ref={previewRef}
            style={{
              left: previewPos.left,
              top: previewPos.top,
              opacity: previewPos.ready ? 1 : 0,
            }}
            className={`fixed z-50 w-[320px] pointer-events-none rounded-xl border shadow-2xl overflow-hidden transition-opacity duration-150 ${
              darkMode
                ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
                : 'bg-white border-[#e1dfdd] text-[#323130]'
            }`}
          >
            {/* Accent Top Bar */}
            <div className="h-1 w-full" style={{ backgroundColor: previewColor }} />

            <div className="p-3.5 space-y-2.5">
              {/* Header: Status + Full Title + Importance */}
              <div className="flex items-start gap-2">
                <span
                  className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    isCompleted ? 'border-transparent text-white' : 'border-[#8a8886]'
                  }`}
                  style={isCompleted ? { backgroundColor: previewColor } : undefined}
                >
                  {isCompleted && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
                <div className="flex-1 min-w-0">
                  <div
                    className={`text-[14px] font-semibold leading-snug break-words ${
                      isCompleted ? 'line-through text-[#8a8886]' : ''
                    }`}
                  >
                    {hoveredTask.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-[#8a8886]">
                    {srcList && (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded ${
                          darkMode ? 'bg-[#323130] text-[#e1dfdd]' : 'bg-[#f3f2f1] text-[#323130]'
                        }`}
                      >
                        <span>{srcList.emoji || '📋'}</span>
                        <span>{srcList.displayName}</span>
                      </span>
                    )}
                    {isCompleted && (
                      <span className="px-1.5 py-0.5 rounded bg-[#107c41]/15 text-[#107c41] font-medium">
                        已完成
                      </span>
                    )}
                  </div>
                </div>
                {hoveredTask.importance === 'high' && (
                  <Star
                    className="w-4 h-4 fill-current shrink-0 mt-0.5"
                    style={{ color: accentColor }}
                  />
                )}
              </div>

              {/* Meta Pills: My Day / Due / Reminder / Recurrence / Categories */}
              {(hoveredTask.myDayDate === today ||
                dueInfo?.label ||
                remInfo?.label ||
                recLabel ||
                hoveredTask.categories.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                  {hoveredTask.myDayDate === today && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#5c7cfa]/12 text-[#5c7cfa] font-medium">
                      <Sun className="w-3 h-3" />
                      <span>我的一天</span>
                    </span>
                  )}
                  {dueInfo?.label && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${
                        dueInfo.isOverdue && !isCompleted
                          ? 'bg-[#d13438]/12 text-[#d13438]'
                          : dueInfo.isToday
                          ? darkMode
                            ? 'bg-[#2564cf]/20 text-[#78a5f2]'
                            : 'bg-[#2564cf]/12 text-[#2564cf]'
                          : darkMode
                          ? 'bg-[#323130] text-[#e1dfdd]'
                          : 'bg-[#f3f2f1] text-[#605e5c]'
                      }`}
                    >
                      <Calendar className="w-3 h-3" />
                      <span>{dueInfo.label}</span>
                    </span>
                  )}
                  {remInfo?.label && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                        remInfo.isPast && !isCompleted
                          ? 'bg-[#ca5010]/12 text-[#ca5010]'
                          : darkMode
                          ? 'bg-[#323130] text-[#e1dfdd]'
                          : 'bg-[#f3f2f1] text-[#605e5c]'
                      }`}
                    >
                      <Bell className="w-3 h-3" />
                      <span>{remInfo.label}</span>
                    </span>
                  )}
                  {recLabel && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                        darkMode ? 'bg-[#323130] text-[#e1dfdd]' : 'bg-[#f3f2f1] text-[#605e5c]'
                      }`}
                    >
                      <Repeat className="w-3 h-3" />
                      <span>{recLabel}</span>
                    </span>
                  )}
                  {hoveredTask.categories.map((cat) => {
                    const cs = CATEGORY_STYLES[cat];
                    if (!cs) return null;
                    return (
                      <span
                        key={cat}
                        style={{
                          backgroundColor: darkMode ? cs.darkBg : cs.bg,
                          color: darkMode ? cs.darkText : cs.text,
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: cs.dot }}
                        />
                        <span>{cs.label}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Checklist Steps Preview */}
              {steps.length > 0 && (
                <div
                  className={`p-2.5 rounded-lg border space-y-1.5 ${
                    darkMode
                      ? 'bg-[#1b1a19]/70 border-[#323130]'
                      : 'bg-[#faf9f8] border-[#edebe9]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-[#8a8886]">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <ListChecks className="w-3.5 h-3.5" />
                      <span>执行步骤</span>
                    </span>
                    <span>
                      {doneSteps} / {steps.length}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {steps.slice(0, 4).map((s) => (
                      <div key={s.id} className="flex items-start gap-1.5 text-[12px]">
                        {s.isChecked ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#107c41] shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 text-[#8a8886] shrink-0 mt-0.5" />
                        )}
                        <span
                          className={`leading-tight break-words ${
                            s.isChecked ? 'line-through text-[#8a8886]' : ''
                          }`}
                        >
                          {s.displayName}
                        </span>
                      </div>
                    ))}
                    {steps.length > 4 && (
                      <div className="text-[11px] text-[#8a8886] pl-5">
                        还有 {steps.length - 4} 个步骤…
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Notes Body Preview */}
              {hoveredTask.body.trim() && (
                <div
                  className={`p-2.5 rounded-lg border text-[12px] leading-relaxed ${
                    darkMode
                      ? 'bg-[#1b1a19]/70 border-[#323130] text-[#d2d0ce]'
                      : 'bg-[#faf9f8] border-[#edebe9] text-[#605e5c]'
                  }`}
                >
                  <div className="text-[11px] text-[#8a8886] mb-1 flex items-center gap-1 font-medium">
                    <FileText className="w-3 h-3" />
                    <span>备注</span>
                  </div>
                  <div className="line-clamp-4 whitespace-pre-wrap break-words">
                    {hoveredTask.body.trim()}
                  </div>
                </div>
              )}

              {/* Attachments Preview */}
              {attachments.length > 0 && (
                <div
                  className={`p-2 rounded-lg border space-y-1 ${
                    darkMode
                      ? 'bg-[#1b1a19]/70 border-[#323130]'
                      : 'bg-[#faf9f8] border-[#edebe9]'
                  }`}
                >
                  <div className="text-[11px] text-[#8a8886] flex items-center gap-1 font-medium">
                    <Paperclip className="w-3 h-3" />
                    <span>附件（{attachments.length}）</span>
                  </div>
                  <div className="space-y-0.5">
                    {attachments.slice(0, 3).map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 text-[11.5px]"
                      >
                        <span className="truncate font-medium">{att.name}</span>
                        <span className="text-[10.5px] text-[#8a8886] shrink-0">
                          {formatFileSize(att.size)}
                        </span>
                      </div>
                    ))}
                    {attachments.length > 3 && (
                      <div className="text-[11px] text-[#8a8886]">
                        还有 {attachments.length - 3} 个附件…
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Footer hint */}
              <div
                className={`pt-1 border-t text-[10.5px] text-[#8a8886] flex items-center justify-between ${
                  darkMode ? 'border-[#323130]' : 'border-[#edebe9]'
                }`}
              >
                <span>单击编辑详情 · 右键更多操作</span>
                <span>拖拽改期</span>
              </div>
            </div>
          </div>
        );
      })()}
    </main>
  );
};
