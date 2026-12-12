import React, { useMemo, useState } from 'react';
import { Check, Link2, Plus, X } from 'lucide-react';
import { TodoTask } from '../types/todo';
import { blockReason, indexTasks, predecessorsOf, successorsOf } from '../utils/dependencies';
import { DependencyPickerModal } from './DependencyPickerModal';

interface TaskDependenciesProps {
  task: TodoTask;
  allTasks: TodoTask[];
  darkMode: boolean;
  onAddDependency: (taskId: string, predecessorId: string) => void;
  onRemoveDependency: (taskId: string, predecessorId: string) => void;
  onSelectTask: (taskId: string) => void;
  onToggleComplete?: (taskId: string) => void;
  onOpenGraph: () => void;
}

/**
 * 子任务（= 关联任务）：显示前置/后续，可切换标签、删除、添加，也支持把任务拖进来加为后续。
 */
export const TaskDependencies: React.FC<TaskDependenciesProps> = ({
  task,
  allTasks,
  darkMode,
  onAddDependency,
  onRemoveDependency,
  onSelectTask,
  onOpenGraph,
  onToggleComplete,
}) => {
  const byId = useMemo(() => indexTasks(allTasks), [allTasks]);
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(true);
  const [dropActive, setDropActive] = useState(false);

  const predecessors = predecessorsOf(task)
    .map((id) => byId.get(id))
    .filter((t): t is TodoTask => Boolean(t));
  const successors = successorsOf(task.id, allTasks);
  const blocked = blockReason(task, byId);
  const total = predecessors.length + successors.length;

  const rowCls = darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]';

  return (
    <div
      className={`mt-1 rounded-md transition-colors ${dropActive ? 'ring-1 ring-[#2564cf]/50 bg-[#2564cf]/8' : ''}`}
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
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11.5px] text-[#8a8886] min-w-0">
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span className="shrink-0">关联任务（{total}）</span>
          {blocked && (
            <span
              className={`truncate px-1.5 py-0.5 rounded text-[10.5px] ${
                predecessors.some((p) => p.status !== 'completed')
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {blocked}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenGraph}
            className="text-[11px] px-1 py-0.5 rounded text-[#8a8886] hover:text-[#2564cf] cursor-pointer"
          >
            关系图
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="text-[11px] px-1 py-0.5 rounded text-[#8a8886] hover:text-[#2564cf] cursor-pointer"
          >
            {open ? '收起' : '展开'}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-1 space-y-0.5">
          {total === 0 && (
            <div className="px-1 py-1 text-[11.5px] text-[#8a8886]">
              还没有关联任务。点「+ 添加」选择，或把其它任务拖到这里加为后续。
            </div>
          )}
          {predecessors.map((pred) => (
            <div key={pred.id} className={`flex items-center gap-2 px-1 py-1 rounded ${rowCls}`}>
              <button
                type="button"
                title={pred.status === 'completed' ? '标记为未完成' : '标记为已完成'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleComplete?.(pred.id);
                }}
                className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  pred.status === 'completed' ? 'bg-[#107c10] border-[#107c10]' : 'border-[#a19f9d] hover:border-[#2564cf]'
                }`}
              >
                {pred.status === 'completed' && <Check className="w-2.5 h-2.5 text-white" />}
              </button>
              <button
                type="button"
                onClick={() => onSelectTask(pred.id)}
                className={`flex-1 min-w-0 text-left text-[12.5px] truncate cursor-pointer ${
                  pred.status === 'completed' ? 'line-through text-[#8a8886]' : ''
                }`}
                title="前置任务（点击跳转）"
              >
                {pred.title || '(无标题)'}
              </button>
              <button
                type="button"
                title="点击改为后续"
                onClick={() => {
                  onRemoveDependency(task.id, pred.id);
                  onAddDependency(pred.id, task.id);
                }}
                className="shrink-0 px-1.5 py-0.5 rounded text-[10.5px] cursor-pointer bg-amber-500/15 text-amber-600 dark:text-amber-400"
              >
                前置
              </button>
              <button
                type="button"
                title="清除这条关联"
                onClick={() => onRemoveDependency(task.id, pred.id)}
                className="shrink-0 p-0.5 rounded text-[#8a8886] hover:text-[#d13438] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          {successors.map((succ) => (
            <div key={succ.id} className={`flex items-center gap-2 px-1 py-1 rounded ${rowCls}`}>
              <button
                type="button"
                title={succ.status === 'completed' ? '标记为未完成' : '标记为已完成'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleComplete?.(succ.id);
                }}
                className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  succ.status === 'completed' ? 'bg-[#107c10] border-[#107c10]' : 'border-[#a19f9d] hover:border-[#2564cf]'
                }`}
              >
                {succ.status === 'completed' && <Check className="w-2.5 h-2.5 text-white" />}
              </button>
              <button
                type="button"
                onClick={() => onSelectTask(succ.id)}
                className={`flex-1 min-w-0 text-left text-[12.5px] truncate cursor-pointer ${
                  succ.status === 'completed' ? 'line-through text-[#8a8886]' : ''
                }`}
                title="后续任务（点击跳转）"
              >
                {succ.title || '(无标题)'}
              </button>
              <button
                type="button"
                title="点击改为前置"
                onClick={() => {
                  onRemoveDependency(succ.id, task.id);
                  onAddDependency(task.id, succ.id);
                }}
                className="shrink-0 px-1.5 py-0.5 rounded text-[10.5px] cursor-pointer bg-[#2564cf]/12 text-[#2564cf] dark:text-[#78a5f2]"
              >
                后续
              </button>
              <button
                type="button"
                title="清除这条关联"
                onClick={() => onRemoveDependency(succ.id, task.id)}
                className="shrink-0 p-0.5 rounded text-[#8a8886] hover:text-[#d13438] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex items-center gap-1.5 px-1 py-1 text-[12px] text-[#2564cf] dark:text-[#78a5f2] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            添加
          </button>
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
