import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { TodoTask } from '../types/todo';
import { predecessorsOf } from '../utils/dependencies';

interface DependencyPickerModalProps {
  open: boolean;
  darkMode: boolean;
  task: TodoTask;
  /** Candidate tasks to pick from (already filtered to the page scope). */
  allTasks: TodoTask[];
  onClose: () => void;
  onPick: (taskId: string) => void;
}

/** 「添加前置」大窗口：搜索 + 多选，一次性加多个前置。 */
export const DependencyPickerModal: React.FC<DependencyPickerModalProps> = ({
  open,
  darkMode,
  task,
  allTasks,
  onClose,
  onPick,
}) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);

  const existing = predecessorsOf(task);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const timeOf = (t: TodoTask) => t.reminderDateTime || t.dueDate || t.createdDateTime || '';
    return allTasks
      .filter((t) => t.id !== task.id)
      .filter((t) => !existing.includes(t.id))
      .filter((t) => (q ? t.title.toLowerCase().includes(q) || (t.body || '').toLowerCase().includes(q) : true))
      .sort((a, b) => {
        // 未完成优先，其次按提醒/截止时间，最后是已完成
        const da = a.status === 'completed' ? 1 : 0;
        const db = b.status === 'completed' ? 1 : 0;
        if (da !== db) return da - db;
        const ta = timeOf(a);
        const tb = timeOf(b);
        if (ta === tb) return a.order - b.order;
        return ta.localeCompare(tb);
      })
      .slice(0, 200);
  }, [allTasks, existing, query, task.id]);

  if (!open) return null;

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="fixed inset-0 z-[78] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[560px] h-[70vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${
          darkMode ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className={`flex items-center justify-between px-4 py-2.5 border-b ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold">添加前置任务</div>
            <div className="text-[11.5px] text-[#8a8886] truncate">为「{task.title.slice(0, 28)}」选择要等待的任务</div>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`px-3 py-2 border-b ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <div className={`flex items-center gap-2 px-2 py-1.5 rounded border ${darkMode ? 'bg-[#1f1e1d] border-[#3b3a39]' : 'bg-white border-[#edebe9]'}`}>
            <Search className="w-3.5 h-3.5 text-[#8a8886]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标题或备注…"
              className="flex-1 min-w-0 bg-transparent text-[13px] outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="p-0.5 text-[#8a8886] cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5">
          {results.length === 0 ? (
            <div className="px-3 py-4 text-[12px] text-[#8a8886] text-center">没有可添加的任务</div>
          ) : (
            results.map((candidate) => {
              const active = selected.includes(candidate.id);
              const done = candidate.status === 'completed';
              return (
                <button
                  key={candidate.id}
                  type="button"
                  onClick={() => toggle(candidate.id)}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left cursor-pointer ${
                    active
                      ? darkMode
                        ? 'bg-[#264f7a]'
                        : 'bg-[#e8f2ff]'
                      : darkMode
                      ? 'hover:bg-[#3b3a39]'
                      : 'hover:bg-[#f3f2f1]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#2564cf] border-[#2564cf]' : 'border-[#a19f9d]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3 text-white" />}
                  </span>
                  <span className={`flex-1 min-w-0 text-[13px] truncate ${done ? 'line-through text-[#8a8886]' : ''}`}>
                    {candidate.title || '(无标题)'}
                  </span>
                  {done && <span className="text-[10.5px] text-[#8a8886] shrink-0">已完成</span>}
                </button>
              );
            })
          )}
        </div>

        <div className={`flex items-center justify-between gap-2 px-4 py-2.5 border-t ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <span className="text-[12px] text-[#8a8886]">已选 {selected.length} 个</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-3 py-1.5 rounded text-[13px] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
            >
              取消
            </button>
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={() => {
                for (const id of selected) onPick(id);
                setSelected([]);
                setQuery('');
                onClose();
              }}
              className="px-3 py-1.5 rounded text-[13px] text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: '#2564cf' }}
            >
              添加前置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
