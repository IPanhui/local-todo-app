import React from 'react';
import { Lightbulb, Loader2, Plus, Sparkles, X } from 'lucide-react';
import { TodoList, TodoTask } from '../types/todo';
import { formatDueDateLabel, getTodayStr } from '../utils/helpers';
import { AiSuggestionItem } from '../utils/aiSuggestions';

interface MyDaySuggestionsDrawerProps {
  tasks: TodoTask[];
  lists: TodoList[];
  darkMode: boolean;
  accentColor: string;
  onClose: () => void;
  onAddToMyDay: (taskId: string) => void;
  onTaskContextMenu?: (e: React.MouseEvent, task: TodoTask) => void;
  aiEnabled: boolean;
  aiLoading: boolean;
  aiText: string;
  aiItems: AiSuggestionItem[];
  aiError: string | null;
  onAskAi: () => void;
}

export const MyDaySuggestionsDrawer: React.FC<MyDaySuggestionsDrawerProps> = ({
  tasks,
  lists,
  darkMode,
  accentColor,
  onClose,
  onAddToMyDay,
  onTaskContextMenu,
  aiEnabled,
  aiLoading,
  aiText,
  aiItems,
  aiError,
  onAskAi,
}) => {
  const today = getTodayStr();
  const listMap = new Map(lists.map((l) => [l.id, l]));
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  const candidates = tasks.filter(
    (t) => t.status !== 'completed' && t.myDayDate !== today
  );

  const overdueOrToday = candidates.filter((t) => t.dueDate && t.dueDate <= today);
  const recent = candidates
    .filter((t) => !t.dueDate || t.dueDate > today)
    .slice(0, 12);

  const renderItem = (task: TodoTask) => {
    const list = listMap.get(task.listId);
    const dueInfo = formatDueDateLabel(task.dueDate);
    return (
      <div
        key={task.id}
        onContextMenu={(e) => onTaskContextMenu?.(e, task)}
        className={`flex items-center justify-between gap-2.5 p-2.5 rounded-[4px] border mb-1.5 animate-task-enter transition-all duration-150 ease-out hover:-translate-y-[0.5px] hover:shadow-xs ${
          darkMode
            ? 'bg-[#292827] border-[#3b3a39] hover:border-[#484644] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] hover:border-[#c8c6c4] text-[#323130]'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="text-[13px] truncate">{task.title}</div>
          <div className="text-[11px] text-[#8a8886] flex items-center gap-2 mt-0.5">
            {list && <span>{list.displayName}</span>}
            {task.dueDate && (
              <span className={dueInfo.isOverdue ? 'text-[#d13438]' : ''}>
                {dueInfo.label}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onAddToMyDay(task.id)}
          title="添加到“我的一天”"
          className="p-1.5 rounded-full hover:bg-black/10 transition-all duration-150 hover:scale-110 active:scale-90 cursor-pointer shrink-0"
          style={{ color: accentColor }}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    );
  };

  const renderAiItem = (item: AiSuggestionItem) => {
    const task = taskMap.get(item.taskId);
    if (!task) return null;
    const list = listMap.get(task.listId);
    return (
      <div
        key={item.taskId}
        className={`flex items-start justify-between gap-2.5 p-2.5 rounded-[4px] border mb-1.5 animate-task-enter ${
          darkMode
            ? 'bg-[#292827] border-[#484644] text-[#f3f2f1]'
            : 'bg-white border-[#c8c6c4] text-[#323130]'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="text-[13px] truncate font-medium">{task.title}</div>
          <div className="text-[11px] text-[#8a8886] flex items-center gap-2 mt-0.5">
            {list && <span>{list.displayName}</span>}
            <span className="truncate">{item.reason}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onAddToMyDay(task.id)}
          title="添加到“我的一天”"
          className="p-1.5 rounded-full hover:bg-black/10 transition-all duration-150 hover:scale-110 active:scale-90 cursor-pointer shrink-0"
          style={{ color: accentColor }}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    );
  };

  return (
    <aside
      className={`w-[320px] max-w-[90vw] h-full shrink-0 flex flex-col border-l z-20 ${
        darkMode
          ? 'bg-[#201f1e] border-[#323130] text-[#f3f2f1]'
          : 'bg-[#faf9f8] border-[#edebe9] text-[#323130]'
      }`}
    >
      <div
        className={`h-12 px-4 flex items-center justify-between border-b shrink-0 ${
          darkMode ? 'border-[#323130]' : 'border-[#edebe9]'
        }`}
      >
        <div className="flex items-center gap-2 font-semibold text-[15px]">
          <Lightbulb className="w-4 h-4 text-amber-500" />
          <span>建议</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-black/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* AI suggestions */}
        <div
          className={`rounded-[6px] border p-2.5 ${
            darkMode ? 'border-[#3b3a39] bg-[#252423]' : 'border-[#e1dfdd] bg-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold">
              <Sparkles className="w-3.5 h-3.5" style={{ color: accentColor }} />
              <span>AI 建议</span>
            </div>
            <button
              type="button"
              onClick={onAskAi}
              disabled={!aiEnabled || aiLoading}
              className={`px-2 py-0.5 rounded text-[11px] border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default ${
                darkMode
                  ? 'border-[#3b3a39] hover:bg-[#323130]'
                  : 'border-[#e1dfdd] hover:bg-[#f3f2f1]'
              }`}
              style={{ color: aiEnabled ? accentColor : undefined }}
            >
              {aiLoading ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  分析中
                </span>
              ) : aiItems.length > 0 || aiText || aiError ? (
                '重新生成'
              ) : (
                '生成'
              )}
            </button>
          </div>

          <div className="mt-2">
            {!aiEnabled ? (
              <div className="text-[11px] text-[#8a8886]">
                AI 助手未启用（可在设置里开启后使用）
              </div>
            ) : aiLoading ? (
              <div className="text-[11px] text-[#8a8886]">
                AI 正在结合紧急程度和重要性分析你的任务…
              </div>
            ) : aiError ? (
              <div className="text-[11px] text-[#d13438]">{aiError}</div>
            ) : aiItems.length > 0 ? (
              <div className="space-y-0">{aiItems.map(renderAiItem)}</div>
            ) : aiText ? (
              <div className="text-[12px] leading-relaxed whitespace-pre-wrap break-words">
                {aiText}
              </div>
            ) : (
              <div className="text-[11px] text-[#8a8886]">
                点「生成」，让 AI 挑出今天最该做的几件事。
              </div>
            )}
          </div>
        </div>

        {candidates.length === 0 && (
          <div className="text-center py-8 text-[13px] text-[#8a8886]">
            太棒了！所有未完成的任务都已加入“我的一天”。
          </div>
        )}

        {overdueOrToday.length > 0 && (
          <div>
            <div className="text-[12px] font-semibold text-[#8a8886] mb-2">
              今天到期或已逾期
            </div>
            {overdueOrToday.map(renderItem)}
          </div>
        )}

        {recent.length > 0 && (
          <div>
            <div className="text-[12px] font-semibold text-[#8a8886] mb-2">
              较早创建的任务
            </div>
            {recent.map(renderItem)}
          </div>
        )}
      </div>
    </aside>
  );
};
