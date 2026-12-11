import React, { useMemo, useState } from 'react';
import { DependencyPickerModal } from './DependencyPickerModal';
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
  const [dropActive, setDropActive] = useState(false);

  const predecessors = predecessorsOf(task)
    .map((id) => byId.get(id))
    .filter((t): t is TodoTask => Boolean(t));
  const successors = successorsOf(task.id, allTasks);
  const blocked = blockReason(task, byId);


  return (
    <div
      className={`mt-3 rounded-lg border px-3 py-2.5 transition-colors min-h-[44px] ${
        darkMode ? 'border-[#3b3a39] bg-[#252423]' : 'border-[#edebe9] bg-white'
      } ${dropActive ? 'ring-1 ring-[#2564cf]/50 bg-[#2564cf]/8' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDropActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDropActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDropActive(false);
        const draggedId =
          e.dataTransfer.getData('text/task-id') || e.dataTransfer.getData('text/plain');
        if (!draggedId || draggedId === task.id) return;
        onAddDependency(draggedId, task.id);
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8a8886]">
          <Link2 className="w-3.5 h-3.5" />
          <span>子任务</span>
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
            onClick={() => setPicking(true)}
            className="flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded text-[#2564cf] hover:bg-[#2564cf]/10 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            前置
          </button>
        </div>
      </div>

      {predecessors.length === 0 && successors.length === 0 ? (
        <div className="text-[11.5px] text-[#8a8886]">
          还没有子任务。点「+ 前置」添加，或把其它任务拖到这里加为后续。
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
      <DependencyPickerModal
        open={picking}
        darkMode={darkMode}
        task={task}
        allTasks={allTasks}
        onClose={() => setPicking(false)}
        onPick={(id) => onAddDependency(task.id, id)}
      />
    </div>
  );
};
