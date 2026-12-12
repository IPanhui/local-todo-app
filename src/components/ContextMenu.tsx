import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Link2,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bell,
  Bot,
  Calendar,
  CalendarDays,
  CalendarX2,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCopy,
  Copy,
  CopyPlus,
  Edit3,
  ExternalLink,
  FolderInput,
  FolderMinus,
  FolderPlus,
  Repeat,
  Smile,
  Sparkles,
  Star,
  Sun,
  Tag,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  ChecklistItem,
  ListGroup,
  RecurrencePattern,
  TodoList,
  TodoTask,
} from '../types/todo';
import { DatePickerPopover } from './DatePickerPopover';
import { PROGRESS_STEPS, normalizeProgress, progressColor } from '../utils/progress';
import {
  getNextWeekMondayStr,
  getTodayStr,
  getTomorrowStr,
} from '../utils/helpers';

export type ContextMenuState =
  | { kind: 'task'; x: number; y: number; task: TodoTask }
  | { kind: 'list'; x: number; y: number; list: TodoList }
  | { kind: 'group'; x: number; y: number; group: ListGroup }
  | { kind: 'step'; x: number; y: number; task: TodoTask; step: ChecklistItem }
  | null;

type SubMenuId =
  | 'dueCustom'
  | 'reminder'
  | 'repeat'
  | 'progress'
  | 'category'
  | 'move'
  | 'copyTo'
  | 'moveGroup'
  | 'ai'
  | null;

interface ContextMenuProps {
  menu: ContextMenuState;
  darkMode: boolean;
  accentColor?: string;
  lists: TodoList[];
  groups: ListGroup[];
  onClose: () => void;
  /** Settings toggle: hide the progress submenu when false. */
  showProgress?: boolean;
  /** When >1, the task actions below apply to the whole multi-selection. */
  bulkCount?: number;
  // Task actions
  onToggleMyDay: (taskId: string) => void;
  onToggleImportant: (taskId: string) => void;
  onToggleComplete: (taskId: string) => void;
  onSetDueDate: (taskId: string, date: string | null) => void;
  onSetReminder: (taskId: string, reminderDateTime: string | null) => void;
  onSetRecurrence: (taskId: string, recurrence: RecurrencePattern | null) => void;
  onSetProgress: (taskId: string, progress: number) => void;
  onMoveTask: (taskId: string, listId: string) => void;
  onCopyTaskToList: (taskId: string, listId: string) => void;
  onDuplicateTask: (taskId: string) => void;
  onOpenTaskList: (listId: string, taskId: string) => void;
  onCopyTaskText: (task: TodoTask) => void;
  onAiTaskAction?: (
    task: TodoTask,
    action: 'steps' | 'summarize' | 'schedule' | 'chat'
  ) => void;
  onDeleteTask: (taskId: string) => void;
  onDissolveRelations?: (taskId: string) => void;
  /** 该任务是否有子任务（作为父任务）。 */
  hasChildren?: boolean;
  /** 全部任务，用于自行判断是否有子任务。 */
  allTasks?: TodoTask[];
  /** 把任务移出它所在的父任务。 */
  onRemoveFromParent?: (taskId: string) => void;
  // List actions
  onRenameList: (list: TodoList) => void;
  onPickListEmoji: (list: TodoList) => void;
  onDuplicateList: (listId: string) => void;
  onMoveListToGroup: (listId: string, groupId: string | null) => void;
  onDeleteList: (listId: string) => void;
  // Group actions
  onRenameGroup?: (group: ListGroup) => void;
  onCreateListInGroup?: (groupId: string) => void;
  onToggleGroupExpand?: (groupId: string) => void;
  onMoveGroup?: (groupId: string, direction: 'up' | 'down') => void;
  onUngroupLists?: (groupId: string) => void;
  onDeleteGroupWithLists?: (groupId: string) => void;
  // Step (subtask) actions
  onToggleStep?: (taskId: string, stepId: string) => void;
  onPromoteStep?: (taskId: string, stepId: string) => void;
  onMoveStep?: (taskId: string, stepId: string, direction: 'up' | 'down') => void;
  onFocusStep?: (stepId: string) => void;
  onCopyStepText?: (step: ChecklistItem) => void;
  onDeleteStep?: (taskId: string, stepId: string) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  menu,
  darkMode,
  accentColor = '#2564cf',
  lists,
  groups,
  onClose,
  bulkCount,
  showProgress = true,
  onToggleMyDay,
  onToggleImportant,
  onToggleComplete,
  onSetDueDate,
  onSetReminder,
  onSetRecurrence,
  onSetProgress,
  onMoveTask,
  onCopyTaskToList,
  onDuplicateTask,
  onOpenTaskList,
  onCopyTaskText,
  onAiTaskAction,
  onDeleteTask,
  onDissolveRelations,
  hasChildren,
  allTasks,
  onRemoveFromParent,
  onRenameList,
  onPickListEmoji,
  onDuplicateList,
  onMoveListToGroup,
  onDeleteList,
  onRenameGroup,
  onCreateListInGroup,
  onToggleGroupExpand,
  onMoveGroup,
  onUngroupLists,
  onDeleteGroupWithLists,
  onToggleStep,
  onPromoteStep,
  onMoveStep,
  onFocusStep,
  onCopyStepText,
  onDeleteStep,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [openSub, setOpenSub] = useState<SubMenuId>(null);
  const [dateAnchor, setDateAnchor] = useState<{ x: number; y: number } | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; flipSubLeft: boolean; flipSubUp: boolean }>({
    left: 0,
    top: 0,
    flipSubLeft: false,
    flipSubUp: false,
  });

  const menuIdentity = menu
    ? `${menu.kind}:${
        menu.kind === 'task'
          ? menu.task.id
          : menu.kind === 'step'
          ? `${menu.task.id}:${menu.step.id}`
          : menu.kind === 'group'
          ? menu.group.id
          : menu.list.id
      }:${menu.x}:${menu.y}`
    : '';

  useEffect(() => {
    setOpenSub(null);
    // 渲染后再用真实高度修正一次（首次测量时高度可能还不准）
    const raf = window.requestAnimationFrame(() => {
      const el = menuRef.current;
      const r2 = el?.getBoundingClientRect();
      if (!r2 || !el) return;
      // 用内容真实高度（含滚动部分）来定位，保证整张菜单都落在窗口内
      const fullH = Math.max(r2.height, el.scrollHeight);
      const vw2 = window.innerWidth;
      const vh2 = window.innerHeight;
      const left2 = Math.max(8, Math.min(menu!.x, vw2 - r2.width - 8));
      const openUp2 = menu!.y > vh2 / 2;
      let top2 = openUp2 ? Math.max(8, menu!.y - r2.height) : Math.min(menu!.y, vh2 - r2.height - 8);
      top2 = Math.max(8, Math.min(top2, vh2 - r2.height - 24));
      setPos({ left: left2, top: top2, flipSubLeft: left2 + r2.width + 210 > vw2, flipSubUp: top2 > vh2 * 0.25 });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [menuIdentity]);

  useEffect(() => {
    if (!menuIdentity) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onCloseRef.current();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };

    window.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
    // 渲染后再用真实高度修正一次（首次测量时高度可能还不准）
    const raf = window.requestAnimationFrame(() => {
      const el = menuRef.current;
      const r2 = el?.getBoundingClientRect();
      if (!r2 || !el) return;
      // 用内容真实高度（含滚动部分）来定位，保证整张菜单都落在窗口内
      const fullH = Math.max(r2.height, el.scrollHeight);
      const vw2 = window.innerWidth;
      const vh2 = window.innerHeight;
      const left2 = Math.max(8, Math.min(menu!.x, vw2 - r2.width - 8));
      const openUp2 = menu!.y > vh2 / 2;
      let top2 = openUp2 ? Math.max(8, menu!.y - fullH) : Math.min(menu!.y, vh2 - fullH - 8);
      top2 = Math.max(8, Math.min(top2, vh2 - fullH - 8));
      setPos({ left: left2, top: top2, flipSubLeft: left2 + r2.width + 210 > vw2, flipSubUp: top2 > vh2 * 0.25 });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [menuIdentity]);

  useLayoutEffect(() => {
    if (!menuIdentity) return;
    const rect = menuRef.current?.getBoundingClientRect();
    const width = rect?.width || 240;
    const height = rect?.height || 480;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const left = Math.max(8, Math.min(menu!.x, vw - width - 8));
    // 跟随鼠标：点在窗口下半部时菜单向上展开，上半部时向下展开
    const openUp = menu!.y > vh / 2;
    let top = openUp ? Math.max(8, menu!.y - height) : Math.min(menu!.y, vh - height - 8);
    top = Math.max(8, Math.min(top, vh - height - 24));
    const flipSubLeft = left + width + 210 > vw;
    setPos({ left, top, flipSubLeft, flipSubUp: top > vh * 0.25 });
    // 渲染后再用真实高度修正一次（首次测量时高度可能还不准）
    const raf = window.requestAnimationFrame(() => {
      const el = menuRef.current;
      const r2 = el?.getBoundingClientRect();
      if (!r2 || !el) return;
      // 用内容真实高度（含滚动部分）来定位，保证整张菜单都落在窗口内
      const fullH = Math.max(r2.height, el.scrollHeight);
      const vw2 = window.innerWidth;
      const vh2 = window.innerHeight;
      const left2 = Math.max(8, Math.min(menu!.x, vw2 - r2.width - 8));
      const openUp2 = menu!.y > vh2 / 2;
      let top2 = openUp2 ? Math.max(8, menu!.y - r2.height) : Math.min(menu!.y, vh2 - r2.height - 8);
      top2 = Math.max(8, Math.min(top2, vh2 - r2.height - 24));
      setPos({ left: left2, top: top2, flipSubLeft: left2 + r2.width + 210 > vw2, flipSubUp: top2 > vh2 * 0.25 });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [menuIdentity]);

  if (!menu) return null;

  const itemCls = `w-full flex items-center gap-2.5 px-3.5 py-1.5 text-[13px] text-left cursor-pointer transition-[background-color,color,transform] duration-150 ease-out hover:translate-x-[2px] active:scale-[0.985] ${
    darkMode ? 'hover:bg-[#323130] text-[#f3f2f1]' : 'hover:bg-[#f3f2f1] text-[#323130]'
  }`;

  const subTriggerCls = `w-full flex items-center justify-between gap-2 px-3.5 py-1.5 text-[13px] text-left cursor-pointer transition-[background-color,color,transform] duration-150 ease-out hover:translate-x-[2px] active:scale-[0.985] ${
    darkMode ? 'hover:bg-[#323130] text-[#f3f2f1]' : 'hover:bg-[#f3f2f1] text-[#323130]'
  }`;

  const panelCls = `fixed z-50 w-[236px] rounded-[4px] shadow-2xl border py-1 animate-menu-in ${
    darkMode ? 'bg-[#292827] border-[#3b3a39]' : 'bg-white border-[#edebe9]'
  }`;

  const subPanelCls = `absolute bottom-0 max-h-[70vh] overflow-y-auto w-[205px] rounded-[4px] shadow-2xl border py-1 z-50 animate-sub-menu ${
    pos.flipSubLeft ? 'right-full mr-1' : 'left-full ml-1'
  } ${darkMode ? 'bg-[#292827] border-[#3b3a39]' : 'bg-white border-[#edebe9]'}`;

  const dividerCls = `my-1 border-t ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`;

  if (menu.kind === 'task') {
    const task = menu.task;
    const isInMyDay = task.myDayDate === getTodayStr();
    const isImportant = task.importance === 'high';
    const isCompleted = task.status === 'completed';
    const taskList = lists.find((l) => l.id === task.listId);

    const setQuickReminder = (hoursOffset?: number, fixed?: { days: number; hour: number }) => {
      const dt = new Date();
      if (hoursOffset !== undefined) {
        dt.setHours(dt.getHours() + hoursOffset, 0, 0, 0);
      } else if (fixed) {
        dt.setDate(dt.getDate() + fixed.days);
        dt.setHours(fixed.hour, 0, 0, 0);
      }
      const localIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}:${String(
        dt.getMinutes()
      ).padStart(2, '0')}`;
      onSetReminder(task.id, localIso);
      onClose();
    };

    return (
      <>
      {!dateAnchor && (
      <div
        ref={menuRef}
        className={panelCls}
        style={{ left: pos.left, top: pos.top, maxHeight: Math.max(200, window.innerHeight - 16), overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {bulkCount && bulkCount > 1 ? (
          <div
            className={`px-3 py-1.5 text-[11px] font-medium ${
              darkMode ? 'text-[#a19f9d]' : 'text-[#8a8886]'
            }`}
          >
            将应用到 {bulkCount} 项任务
          </div>
        ) : null}
        {/* 1. My Day */}
        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onToggleMyDay(task.id);
            onClose();
          }}
          className={itemCls}
        >
          <Sun className="w-4 h-4 text-[#5c7cfa] shrink-0" />
          <span className="truncate">
            {isInMyDay ? '从“我的一天”中移除' : '添加到“我的一天”'}
          </span>
        </button>

        {/* 2. Important */}
        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onToggleImportant(task.id);
            onClose();
          }}
          className={itemCls}
        >
          <Star className="w-4 h-4 text-[#d6457b] shrink-0" />
          <span>{isImportant ? '删除重要标记' : '标记为重要'}</span>
        </button>

        {/* 3. Completed */}
        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onToggleComplete(task.id);
            onClose();
          }}
          className={itemCls}
        >
          <CheckCircle2 className="w-4 h-4 text-[#107c41] shrink-0" />
          <span>{isCompleted ? '标记为未完成' : '标记为已完成'}</span>
        </button>

        <div className={dividerCls} />

        {/* 4. Due Date Quick Options */}
        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onSetDueDate(task.id, getTodayStr());
            onClose();
          }}
          className={itemCls}
        >
          <Calendar className="w-4 h-4 text-[#2564cf] shrink-0" />
          <span>今天到期</span>
        </button>

        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onSetDueDate(task.id, getTomorrowStr());
            onClose();
          }}
          className={itemCls}
        >
          <Calendar className="w-4 h-4 text-[#0f8b8d] shrink-0" />
          <span>明天到期</span>
        </button>

        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onSetDueDate(task.id, getNextWeekMondayStr());
            onClose();
          }}
          className={itemCls}
        >
          <Calendar className="w-4 h-4 text-[#7b5ea7] shrink-0" />
          <span>下周到期</span>
        </button>

        {/* Custom Due Date — calendar popover */}
        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={(e) => {
            setOpenSub(null);
            setDateAnchor({ x: e.clientX, y: e.clientY });
          }}
          className={itemCls}
        >
          <CalendarDays className="w-4 h-4 text-[#8a8886] shrink-0" />
          <span>选择日期</span>
        </button>

        {task.dueDate && (
          <button
            type="button"
            onMouseEnter={() => setOpenSub(null)}
            onClick={() => {
              onSetDueDate(task.id, null);
              onClose();
            }}
            className={itemCls}
          >
            <CalendarX2 className="w-4 h-4 text-[#d13438] shrink-0" />
            <span>删除截止日期</span>
          </button>
        )}

        <div className={dividerCls} />

        {/* 5. Reminder Submenu */}
        <div className="relative" onMouseEnter={() => setOpenSub('reminder')}>
          <button
            type="button"
            onClick={() => setOpenSub(openSub === 'reminder' ? null : 'reminder')}
            className={subTriggerCls}
          >
            <span className="flex items-center gap-2.5">
              <Bell className="w-4 h-4 text-[#8a8886]" />
              <span>提醒我</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#8a8886]" />
          </button>

          {openSub === 'reminder' && (
            <div className={subPanelCls}>
              <button
                type="button"
                onClick={() => setQuickReminder(3)}
                className={itemCls}
              >
                <span>今天晚些时候（3小时后）</span>
              </button>
              <button
                type="button"
                onClick={() => setQuickReminder(undefined, { days: 1, hour: 9 })}
                className={itemCls}
              >
                <span>明天 09:00</span>
              </button>
              <button
                type="button"
                onClick={() => setQuickReminder(undefined, { days: 7, hour: 9 })}
                className={itemCls}
              >
                <span>下周 09:00</span>
              </button>
              <div className="px-2.5 py-1.5">
                <input
                  type="datetime-local"
                  value={task.reminderDateTime || ''}
                  onChange={(e) => {
                    onSetReminder(task.id, e.target.value || null);
                    onClose();
                  }}
                  className={`w-full px-1.5 py-1 rounded border text-[11px] ${
                    darkMode ? 'bg-[#201f1e] border-[#484644] text-white' : 'bg-white border-[#c8c6c4]'
                  }`}
                />
              </div>
              {task.reminderDateTime && (
                <>
                  <div className={dividerCls} />
                  <button
                    type="button"
                    onClick={() => {
                      onSetReminder(task.id, null);
                      onClose();
                    }}
                    className={`${itemCls} !text-[#d13438]`}
                  >
                    <span>删除提醒</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* 6. Repeat Submenu */}
        <div className="relative" onMouseEnter={() => setOpenSub('repeat')}>
          <button
            type="button"
            onClick={() => setOpenSub(openSub === 'repeat' ? null : 'repeat')}
            className={subTriggerCls}
          >
            <span className="flex items-center gap-2.5">
              <Repeat className="w-4 h-4 text-[#8a8886]" />
              <span>重复</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#8a8886]" />
          </button>

          {openSub === 'repeat' && (
            <div className={subPanelCls}>
              {(
                [
                  { label: '每天', type: 'daily' },
                  { label: '工作日', type: 'weekdays' },
                  { label: '每周', type: 'weekly' },
                  { label: '每月', type: 'monthly' },
                  { label: '每年', type: 'yearly' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => {
                    onSetRecurrence(task.id, { type: opt.type, interval: 1 });
                    onClose();
                  }}
                  className={`${itemCls} justify-between`}
                >
                  <span>{opt.label}</span>
                  {task.recurrence?.type === opt.type && (
                    <Check className="w-3.5 h-3.5 text-[#2564cf]" />
                  )}
                </button>
              ))}
              {task.recurrence && (
                <>
                  <div className={dividerCls} />
                  <button
                    type="button"
                    onClick={() => {
                      onSetRecurrence(task.id, null);
                      onClose();
                    }}
                    className={`${itemCls} !text-[#d13438]`}
                  >
                    <span>不重复</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* 7. Progress Submenu */}
        {showProgress && (
        <div className="relative" onMouseEnter={() => setOpenSub('progress')}>
          <button
            type="button"
            onClick={() => setOpenSub(openSub === 'progress' ? null : 'progress')}
            className={subTriggerCls}
          >
            <span className="flex items-center gap-2.5">
              <TrendingUp className="w-4 h-4 text-[#8a8886]" />
              <span>进度</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#8a8886]" />
          </button>

          {openSub === 'progress' && (
            <div className={subPanelCls}>
              {PROGRESS_STEPS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    onSetProgress(task.id, value);
                    onClose();
                  }}
                  className={`${itemCls} justify-between`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="inline-block w-2 h-2 rounded-full"
                      style={{ backgroundColor: progressColor(value) }}
                    />
                    <span>{value}%</span>
                  </span>
                  {normalizeProgress(task.progress) === value && (
                    <Check className="w-3.5 h-3.5 text-[#2564cf]" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
        )}

        {/* 8. Open in Source List */}
        {taskList && (
          <button
            type="button"
            onMouseEnter={() => setOpenSub(null)}
            onClick={() => {
              onOpenTaskList(taskList.id, task.id);
              onClose();
            }}
            className={itemCls}
          >
            <ExternalLink className="w-4 h-4 text-[#8a8886] shrink-0" />
            <span className="truncate">在“{taskList.displayName}”中查看</span>
          </button>
        )}

        {/* 9. Move Task To List */}
        <div className="relative" onMouseEnter={() => setOpenSub('move')}>
          <button
            type="button"
            onClick={() => setOpenSub(openSub === 'move' ? null : 'move')}
            className={subTriggerCls}
          >
            <span className="flex items-center gap-2.5">
              <ArrowRight className="w-4 h-4 text-[#8a8886]" />
              <span>将任务移动到...</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#8a8886]" />
          </button>

          {openSub === 'move' && (
            <div className={`${subPanelCls} max-h-64 overflow-y-auto`}>
              {lists.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    onMoveTask(task.id, l.id);
                    onClose();
                  }}
                  className={`${itemCls} justify-between`}
                >
                  <span className="truncate">
                    {l.emoji ? `${l.emoji} ` : ''}
                    {l.displayName}
                  </span>
                  {task.listId === l.id && <Check className="w-3.5 h-3.5 text-[#2564cf] shrink-0" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 10. Copy Task To List */}
        <div className="relative" onMouseEnter={() => setOpenSub('copyTo')}>
          <button
            type="button"
            onClick={() => setOpenSub(openSub === 'copyTo' ? null : 'copyTo')}
            className={subTriggerCls}
          >
            <span className="flex items-center gap-2.5">
              <CopyPlus className="w-4 h-4 text-[#8a8886]" />
              <span>将任务复制到...</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#8a8886]" />
          </button>

          {openSub === 'copyTo' && (
            <div className={`${subPanelCls} max-h-64 overflow-y-auto`}>
              {lists.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    onCopyTaskToList(task.id, l.id);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <span className="truncate">
                    {l.emoji ? `${l.emoji} ` : ''}
                    {l.displayName}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 11. Duplicate & Copy Text */}
        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onDuplicateTask(task.id);
            onClose();
          }}
          className={itemCls}
        >
          <Copy className="w-4 h-4 text-[#8a8886] shrink-0" />
          <span>创建副本</span>
        </button>

        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onCopyTaskText(task);
            onClose();
          }}
          className={itemCls}
        >
          <ClipboardCopy className="w-4 h-4 text-[#8a8886] shrink-0" />
          <span>复制任务内容</span>
        </button>

        {/* 11.5 AI Assistant Submenu */}
        {onAiTaskAction && (
          <div className="relative" onMouseEnter={() => setOpenSub('ai')}>
            <button
              type="button"
              onClick={() => setOpenSub(openSub === 'ai' ? null : 'ai')}
              className={subTriggerCls}
            >
              <span className="flex items-center gap-2.5">
                <Bot className="w-4 h-4 text-[#2564cf] dark:text-[#78a5f2]" />
                <span>AI 助手处理...</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#8a8886]" />
            </button>

            {openSub === 'ai' && (
              <div className={subPanelCls}>
                <button
                  type="button"
                  onClick={() => {
                    onAiTaskAction(task, 'steps');
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Sparkles className="w-4 h-4 text-[#2564cf] dark:text-[#78a5f2] shrink-0" />
                  <span>AI 拆解执行步骤</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAiTaskAction(task, 'summarize');
                    onClose();
                  }}
                  className={itemCls}
                >
                  <ClipboardCopy className="w-4 h-4 text-[#107c41] shrink-0" />
                  <span>AI 解读备注与附件</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAiTaskAction(task, 'schedule');
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Calendar className="w-4 h-4 text-[#ca5010] shrink-0" />
                  <span>AI 优化排期与提醒</span>
                </button>
                <div className={dividerCls} />
                <button
                  type="button"
                  onClick={() => {
                    onAiTaskAction(task, 'chat');
                    onClose();
                  }}
                  className={itemCls}
                >
                  <Bot className="w-4 h-4 text-[#8a8886] shrink-0" />
                  <span>在 AI 助手中对话</span>
                </button>
              </div>
            )}
          </div>
        )}

        <div className={dividerCls} />

        {/* 12. Delete */}
        <button
          type="button"
          onMouseEnter={() => setOpenSub(null)}
          onClick={() => {
            onDeleteTask(task.id);
            onClose();
          }}
          className={`${itemCls} !text-[#d13438]`}
        >
          <Trash2 className="w-4 h-4 shrink-0" />
          <span>删除任务</span>
        </button>
        {onDissolveRelations &&
          (hasChildren || (allTasks || []).some((t) => (t.dependsOn || []).includes(task.id))) && (
            <button
              type="button"
              onClick={() => {
                onDissolveRelations(task.id);
                onClose();
              }}
              className={itemCls}
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span>解除关联</span>
            </button>
          )}
        {onRemoveFromParent && (task.dependsOn || []).length > 0 && (
          <button
            type="button"
            onClick={() => {
              onRemoveFromParent(task.id);
              onClose();
            }}
            className={itemCls}
          >
            <Link2 className="w-4 h-4 shrink-0" />
            <span>移出子任务</span>
          </button>
        )}
      </div>
      )}
      {dateAnchor && (
        <DatePickerPopover
          anchor={dateAnchor}
          initialDate={task.dueDate}
          accentColor={accentColor}
          darkMode={darkMode}
          onCancel={() => {
            setDateAnchor(null);
            onClose();
          }}
          onSave={(date) => {
            onSetDueDate(task.id, date);
            setDateAnchor(null);
            onClose();
          }}
        />
      )}
      </>
    );
  }

  if (menu.kind === 'step') {
    const { task, step } = menu;
    const stepIdx = task.checklistItems.findIndex((s) => s.id === step.id);
    const canMoveUp = stepIdx > 0;
    const canMoveDown = stepIdx !== -1 && stepIdx < task.checklistItems.length - 1;

    return (
      <div
        ref={menuRef}
        className={panelCls}
        style={{ left: pos.left, top: pos.top, maxHeight: Math.max(200, window.innerHeight - 16), overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <button
          type="button"
          onClick={() => {
            onToggleStep?.(task.id, step.id);
            onClose();
          }}
          className={itemCls}
        >
          <CheckCircle2 className="w-4 h-4 text-[#107c41]" />
          <span>{step.isChecked ? '标记为未完成' : '标记为已完成'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onFocusStep?.(step.id);
            onClose();
          }}
          className={itemCls}
        >
          <Edit3 className="w-4 h-4 text-[#8a8886]" />
          <span>重命名步骤</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onPromoteStep?.(task.id, step.id);
            onClose();
          }}
          className={itemCls}
        >
          <ArrowUpRight className="w-4 h-4 text-[#2564cf]" />
          <span>提升为任务</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCopyStepText?.(step);
            onClose();
          }}
          className={itemCls}
        >
          <ClipboardCopy className="w-4 h-4 text-[#8a8886]" />
          <span>复制步骤内容</span>
        </button>

        {(canMoveUp || canMoveDown) && <div className={dividerCls} />}

        {canMoveUp && (
          <button
            type="button"
            onClick={() => {
              onMoveStep?.(task.id, step.id, 'up');
              onClose();
            }}
            className={itemCls}
          >
            <ArrowUp className="w-4 h-4 text-[#8a8886]" />
            <span>上移一步</span>
          </button>
        )}

        {canMoveDown && (
          <button
            type="button"
            onClick={() => {
              onMoveStep?.(task.id, step.id, 'down');
              onClose();
            }}
            className={itemCls}
          >
            <ArrowDown className="w-4 h-4 text-[#8a8886]" />
            <span>下移一步</span>
          </button>
        )}

        <div className={dividerCls} />

        <button
          type="button"
          onClick={() => {
            onDeleteStep?.(task.id, step.id);
            onClose();
          }}
          className={`${itemCls} !text-[#d13438]`}
        >
          <Trash2 className="w-4 h-4" />
          <span>删除步骤</span>
        </button>
      </div>
    );
  }

  if (menu.kind === 'group') {
    const { group } = menu;
    const groupIdx = groups.findIndex((g) => g.id === group.id);
    const canMoveUp = groupIdx > 0;
    const canMoveDown = groupIdx !== -1 && groupIdx < groups.length - 1;
    const groupListCount = lists.filter((l) => l.groupId === group.id).length;

    return (
      <div
        ref={menuRef}
        className={panelCls}
        style={{ left: pos.left, top: pos.top, maxHeight: Math.max(200, window.innerHeight - 16), overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <button
          type="button"
          onClick={() => {
            onRenameGroup?.(group);
            onClose();
          }}
          className={itemCls}
        >
          <Edit3 className="w-4 h-4 text-[#8a8886]" />
          <span>重命名任务组</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCreateListInGroup?.(group.id);
            onClose();
          }}
          className={itemCls}
        >
          <FolderPlus className="w-4 h-4 text-[#2564cf] dark:text-[#78a5f2]" />
          <span>在组内新建列表</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onToggleGroupExpand?.(group.id);
            onClose();
          }}
          className={itemCls}
        >
          <ChevronRight
            className={`w-4 h-4 text-[#8a8886] transition-transform ${
              group.isExpanded ? 'rotate-90' : ''
            }`}
          />
          <span>{group.isExpanded ? '收起任务组' : '展开任务组'}</span>
        </button>

        {(canMoveUp || canMoveDown) && <div className={dividerCls} />}

        {canMoveUp && (
          <button
            type="button"
            onClick={() => {
              onMoveGroup?.(group.id, 'up');
              onClose();
            }}
            className={itemCls}
          >
            <ArrowUp className="w-4 h-4 text-[#8a8886]" />
            <span>上移任务组</span>
          </button>
        )}

        {canMoveDown && (
          <button
            type="button"
            onClick={() => {
              onMoveGroup?.(group.id, 'down');
              onClose();
            }}
            className={itemCls}
          >
            <ArrowDown className="w-4 h-4 text-[#8a8886]" />
            <span>下移任务组</span>
          </button>
        )}

        <div className={dividerCls} />

        <button
          type="button"
          onClick={() => {
            onUngroupLists?.(group.id);
            onClose();
          }}
          className={itemCls}
        >
          <FolderMinus className="w-4 h-4 text-[#8a8886]" />
          <span>解散分组（保留组内列表）</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onDeleteGroupWithLists?.(group.id);
            onClose();
          }}
          className={`${itemCls} !text-[#d13438]`}
        >
          <Trash2 className="w-4 h-4" />
          <span>
            {groupListCount > 0 ? `删除组及全部列表 (${groupListCount})` : '删除任务组'}
          </span>
        </button>
      </div>
    );
  }

  // List Context Menu
  const list = menu.list;
  return (
    <div
      ref={menuRef}
      className={panelCls}
      style={{ left: pos.left, top: pos.top }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {!list.isDefault && (
        <>
          <button
            type="button"
            onClick={() => {
              onRenameList(list);
              onClose();
            }}
            className={itemCls}
          >
            <Edit3 className="w-4 h-4 text-[#8a8886]" />
            <span>重命名列表</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onPickListEmoji(list);
              onClose();
            }}
            className={itemCls}
          >
            <Smile className="w-4 h-4 text-[#8a8886]" />
            <span>更换图标 / Emoji</span>
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => {
          onDuplicateList(list.id);
          onClose();
        }}
        className={itemCls}
      >
        <Copy className="w-4 h-4 text-[#8a8886]" />
        <span>复制列表</span>
      </button>

      {!list.isDefault && groups.length > 0 && (
        <div className="relative" onMouseEnter={() => setOpenSub('moveGroup')}>
          <button
            type="button"
            onClick={() => setOpenSub(openSub === 'moveGroup' ? null : 'moveGroup')}
            className={subTriggerCls}
          >
            <span className="flex items-center gap-2.5">
              <FolderInput className="w-4 h-4 text-[#8a8886]" />
              <span>移动到组...</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#8a8886]" />
          </button>

          {openSub === 'moveGroup' && (
            <div className={subPanelCls}>
              {list.groupId && (
                <button
                  type="button"
                  onClick={() => {
                    onMoveListToGroup(list.id, null);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <span>移出分组</span>
                </button>
              )}
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    onMoveListToGroup(list.id, g.id);
                    onClose();
                  }}
                  className={itemCls}
                >
                  <span className="truncate">{g.displayName}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!list.isDefault && (
        <>
          <div className={dividerCls} />
          <button
            type="button"
            onClick={() => {
              onDeleteList(list.id);
              onClose();
            }}
            className={`${itemCls} !text-[#d13438]`}
          >
            <Trash2 className="w-4 h-4" />
            <span>删除列表</span>
          </button>
        </>
      )}
    </div>
  );
};
