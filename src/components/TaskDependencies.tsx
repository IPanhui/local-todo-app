import React, { useMemo, useState } from 'react';
import { Check, Link2, Plus, Search, X } from 'lucide-react';
import { TodoTask } from '../types/todo';
import { blockReason, indexTasks, predecessorsOf, successorsOf } from '../utils/dependencies';

interface TaskDependenciesProps {
  task: TodoTask;
  allTasks: TodoTask[];
  darkMode: boolean;
  onAddDependency: (taskId: string, predecessorId: string) => void;
  onRemoveDependency: (taskId: string, predecessorId: string) => void;
  onSelectTask: (taskId: string) => void;
  onOpenGraph: () => void;
}

/** 「关联任务」：前置 / 后续依赖，前置未完成时提示等待中。 */
export const TaskDependencies: React.FC<TaskDependenciesProps> = ({
  task,
  allTasks,
  darkMode,
  onAddDependency,
  onRemoveDependency,
  onSelectTask,
  onOpenGraph,
}) => {
  const byId = useMemo(() => indexTasks(allTasks), [allTasks]);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');

  const predecessors = predecessorsOf(task)
    .map((id) => byId.get(id))
    .filter((t): t is TodoTask => Boolean(t));
  const successors = successorsOf(task.id, allTasks);
  const blocked = blockReason(task, byId);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTasks
      .filter((t) => t.id !== task.id && !predecessorsOf(task).includes(t.id))
      .filter((t) => (q ? t.title.toLowerCase().includes(q) : true))
      .slice(0, 8);
  }, [allTasks, query, task]);

  return (
    <div
      className={`mt-3 rounded-lg border px-3 py-2.5 ${
        darkMode ? 'border-[#3b3a39] bg-[#252423]' : 'border-[#edebe9] bg-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8a8886]">
          <Link2 className="w-3.5 h-3.5" />
          <span>关联任务</span>
          {blocked && (
            <span
              className={`ml-1 px-1.5 py-0.5 rounded text-[10.5px] ${
                predecessors.some((p) => p.status !== 'completed')
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {blocked}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenGraph}
            className="text-[11px] px-1.5 py-0.5 rounded text-[#8a8886] hover:text-[#2564cf] cursor-pointer"
            title="关系图"
          >
            关系图
          </button>
          <button
            type="button"
            onClick={() => setPicking((v) => !v)}
            className="flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded text-[#2564cf] hover:bg-[#2564cf]/10 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            前置
          </button>
        </div>
      </div>

      {picking && (
        <div className="mb-2">
          <div
            className={`flex items-center gap-1.5 px-2 py-1 rounded border ${
              darkMode ? 'bg-[#1f1e1d] border-[#3b3a39]' : 'bg-white border-[#edebe9]'
            }`}
          >
            <Search className="w-3.5 h-3.5 text-[#8a8886]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索任务，添加为前置…"
              className="flex-1 min-w-0 bg-transparent text-[12px] outline-none"
            />
          </div>
          <div className="mt-1 max-h-40 overflow-y-auto">
            {candidates.length === 0 && (
              <div className="px-2 py-1.5 text-[11.5px] text-[#8a8886]">没有可选任务</div>
            )}
            {candidates.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => {
                  onAddDependency(task.id, candidate.id);
                  setPicking(false);
                  setQuery('');
                }}
                className={`w-full text-left px-2 py-1 rounded text-[12px] cursor-pointer truncate ${
                  darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                }`}
              >
                {candidate.title || '(无标题)'}
              </button>
            ))}
          </div>
        </div>
      )}

      {predecessors.length === 0 && successors.length === 0 ? (
        <div className="text-[11.5px] text-[#8a8886]">
          还没有关联。加一个「前置」，它没完成时本任务会显示等待中。
        </div>
      ) : (
        <div className="space-y-1">
          {predecessors.map((pred) => (
            <div key={pred.id} className="flex items-center gap-1.5">
              <span
                className={`w-3 h-3 rounded-sm border flex items-center justify-center shrink-0 ${
                  pred.status === 'completed'
                    ? 'bg-[#107c10] border-[#107c10]'
                    : 'border-[#a19f9d]'
                }`}
              >
                {pred.status === 'completed' && <Check className="w-2 h-2 text-white" />}
              </span>
              <button
                type="button"
                onClick={() => onSelectTask(pred.id)}
                className={`flex-1 text-left text-[12px] truncate cursor-pointer ${
                  pred.status === 'completed' ? 'line-through text-[#8a8886]' : ''
                }`}
                title="前置任务"
              >
                {pred.title || '(无标题)'}
              </button>
              <button
                type="button"
                onClick={() => onRemoveDependency(task.id, pred.id)}
                title="移除前置"
                className="p-0.5 rounded text-[#8a8886] hover:text-[#d13438] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          {successors.map((succ) => (
            <div key={succ.id} className="flex items-center gap-1.5 opacity-70">
              <span className="w-3 h-3 shrink-0 text-[9px] text-[#8a8886] text-center">↳</span>
              <button
                type="button"
                onClick={() => onSelectTask(succ.id)}
                className="flex-1 text-left text-[12px] truncate cursor-pointer"
                title="后续任务（等待本任务完成）"
              >
                {succ.title || '(无标题)'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
