import React, { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  Download,
  ExternalLink,
  Eye,
  GripVertical,
  MoreHorizontal,
  Paperclip,
  PanelRightClose,
  Plus,
  Repeat,
  Star,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CategoryColor,
  ChecklistItem,
  RecurrencePattern,
  TaskAttachment,
  TodoList,
  TodoTask,
} from '../types/todo';
import {
  extractUrls,
  formatDueDateLabel,
  formatFileSize,
  formatRecurrenceLabel,
  formatRelativeDateTime,
  formatReminderLabel,
  getNextWeekMondayStr,
  getTodayStr,
  getTomorrowStr,
} from '../utils/helpers';
import { CATEGORY_STYLES } from '../utils/themes';

interface TaskDetailPanelProps {
  task: TodoTask;
  list?: TodoList;
  darkMode: boolean;
  accentColor: string;
  onClose: () => void;
  onUpdateTask: (patch: Partial<TodoTask>) => void;
  onToggleComplete: () => void;
  onToggleImportant: () => void;
  onToggleMyDay: () => void;
  onDeleteTask: () => void;
  onAddStep: (title: string) => void;
  onToggleStep: (stepId: string) => void;
  onUpdateStep: (stepId: string, title: string) => void;
  onDeleteStep: (stepId: string) => void;
  onReorderSteps: (draggedStepId: string, targetStepId: string) => void;
  onPromoteStep: (stepId: string) => void;
  onStepContextMenu?: (e: React.MouseEvent, step: ChecklistItem) => void;
  onToggleCategory: (color: CategoryColor) => void;
  onAddAttachment: (att: TaskAttachment) => void;
  onRemoveAttachment: (att: TaskAttachment) => void;
  onPreviewAttachment: (att: TaskAttachment) => void;
}

export const TaskDetailPanel: React.FC<TaskDetailPanelProps> = ({
  task,
  list,
  darkMode,
  accentColor,
  onClose,
  onUpdateTask,
  onToggleComplete,
  onToggleImportant,
  onToggleMyDay,
  onDeleteTask,
  onAddStep,
  onToggleStep,
  onUpdateStep,
  onDeleteStep,
  onReorderSteps,
  onPromoteStep,
  onStepContextMenu,
  onToggleCategory,
  onAddAttachment,
  onRemoveAttachment,
  onPreviewAttachment,
}) => {
  const [newStep, setNewStep] = useState('');
  const [openMenu, setOpenMenu] = useState<'reminder' | 'due' | 'repeat' | 'category' | null>(null);
  const [stepMenuId, setStepMenuId] = useState<string | null>(null);
  const [customInterval, setCustomInterval] = useState<number>(2);
  const [customUnit, setCustomUnit] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noteLinks = extractUrls(task.body);

  const isCompleted = task.status === 'completed';
  const isImportant = task.importance === 'high';
  const isInMyDay = task.myDayDate === getTodayStr();
  const dueInfo = formatDueDateLabel(task.dueDate);
  const reminderInfo = formatReminderLabel(task.reminderDateTime);
  const recurrenceLabel = formatRecurrenceLabel(task.recurrence);

  const cardCls = `rounded-[4px] border transition-colors ${
    darkMode
      ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
      : 'bg-white border-[#edebe9] text-[#323130]'
  }`;

  const rowBtnCls = `w-full flex items-center justify-between px-3.5 py-2.5 text-[13px] text-left cursor-pointer transition-colors ${
    darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#faf9f8]'
  }`;

  const handleStepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStep.trim()) return;
    onAddStep(newStep.trim());
    setNewStep('');
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/attachments', {
          method: 'POST',
          body: formData,
        });
        if (res.ok) {
          const att = (await res.json()) as TaskAttachment;
          onAddAttachment(att);
        } else {
          // Fallback: store small data URL locally in browser if server offline
          const reader = new FileReader();
          reader.onload = () => {
            onAddAttachment({
              id: `local_${Date.now()}`,
              name: file.name,
              storedName: '',
              size: file.size,
              mimeType: file.type || 'application/octet-stream',
              url: typeof reader.result === 'string' ? reader.result : '',
              createdAt: new Date().toISOString(),
            });
          };
          reader.readAsDataURL(file);
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const setQuickReminder = (hoursOffsetFromNow?: number, fixedTime?: { dayOffset: number; hour: number }) => {
    const dt = new Date();
    if (hoursOffsetFromNow !== undefined) {
      dt.setHours(dt.getHours() + hoursOffsetFromNow, 0, 0, 0);
    } else if (fixedTime) {
      dt.setDate(dt.getDate() + fixedTime.dayOffset);
      dt.setHours(fixedTime.hour, 0, 0, 0);
    }
    const localIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}:${String(
      dt.getMinutes()
    ).padStart(2, '0')}`;
    onUpdateTask({ reminderDateTime: localIso });
    setOpenMenu(null);
  };

  const setRepeat = (rec: RecurrencePattern | null) => {
    onUpdateTask({
      recurrence: rec,
      dueDate: rec && !task.dueDate ? getTodayStr() : task.dueDate,
    });
    setOpenMenu(null);
  };

  return (
    <aside
      onClick={() => setStepMenuId(null)}
      className={`w-[360px] max-w-[92vw] h-full shrink-0 flex flex-col border-l z-20 ${
        darkMode
          ? 'bg-[#201f1e] border-[#323130] text-[#f3f2f1]'
          : 'bg-[#faf9f8] border-[#edebe9] text-[#323130]'
      }`}
    >
      {/* Top Bar with Close Button */}
      <div
        className={`h-10 px-4 flex items-center justify-between shrink-0 ${
          darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
        }`}
      >
        <span className="text-[12px] font-medium truncate">
          {list ? `${list.emoji ? `${list.emoji} ` : ''}${list.displayName}` : '任务详情'}
        </span>
        <button
          type="button"
          onClick={onClose}
          title="关闭任务详情 (Esc)"
          aria-label="关闭任务详情"
          className={`p-1.5 -mr-1.5 rounded-[4px] transition-colors cursor-pointer ${
            darkMode
              ? 'text-[#a19f9d] hover:bg-[#323130] hover:text-white'
              : 'text-[#605e5c] hover:bg-[#edebe9] hover:text-[#323130]'
          }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-1 space-y-2.5">
        {/* Title & Steps Card */}
        <div className={`${cardCls} p-3`}>
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onToggleComplete}
              className={`mt-1 w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                isCompleted
                  ? 'border-transparent text-white'
                  : darkMode
                  ? 'border-[#8a8886] hover:border-white text-transparent hover:text-[#8a8886]'
                  : 'border-[#605e5c] hover:border-[#2564cf] text-transparent hover:text-[#2564cf]'
              }`}
              style={isCompleted ? { backgroundColor: accentColor } : undefined}
            >
              <Check className="w-3 h-3 stroke-[2.7]" />
            </button>

            <textarea
              rows={2}
              value={task.title}
              onChange={(e) => onUpdateTask({ title: e.target.value })}
              className={`flex-1 resize-none bg-transparent text-[15px] font-semibold outline-none leading-snug ${
                isCompleted ? 'line-through text-[#8a8886]' : ''
              }`}
            />

            <button
              type="button"
              onClick={onToggleImportant}
              className="mt-0.5 p-1 rounded cursor-pointer"
              style={isImportant ? { color: accentColor } : undefined}
            >
              <Star
                className={`w-[18px] h-[18px] ${
                  isImportant ? 'fill-current' : 'text-[#8a8886]'
                }`}
              />
            </button>
          </div>

          {/* Steps */}
          <div className="mt-3 space-y-1">
            {task.checklistItems.map((step) => (
              <div
                key={step.id}
                draggable
                onDragStart={(e) => {
                  e.stopPropagation();
                  e.dataTransfer.setData('text/step-id', step.id);
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const draggedId = e.dataTransfer.getData('text/step-id');
                  if (draggedId && draggedId !== step.id) {
                    onReorderSteps(draggedId, step.id);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setStepMenuId(null);
                  onStepContextMenu?.(e, step);
                }}
                className={`group relative flex items-center gap-2 py-1.5 px-1 rounded ${
                  darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                }`}
              >
                <GripVertical className="w-3.5 h-3.5 text-[#8a8886] opacity-0 group-hover:opacity-70 cursor-grab shrink-0" />
                <button
                  type="button"
                  onClick={() => onToggleStep(step.id)}
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
                    step.isChecked
                      ? 'border-transparent text-white'
                      : 'border-[#8a8886] text-transparent'
                  }`}
                  style={step.isChecked ? { backgroundColor: accentColor } : undefined}
                >
                  <Check className="w-2.5 h-2.5 stroke-[2.8]" />
                </button>
                <input
                  data-step-input={step.id}
                  type="text"
                  value={step.displayName}
                  onChange={(e) => onUpdateStep(step.id, e.target.value)}
                  className={`flex-1 bg-transparent text-[13px] outline-none ${
                    step.isChecked ? 'line-through text-[#8a8886]' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setStepMenuId(stepMenuId === step.id ? null : step.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/10 text-[#8a8886] cursor-pointer"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>

                {stepMenuId === step.id && (
                  <div
                    className={`absolute right-1 top-8 z-30 w-40 rounded shadow-lg border py-1 text-[12px] ${
                      darkMode
                        ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                        : 'bg-white border-[#edebe9] text-[#323130]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onPromoteStep(step.id);
                        setStepMenuId(null);
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 text-left cursor-pointer ${
                        darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                      }`}
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      提升为任务
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteStep(step.id);
                        setStepMenuId(null);
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-[#d13438] cursor-pointer ${
                        darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      删除步骤
                    </button>
                  </div>
                )}
              </div>
            ))}

            {/* Add Step Input */}
            <form onSubmit={handleStepSubmit} className="flex items-center gap-2.5 pt-1 px-1">
              <Plus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <input
                type="text"
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                placeholder={task.checklistItems.length > 0 ? '下一步' : '添加步骤'}
                className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#2564cf] dark:placeholder:text-[#78a5f2]"
              />
            </form>
          </div>
        </div>

        {/* Add to My Day */}
        <div className={cardCls}>
          <button type="button" onClick={onToggleMyDay} className={rowBtnCls}>
            <span
              className="flex items-center gap-3"
              style={isInMyDay ? { color: accentColor, fontWeight: 500 } : undefined}
            >
              <Sun className="w-4 h-4" />
              {isInMyDay ? '已添加到“我的一天”' : '添加到“我的一天”'}
            </span>
            {isInMyDay && (
              <X className="w-3.5 h-3.5 text-[#8a8886] hover:text-[#d13438]" />
            )}
          </button>
        </div>

        {/* Reminder / Due Date / Repeat */}
        <div className={`${cardCls} divide-y ${darkMode ? 'divide-[#3b3a39]' : 'divide-[#edebe9]'}`}>
          {/* Reminder */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'reminder' ? null : 'reminder')}
              className={rowBtnCls}
            >
              <span
                className={`flex items-center gap-3 ${
                  reminderInfo.isPast ? 'text-[#d13438]' : ''
                }`}
                style={
                  task.reminderDateTime && !reminderInfo.isPast
                    ? { color: accentColor, fontWeight: 500 }
                    : undefined
                }
              >
                <Bell className="w-4 h-4" />
                {task.reminderDateTime ? `在 ${reminderInfo.label} 时提醒我` : '提醒我'}
              </span>
              {task.reminderDateTime && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTask({ reminderDateTime: null });
                  }}
                  className="p-0.5 rounded hover:bg-black/10 text-[#8a8886]"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              )}
            </button>

            {openMenu === 'reminder' && (
              <div
                className={`p-2 border-t space-y-1 text-[12px] ${
                  darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#edebe9]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setQuickReminder(3)}
                  className={rowBtnCls}
                >
                  <span>今天晚些时候</span>
                  <span className="text-[#8a8886]">3小时后</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickReminder(undefined, { dayOffset: 1, hour: 9 })}
                  className={rowBtnCls}
                >
                  <span>明天</span>
                  <span className="text-[#8a8886]">09:00</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickReminder(undefined, { dayOffset: 7, hour: 9 })}
                  className={rowBtnCls}
                >
                  <span>下周</span>
                  <span className="text-[#8a8886]">09:00</span>
                </button>
                <div className="px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="text-[#8a8886]">自定义时间</span>
                  <input
                    type="datetime-local"
                    value={task.reminderDateTime || ''}
                    onChange={(e) => {
                      onUpdateTask({ reminderDateTime: e.target.value || null });
                      setOpenMenu(null);
                    }}
                    className={`px-2 py-1 rounded border text-[12px] ${
                      darkMode ? 'bg-[#323130] border-[#605e5c]' : 'bg-white border-[#c8c6c4]'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Due Date */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'due' ? null : 'due')}
              className={rowBtnCls}
            >
              <span
                className={`flex items-center gap-3 ${
                  dueInfo.isOverdue ? 'text-[#d13438] font-medium' : ''
                }`}
                style={
                  task.dueDate && !dueInfo.isOverdue
                    ? { color: accentColor, fontWeight: 500 }
                    : undefined
                }
              >
                <Calendar className="w-4 h-4" />
                {task.dueDate ? `${dueInfo.label}到期` : '添加截止日期'}
              </span>
              {task.dueDate && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTask({ dueDate: null });
                  }}
                  className="p-0.5 rounded hover:bg-black/10 text-[#8a8886]"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              )}
            </button>

            {openMenu === 'due' && (
              <div
                className={`p-2 border-t space-y-1 text-[12px] ${
                  darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#edebe9]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onUpdateTask({ dueDate: getTodayStr() });
                    setOpenMenu(null);
                  }}
                  className={rowBtnCls}
                >
                  <span>今天</span>
                  <span className="text-[#8a8886]">{getTodayStr()}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateTask({ dueDate: getTomorrowStr() });
                    setOpenMenu(null);
                  }}
                  className={rowBtnCls}
                >
                  <span>明天</span>
                  <span className="text-[#8a8886]">{getTomorrowStr()}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateTask({ dueDate: getNextWeekMondayStr() });
                    setOpenMenu(null);
                  }}
                  className={rowBtnCls}
                >
                  <span>下周一</span>
                  <span className="text-[#8a8886]">{getNextWeekMondayStr()}</span>
                </button>
                <div className="px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="text-[#8a8886]">选择日期</span>
                  <input
                    type="date"
                    value={task.dueDate || ''}
                    onChange={(e) => {
                      onUpdateTask({ dueDate: e.target.value || null });
                      setOpenMenu(null);
                    }}
                    className={`px-2 py-1 rounded border text-[12px] ${
                      darkMode ? 'bg-[#323130] border-[#605e5c]' : 'bg-white border-[#c8c6c4]'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Repeat */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'repeat' ? null : 'repeat')}
              className={rowBtnCls}
            >
              <span
                className="flex items-center gap-3"
                style={task.recurrence ? { color: accentColor, fontWeight: 500 } : undefined}
              >
                <Repeat className="w-4 h-4" />
                {task.recurrence ? `重复：${recurrenceLabel}` : '重复'}
              </span>
              {task.recurrence && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTask({ recurrence: null });
                  }}
                  className="p-0.5 rounded hover:bg-black/10 text-[#8a8886]"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              )}
            </button>

            {openMenu === 'repeat' && (
              <div
                className={`p-2 border-t space-y-1 text-[12px] ${
                  darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#edebe9]'
                }`}
              >
                {[
                  { label: '每天', pattern: { type: 'daily' as const, interval: 1 } },
                  { label: '工作日', pattern: { type: 'weekdays' as const, interval: 1 } },
                  { label: '每周', pattern: { type: 'weekly' as const, interval: 1 } },
                  { label: '每月', pattern: { type: 'monthly' as const, interval: 1 } },
                  { label: '每年', pattern: { type: 'yearly' as const, interval: 1 } },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setRepeat(opt.pattern)}
                    className={rowBtnCls}
                  >
                    <span>{opt.label}</span>
                    {task.recurrence?.type === opt.pattern.type && (task.recurrence.interval || 1) === 1 && (
                      <Check className="w-3.5 h-3.5" style={{ color: accentColor }} />
                    )}
                  </button>
                ))}

                {/* Custom Recurrence Interval */}
                <div className="pt-1.5 mt-1 border-t border-[#edebe9] dark:border-[#3b3a39] px-2 space-y-1.5">
                  <div className="text-[11px] text-[#8a8886] font-medium">自定义重复间隔</div>
                  <div className="flex items-center gap-1.5">
                    <span>每</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={customInterval}
                      onChange={(e) => setCustomInterval(Math.max(1, Number(e.target.value) || 1))}
                      className={`w-14 px-1.5 py-1 rounded border text-[12px] text-center ${
                        darkMode ? 'bg-[#323130] border-[#605e5c]' : 'bg-white border-[#c8c6c4]'
                      }`}
                    />
                    <select
                      value={customUnit}
                      onChange={(e) =>
                        setCustomUnit(e.target.value as 'daily' | 'weekly' | 'monthly' | 'yearly')
                      }
                      className={`flex-1 px-1.5 py-1 rounded border text-[12px] ${
                        darkMode ? 'bg-[#323130] border-[#605e5c]' : 'bg-white border-[#c8c6c4]'
                      }`}
                    >
                      <option value="daily">天</option>
                      <option value="weekly">周</option>
                      <option value="monthly">个月</option>
                      <option value="yearly">年</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setRepeat({ type: customUnit, interval: customInterval })}
                      className="px-2 py-1 rounded text-white text-[11px] cursor-pointer"
                      style={{ backgroundColor: accentColor }}
                    >
                      应用
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Categories */}
        <div className={cardCls}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'category' ? null : 'category')}
            className={rowBtnCls}
          >
            <span className="flex items-center gap-3">
              <Tag className="w-4 h-4 text-[#8a8886]" />
              {task.categories.length > 0 ? '已选类别' : '选择类别'}
            </span>
            <div className="flex items-center gap-1">
              {task.categories.map((cat) => (
                <span
                  key={cat}
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: CATEGORY_STYLES[cat].dot }}
                />
              ))}
            </div>
          </button>

          {openMenu === 'category' && (
            <div
              className={`p-2.5 border-t grid grid-cols-2 gap-1.5 ${
                darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
              }`}
            >
              {(Object.keys(CATEGORY_STYLES) as CategoryColor[]).map((color) => {
                const st = CATEGORY_STYLES[color];
                const active = task.categories.includes(color);
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => onToggleCategory(color)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded text-[12px] cursor-pointer border ${
                      active ? 'ring-1 ring-current' : 'border-transparent'
                    }`}
                    style={{
                      backgroundColor: darkMode ? st.darkBg : st.bg,
                      color: darkMode ? st.darkText : st.text,
                    }}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: st.dot }} />
                      {st.label}
                    </span>
                    {active && <Check className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Local File Attachments (Supports real local file upload & preview!) */}
        <div className={`${cardCls} p-3 space-y-2`}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className={`w-full flex items-center gap-3 text-[13px] cursor-pointer ${
              darkMode ? 'hover:text-white' : 'hover:text-[#2564cf]'
            }`}
          >
            <Paperclip className="w-4 h-4 text-[#8a8886]" />
            <span>{uploading ? '正在保存到本地...' : '添加文件（纯本地存储可预览）'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFileUpload(e.target.files);
              e.target.value = '';
            }}
          />

          {task.attachments.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {task.attachments.map((att) => (
                <div
                  key={att.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-[12px] border ${
                    darkMode
                      ? 'bg-[#201f1e] border-[#3b3a39]'
                      : 'bg-[#faf9f8] border-[#edebe9]'
                  }`}
                >
                  <div
                    onClick={() => onPreviewAttachment(att)}
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="truncate font-medium hover:underline">{att.name}</div>
                    <div className="text-[11px] text-[#8a8886]">{formatFileSize(att.size)}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreviewAttachment(att)}
                      title="预览文件"
                      className="p-1 rounded hover:bg-black/10 text-[#605e5c] dark:text-[#a19f9d] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={att.url}
                      download={att.name}
                      title="下载"
                      className="p-1 rounded hover:bg-black/10 text-[#605e5c] dark:text-[#a19f9d]"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(att)}
                      title="移除附件"
                      className="p-1 rounded hover:bg-black/10 text-[#d13438] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notes */}
        <div className={`${cardCls} p-3`}>
          <textarea
            rows={4}
            value={task.body}
            onChange={(e) => onUpdateTask({ body: e.target.value })}
            placeholder="添加备注"
            className="w-full resize-y bg-transparent text-[13px] outline-none leading-relaxed placeholder:text-[#8a8886]"
          />
          {noteLinks.length > 0 && (
            <div className="mt-2 pt-2 border-t border-[#edebe9] dark:border-[#3b3a39] space-y-1">
              <div className="text-[11px] text-[#8a8886]">备注中的链接：</div>
              <div className="flex flex-wrap gap-1.5">
                {noteLinks.map((url) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded text-[11px] bg-[#2564cf]/10 text-[#2564cf] dark:text-[#78a5f2] hover:underline truncate"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{url}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
          {task.bodyLastModifiedDateTime && (
            <div className="text-[11px] text-[#8a8886] mt-1">
              更新于 {formatRelativeDateTime(task.bodyLastModifiedDateTime)}
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div
        className={`h-11 px-3 border-t flex items-center justify-between text-[12px] shrink-0 ${
          darkMode
            ? 'border-[#323130] text-[#a19f9d] bg-[#201f1e]'
            : 'border-[#edebe9] text-[#605e5c] bg-[#faf9f8]'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          title="收起详情面板"
          className={`p-1.5 rounded cursor-pointer ${
            darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#edebe9]'
          }`}
        >
          <PanelRightClose className="w-4 h-4" />
        </button>

        <span>创建于 {formatRelativeDateTime(task.createdDateTime).split(' ')[0]}</span>

        <button
          type="button"
          onClick={onDeleteTask}
          title="删除任务"
          className={`p-1.5 rounded text-[#8a8886] hover:text-[#d13438] cursor-pointer ${
            darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#edebe9]'
          }`}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
