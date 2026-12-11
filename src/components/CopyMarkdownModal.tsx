import React, { useState } from 'react';
import { Check, ClipboardCopy, X } from 'lucide-react';
import { TodoList, TodoTask } from '../types/todo';
import { buildTaskMarkdown, MarkdownRange } from '../utils/markdown';
import { getTodayStr } from '../utils/helpers';

type RangeMode = 'today' | 'month' | 'quarter' | 'halfYear' | 'year' | 'all' | 'custom';
type StatusScope = 'all' | 'todo' | 'done';
type ListScope = 'current' | 'all';

interface CopyMarkdownModalProps {
  open: boolean;
  darkMode: boolean;
  tasks: TodoTask[];
  lists: TodoList[];
  /** Current list id (null for smart views). */
  currentListId?: string | null;
  currentListName?: string;
  onClose: () => void;
}

const RANGE_OPTIONS: { value: RangeMode; label: string }[] = [
  { value: 'today', label: '今天' },
  { value: 'month', label: '最近一月' },
  { value: 'quarter', label: '最近三月' },
  { value: 'halfYear', label: '最近半年' },
  { value: 'year', label: '最近一年' },
  { value: 'all', label: '所有' },
  { value: 'custom', label: '自定义' },
];

const STATUS_OPTIONS: { value: StatusScope; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'todo', label: '未完成' },
  { value: 'done', label: '已完成' },
];

function shiftDate(base: string, months: number): string {
  const [y, m, d] = base.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  date.setMonth(date.getMonth() - months);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 「复制为 Markdown」：范围 + 状态 + 列表范围，然后复制到剪贴板。 */
export const CopyMarkdownModal: React.FC<CopyMarkdownModalProps> = ({
  open,
  darkMode,
  tasks,
  lists,
  currentListId,
  currentListName,
  onClose,
}) => {
  const today = getTodayStr();
  const [rangeMode, setRangeMode] = useState<RangeMode>('today');
  const [status, setStatus] = useState<StatusScope>('all');
  const [listScope, setListScope] = useState<ListScope>(currentListId ? 'current' : 'all');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const range: MarkdownRange =
    rangeMode === 'custom'
      ? { mode: 'custom', from, to }
      : rangeMode === 'today'
      ? { mode: 'today' }
      : rangeMode === 'all'
      ? { mode: 'custom', from: '', to: '' }
      : { mode: 'custom', from: shiftDate(today, rangeMode === 'month' ? 1 : rangeMode === 'quarter' ? 3 : rangeMode === 'halfYear' ? 6 : 12), to: today };

  const scopedTasks = listScope === 'current' && currentListId
    ? tasks.filter((t) => t.listId === currentListId)
    : tasks;

  const result = buildTaskMarkdown(
    scopedTasks,
    listScope === 'current' && currentListId
      ? lists.filter((l) => l.id === currentListId)
      : lists,
    range,
    today,
    status
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.content);
      setCopied(true);
      setFeedback(`已复制 ${result.count} 项（${result.label}）`);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setFeedback('复制失败，请重试');
    }
  };

  const chip = (active: boolean) =>
    `px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
      active
        ? 'text-white'
        : darkMode
        ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
        : 'text-[#605e5c] hover:bg-[#f3f2f1]'
    }`;

  const dateInput = `px-2 py-1 rounded border text-[12px] outline-none ${
    darkMode ? 'bg-[#1f1e1d] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9]'
  }`;

  return (
    <div className="fixed inset-0 z-[75] bg-black/45 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[560px] rounded-xl border shadow-2xl ${
          darkMode ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className={`flex items-center justify-between px-4 py-3 border-b ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <div className="flex items-center gap-2">
            <ClipboardCopy className="w-4 h-4 text-[#2564cf]" />
            <span className="text-[14px] font-semibold">复制为 Markdown</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 space-y-3">
          <div>
            <div className="text-[11.5px] text-[#8a8886] mb-1">列表范围</div>
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { value: 'current' as const, label: currentListName ? `当前列表（${currentListName}）` : '当前列表' },
                  { value: 'all' as const, label: '所有列表' },
                ]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setListScope(opt.value)}
                  className={chip(listScope === opt.value)}
                  style={listScope === opt.value ? { backgroundColor: '#2564cf' } : undefined}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11.5px] text-[#8a8886] mb-1">状态</div>
            <div className="flex items-center gap-1 flex-wrap">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatus(opt.value)}
                  className={chip(status === opt.value)}
                  style={status === opt.value ? { backgroundColor: '#2564cf' } : undefined}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11.5px] text-[#8a8886] mb-1">时间范围（按截止日期，今天优先用「我的一天」）</div>
            <div className="flex items-center gap-1 flex-wrap">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRangeMode(opt.value)}
                  className={chip(rangeMode === opt.value)}
                  style={rangeMode === opt.value ? { backgroundColor: '#2564cf' } : undefined}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {rangeMode === 'custom' && (
              <div className="flex items-center gap-2 mt-2">
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={dateInput} />
                <span className="text-[12px] text-[#8a8886]">~</span>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={dateInput} />
              </div>
            )}
          </div>

          <div className={`text-[12px] ${darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'}`}>
            将复制 <b>{result.count}</b> 项（{result.label}），含备注与子任务、按列表分组。
            {status !== 'all' && (status === 'done' ? ' 仅已完成任务。' : ' 仅未完成任务。')}
          </div>

          {feedback && (
            <div
              className={`text-[12px] px-2 py-1.5 rounded ${
                copied ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/15 text-red-600'
              }`}
            >
              {feedback}
            </div>
          )}
        </div>

        <div className={`flex items-center justify-end gap-2 px-4 py-3 border-t ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <button
            type="button"
            onClick={onClose}
            className={`px-3 py-1.5 rounded text-[13px] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] text-white cursor-pointer"
            style={{ backgroundColor: '#2564cf' }}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
