import React, { useState } from 'react';
import { Check, ClipboardCopy, X } from 'lucide-react';
import { TodoList, TodoTask } from '../types/todo';
import { buildTaskMarkdown, MarkdownRange } from '../utils/markdown';
import { getTodayStr } from '../utils/helpers';

interface CopyMarkdownModalProps {
  open: boolean;
  darkMode: boolean;
  tasks: TodoTask[];
  lists: TodoList[];
  onClose: () => void;
}

/** 「复制为 Markdown」：先选范围（今天 / 自定义日期），再复制到剪贴板。 */
export const CopyMarkdownModal: React.FC<CopyMarkdownModalProps> = ({
  open,
  darkMode,
  tasks,
  lists,
  onClose,
}) => {
  const today = getTodayStr();
  const [mode, setMode] = useState<'today' | 'custom'>('today');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [preview, setPreview] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const range: MarkdownRange = { mode, from, to };
  const result = buildTaskMarkdown(tasks, lists, range, today);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.content);
      setCopied(true);
      setPreview(`已复制 ${result.count} 项（${result.label}）到剪贴板`);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setPreview('复制失败，请重试');
    }
  };

  return (
    <div className="fixed inset-0 z-[75] bg-black/45 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[520px] rounded-xl border shadow-2xl ${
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
          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                { value: 'today' as const, label: '今天' },
                { value: 'custom' as const, label: '自定义范围' },
              ]
            ).map((opt) => {
              const active = mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMode(opt.value)}
                  className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                    active
                      ? 'text-white'
                      : darkMode
                      ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                      : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                  }`}
                  style={active ? { backgroundColor: '#2564cf' } : undefined}
                >
                  {opt.label}
                </button>
              );
            })}
            {mode === 'custom' && (
              <>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className={`px-2 py-1 rounded border text-[12px] outline-none ${
                    darkMode ? 'bg-[#1f1e1d] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9]'
                  }`}
                />
                <span className="text-[12px] text-[#8a8886]">~</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className={`px-2 py-1 rounded border text-[12px] outline-none ${
                    darkMode ? 'bg-[#1f1e1d] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9]'
                  }`}
                />
              </>
            )}
          </div>

          <div className={`text-[12px] ${darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'}`}>
            将复制 <b>{result.count}</b> 项未完成任务（{result.label}），含备注与子任务，按列表分组。
          </div>

          {preview && (
            <div className={`text-[12px] px-2 py-1.5 rounded ${copied ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/15 text-red-600'}`}>
              {preview}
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
