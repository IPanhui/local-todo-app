import React, { useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Paperclip,
  Repeat,
  Star,
  Sun,
} from 'lucide-react';
import { SwipeAction, TodoList, TodoTask } from '../types/todo';
import { normalizeProgress, progressColor } from '../utils/progress';
import {
  formatDueDateLabel,
  formatRecurrenceLabel,
  formatReminderLabel,
  getTodayStr,
} from '../utils/helpers';

/** Panel colour per swipe action, mirroring Microsoft To Do's blue / green / red cues. */
const SWIPE_COLORS: Record<SwipeAction, string> = {
  myDay: '#2564cf',
  complete: '#107c10',
  important: '#ca5010',
  delete: '#d13438',
  none: '#a19f9d',
};

interface TaskRowProps {
  task: TodoTask;
  list?: TodoList;
  isSelected: boolean;
  isMultiSelected?: boolean;
  showListBadge: boolean;
  showMyDayBadge: boolean;
  darkMode: boolean;
  compactMode: boolean;
  accentColor: string;
  onSelect: (e: React.MouseEvent) => void;
  onToggleComplete: () => void;
  onToggleImportant: () => void;
  onTagClick?: (tag: string) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  /** Trackpad horizontal swipe (left / right) on this row. */
  onSwipe?: (direction: 'left' | 'right') => void;
  /** Action labels shown while swiping (for the coloured hint strip). */
  swipeLeftLabel?: string;
  swipeRightLabel?: string;
  /** Flip the horizontal direction (some trackpad drivers report inverted deltaX). */
  swipeInvert?: boolean;
  /** 子任务数量与折叠状态（标题后的箭头）。 */
  childCount?: number;
  childrenOpen?: boolean;
  onToggleChildren?: () => void;
  /** 依赖标记：前置未完成时显示「等待中」。 */
  blockedLabel?: string;
  /** Action types, used to colour the revealed panel (like Microsoft To Do). */
  swipeLeftAction?: SwipeAction;
  swipeRightAction?: SwipeAction;
  /** Show the inline progress bar (settings.showProgress). */
  showProgress?: boolean;
  /** Disable the mount-in animation for virtualized lists (avoids jank while fast scrolling). */
  animateEnter?: boolean;
}

export const TaskRow: React.FC<TaskRowProps> = ({
  task,
  list,
  isSelected,
  isMultiSelected,
  showListBadge,
  showMyDayBadge,
  darkMode,
  compactMode,
  accentColor,
  onSelect,
  onToggleComplete,
  onToggleImportant,
  onTagClick,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
  onSwipe,
  swipeLeftLabel = '',
  swipeRightLabel = '',
  swipeInvert = false,
  blockedLabel = '',
  childCount = 0,
  childrenOpen = true,
  onToggleChildren,
  swipeLeftAction = 'none',
  swipeRightAction = 'none',
  showProgress: showProgressProp = true,
  animateEnter = true,
}) => {
  const isCompleted = task.status === 'completed';
  const taskProgress = normalizeProgress(task.progress);
  const showProgress = showProgressProp && taskProgress > 0;
  const isImportant = task.importance === 'high';
  const isInMyDay = task.myDayDate === getTodayStr();
  const dueInfo = formatDueDateLabel(task.dueDate);
  const reminderInfo = formatReminderLabel(task.reminderDateTime);
  const recurrenceLabel = formatRecurrenceLabel(task.recurrence);

  const completedSteps = task.checklistItems.filter((s) => s.isChecked).length;
  const totalSteps = task.checklistItems.length;

  const hasMeta =
    (showListBadge && list) ||
    (showMyDayBadge && isInMyDay) ||
    totalSteps > 0 ||
    task.dueDate ||
    task.reminderDateTime ||
    task.recurrence ||
    task.body.trim().length > 0 ||
    task.attachments.length > 0 ||
    task.categories.length > 0;

  // Trackpad two-finger horizontal swipe, Microsoft To Do style: the row follows the
  // gesture, and the action only fires when the gesture ends past the threshold, so
  // sliding back cancels it.
  // Long travel like Microsoft To Do: the row can be dragged most of the way across its
  // width, so there is plenty of room and it can always be slid back to cancel.
  const swipeRowRef = useRef<HTMLDivElement | null>(null);
  const swipeOffsetRef = useRef(0);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [swipeActive, setSwipeActive] = useState(false);
  const swipeTimerRef = useRef<number | null>(null);

  const maxTravel = () => {
    const width = swipeRowRef.current?.getBoundingClientRect().width || 360;
    return Math.max(140, Math.min(width * 0.72, 420));
  };
  const commitThreshold = () => Math.max(90, maxTravel() * 0.42);

  const finishSwipe = () => {
    const offset = swipeOffsetRef.current;
    setSwipeActive(false);
    if (!onSwipe || Math.abs(offset) < commitThreshold()) {
      swipeOffsetRef.current = 0;
      setSwipeOffset(0);
      return;
    }
    const direction: 'left' | 'right' = offset < 0 ? 'left' : 'right';
    // Snap the rest of the way, run the action, then spring back.
    swipeOffsetRef.current = direction === 'left' ? -maxTravel() : maxTravel();
    setSwipeOffset(swipeOffsetRef.current);
    window.setTimeout(() => {
      swipeOffsetRef.current = 0;
      setSwipeOffset(0);
      onSwipe(direction);
    }, 150);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!onSwipe) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    // Default follows the finger; some trackpad drivers report the opposite sign, hence the toggle.
    const delta = swipeInvert ? e.deltaX : -e.deltaX;
    const limit = maxTravel();
    const next = Math.max(-limit, Math.min(limit, swipeOffsetRef.current + delta));
    swipeOffsetRef.current = next;
    setSwipeOffset(next);
    setSwipeActive(true);
    if (swipeTimerRef.current) window.clearTimeout(swipeTimerRef.current);
    swipeTimerRef.current = window.setTimeout(finishSwipe, 300);
  };

  const renderTitleWithTags = (text: string) => {
    const parts = text.split(/(#[\w\u4e00-\u9fa5_-]+)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('#') && part.length > 1) {
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTagClick?.(part);
            }}
            title={`点击筛选标签 ${part}`}
            className={`inline px-1 rounded font-medium hover:underline cursor-pointer ${
              isCompleted
                ? 'text-[#8a8886]'
                : darkMode
                ? 'text-[#78a5f2] bg-[#78a5f2]/12'
                : 'text-[#2564cf] bg-[#2564cf]/8'
            }`}
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div ref={swipeRowRef} className="relative overflow-hidden rounded-[4px]">
      {swipeOffset !== 0 && (
        <div
          className="absolute inset-y-0 flex items-center justify-center overflow-hidden select-none pointer-events-none"
          style={{
            width: Math.abs(swipeOffset),
            left: swipeOffset > 0 ? 0 : undefined,
            right: swipeOffset < 0 ? 0 : undefined,
            backgroundColor:
              swipeOffset > 0 ? SWIPE_COLORS[swipeRightAction] : SWIPE_COLORS[swipeLeftAction],
            borderRadius: 4,
          }}
        >
          <span className="flex items-center gap-1.5 px-2 text-[12px] font-semibold text-white whitespace-nowrap">
            {swipeOffset > 0 ? swipeRightLabel : swipeLeftLabel}
          </span>
        </div>
      )}
      <div
      draggable
      data-task-id={task.id}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={(e) => {
        const onTitle = Boolean((e.target as HTMLElement).closest?.('[data-row-title]'));
        if (onTitle && childCount > 0 && onToggleChildren) {
          onToggleChildren();
          return;
        }
        onSelect(e);
      }}
      onDoubleClick={(e) => {
        if (childCount > 0) onSelect(e);
      }}
      onContextMenu={onContextMenu}
      onWheel={handleWheel}
      style={{
        transform: `translateX(${swipeOffset}px)`,
        transition: swipeOffset === 0 ? 'transform 200ms cubic-bezier(0.22,1,0.36,1)' : 'none',
        position: 'relative',
        zIndex: 1,
      }}
      className={`task-row group flex items-start gap-3 px-4 select-none ${
        compactMode ? 'py-2' : 'py-2.5'
      } rounded-[4px] cursor-pointer ${
        animateEnter ? 'animate-task-enter' : ''
      } transition-[background-color,border-color,box-shadow,transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[0.5px] active:translate-y-0 active:scale-[0.996] border ${
        isMultiSelected
          ? darkMode
            ? 'bg-[#2564cf]/25 border-[#78a5f2] shadow-[0_2px_8px_rgba(37,100,207,0.22)]'
            : 'bg-[#deecf9] border-[#2564cf] shadow-[0_2px_8px_rgba(37,100,207,0.12)]'
          : isSelected
          ? darkMode
            ? 'bg-[#2d2c2b] border-[#78a5f2] shadow-[0_2px_8px_rgba(0,0,0,0.28)]'
            : 'bg-[#eff6fc] border-[#2564cf]/60 shadow-[0_2px_8px_rgba(37,100,207,0.1)]'
          : darkMode
          ? 'bg-[#252423] hover:bg-[#2d2c2b] border-[#323130] shadow-[0_1px_2px_rgba(0,0,0,0.16)]'
          : 'bg-white hover:bg-[#faf9f8] border-transparent shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:shadow-[0_3px_10px_rgba(0,0,0,0.08)]'
      }`}
    >
      {/* Completion Circle */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleComplete();
        }}
        title={isCompleted ? '标记为未完成' : '标记为已完成'}
        className={`mt-0.5 w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110 active:scale-95 cursor-pointer ${
          isCompleted
            ? 'border-transparent text-white animate-ring-pop'
            : darkMode
            ? 'border-[#8a8886] hover:border-white text-transparent hover:text-[#8a8886]'
            : 'border-[#605e5c] hover:border-[#2564cf] text-transparent hover:text-[#2564cf]'
        }`}
        style={isCompleted ? { backgroundColor: accentColor } : undefined}
      >
        <Check className={`w-3 h-3 stroke-[2.7] ${isCompleted ? 'animate-check-pop' : ''}`} />
      </button>

      {/* Title & Metadata */}
      <div className="flex-1 min-w-0">
        <div
          className={`text-[14px] leading-snug break-words whitespace-pre-wrap transition-colors duration-200 ${
            isCompleted
              ? 'line-through text-[#8a8886]'
              : darkMode
              ? 'text-[#f3f2f1]'
              : 'text-[#323130]'
          }`}
        >
          <span data-row-title>{renderTitleWithTags(task.title)}</span>
          {childCount > 0 && onToggleChildren && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleChildren();
              }}
              title={childrenOpen ? '收起子任务' : '展开子任务'}
              className="ml-1 inline-flex items-center align-middle p-0.5 rounded text-[#8a8886] hover:text-[#2564cf] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              {childrenOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          )}
          {blockedLabel && (
            <span className="ml-2 inline-flex items-center gap-1 align-middle px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400 whitespace-nowrap">
              {blockedLabel}
            </span>
          )}
          {showProgress && (
            <span className="inline-flex items-center gap-1.5 ml-2 align-middle whitespace-nowrap">
              <span
                className="inline-block w-[56px] h-[6px] rounded-full overflow-hidden align-middle"
                style={{
                  backgroundColor: darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.10)',
                }}
              >
                <span
                  className="block h-full rounded-full transition-[width] duration-300 ease-out"
                  style={{ width: `${taskProgress}%`, backgroundColor: progressColor(taskProgress) }}
                />
              </span>
              <span
                className="text-[11px] font-medium tabular-nums"
                style={{ color: progressColor(taskProgress) }}
              >
                {taskProgress}%
              </span>
            </span>
          )}
        </div>

        {hasMeta && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[12px]">
            {showListBadge && list && (
              <span className={darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'}>
                {list.emoji ? `${list.emoji} ` : ''}
                {list.displayName}
              </span>
            )}

            {showMyDayBadge && isInMyDay && (
              <span
                className={`inline-flex items-center gap-1 ${
                  darkMode ? 'text-[#78a5f2]' : 'text-[#2564cf]'
                }`}
              >
                <Sun className="w-3 h-3" />
                我的一天
              </span>
            )}


            {task.dueDate && (
              <span
                className={`inline-flex items-center gap-1 ${
                  dueInfo.isOverdue && !isCompleted
                    ? 'text-[#d13438] font-medium'
                    : dueInfo.isToday && !isCompleted
                    ? darkMode
                      ? 'text-[#78a5f2]'
                      : 'text-[#2564cf]'
                    : darkMode
                    ? 'text-[#a19f9d]'
                    : 'text-[#605e5c]'
                }`}
              >
                <Calendar className="w-3 h-3" />
                {dueInfo.label}
              </span>
            )}

            {task.reminderDateTime && (
              <span
                className={`inline-flex items-center gap-1 ${
                  reminderInfo.isPast && !isCompleted
                    ? 'text-[#d13438]'
                    : darkMode
                    ? 'text-[#a19f9d]'
                    : 'text-[#605e5c]'
                }`}
              >
                <Bell className="w-3 h-3" />
                {reminderInfo.label}
              </span>
            )}

            {task.recurrence && (
              <span
                className={`inline-flex items-center gap-1 ${
                  darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
                }`}
              >
                <Repeat className="w-3 h-3" />
                {recurrenceLabel}
              </span>
            )}

            {task.body.trim().length > 0 && (
              <span
                title="包含备注"
                className={`inline-flex items-center ${
                  darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
                }`}
              >
                <FileText className="w-3 h-3" />
              </span>
            )}

            {task.attachments.length > 0 && (
              <span
                title={`${task.attachments.length} 个本地附件`}
                className={`inline-flex items-center gap-0.5 ${
                  darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
                }`}
              >
                <Paperclip className="w-3 h-3" />
                {task.attachments.length}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Importance Star */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleImportant();
        }}
        title={isImportant ? '取消重要标记' : '标记为重要'}
        className={`mt-0.5 p-1 rounded transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-115 active:scale-90 cursor-pointer shrink-0 ${
          isImportant
            ? 'text-[#2564cf] dark:text-[#78a5f2]'
            : 'text-[#8a8886] opacity-70 group-hover:opacity-100 hover:text-[#2564cf]'
        }`}
        style={isImportant ? { color: accentColor } : undefined}
      >
        <Star className={`w-[17px] h-[17px] ${isImportant ? 'fill-current animate-check-pop' : ''}`} />
      </button>
      </div>
    </div>
  );
};
