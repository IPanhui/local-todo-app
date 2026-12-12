import React, { useMemo, useRef, useState } from 'react';
import { Check, Link2, MoreVertical, Plus, X } from 'lucide-react';
import { TodoTask } from '../types/todo';
import { indexTasks, predecessorsOf, successorsOf } from '../utils/dependencies';
import { DependencyPickerModal } from './DependencyPickerModal';

interface TaskDependenciesProps {
  task: TodoTask;
  allTasks: TodoTask[];
  darkMode: boolean;
  onAddDependency: (taskId: string, predecessorId: string) => void;
  onRemoveDependency: (taskId: string, predecessorId: string) => void;
  onSelectTask: (taskId: string) => void;
  onOpenGraph: () => void;
  onToggleComplete?: (taskId: string) => void;
  /** 直接输入标题新建子任务。 */
  onAddNewSubtask?: (title: string) => void;
}

/**
 * 子任务（= 关联任务）：与截图一致的紧凑列表——
 * 圆圈勾选 + 标题 + 行尾「⋮」菜单（切换前置/后续、清除关联、打开任务）。
 * 顶部不再显示「关联任务（N）关系图 收起」那一行。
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
  onAddNewSubtask,
}) => {
  const byId = useMemo(() => indexTasks(allTasks), [allTasks]);
  const [picking, setPicking] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  const predecessors = predecessorsOf(task)
    .map((id) => byId.get(id))
    .filter((t): t is TodoTask => Boolean(t));
  const successors = successorsOf(task.id, allTasks);
  const rows = [
    ...predecessors.map((t) => ({ task: t, isSuccessor: false })),
    ...successors.map((t) => ({ task: t, isSuccessor: true })),
  ];

  const rowCls = darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]';
  const menuCls = darkMode
    ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
    : 'bg-white border-[#edebe9] text-[#323130]';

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
      <div className="space-y-0.5">
        {rows.map(({ task: rel, isSuccessor }) => (
          <div key={rel.id} className={`flex items-center gap-2 px-1 py-1.5 rounded ${rowCls}`}>
            <button
              type="button"
              title={rel.status === 'completed' ? '标记为未完成' : '标记为已完成'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleComplete?.(rel.id);
              }}
              className={`w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                rel.status === 'completed'
                  ? 'bg-[#2564cf] border-[#2564cf] text-white'
                  : darkMode
                  ? 'border-[#8a8886] hover:border-white'
                  : 'border-[#605e5c] hover:border-[#2564cf]'
              }`}
            >
              {rel.status === 'completed' && <Check className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => onSelectTask(rel.id)}
              className={`flex-1 min-w-0 text-left text-[13px] truncate cursor-pointer ${
                rel.status === 'completed' ? 'line-through text-[#8a8886]' : darkMode ? 'text-[#f3f2f1]' : 'text-[#323130]'
              }`}
              title="点击打开该任务"
            >
              {rel.title || '(无标题)'}
            </button>
            <div className="relative shrink-0">
              <button
                type="button"
                title="更多"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuId((prev) => (prev === rel.id ? null : rel.id));
                }}
                className={`p-1 rounded cursor-pointer ${darkMode ? 'text-[#a19f9d] hover:bg-[#3b3a39]' : 'text-[#8a8886] hover:bg-[#edebe9]'}`}
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
              {menuId === rel.id && (
                <div className={`absolute right-0 top-full mt-1 w-36 rounded-md border shadow-xl py-1 z-30 ${menuCls}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuId(null);
                      if (isSuccessor) {
                        onRemoveDependency(rel.id, task.id);
                        onAddDependency(task.id, rel.id);
                      } else {
                        onRemoveDependency(task.id, rel.id);
                        onAddDependency(rel.id, task.id);
                      }
                    }}
                    className={`w-full text-left px-3 py-1.5 text-[12px] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
                  >
                    改为{isSuccessor ? '前置' : '后续'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuId(null);
                      if (isSuccessor) onRemoveDependency(rel.id, task.id);
                      else onRemoveDependency(task.id, rel.id);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-[12px] text-[#d13438] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
                  >
                    清除关联
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* 添加 + 更多（关系图 / 收起） */}
      <div className="flex items-center justify-between pl-1 pt-1">
        <form
          className="flex items-center gap-1.5 flex-1 min-w-0"
          onSubmit={(e) => {
            e.preventDefault();
            const title = newTitle.trim();
            if (!title) {
              setPicking(true);
              return;
            }
            if (onAddNewSubtask) onAddNewSubtask(title);
            else onAddDependency(task.id, title);
            setNewTitle('');
          }}
        >
          <Plus className="w-4 h-4 shrink-0 text-[#2564cf] dark:text-[#78a5f2]" />
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="下一步"
            className="flex-1 min-w-0 bg-transparent text-[13px] outline-none placeholder:text-[#2564cf] dark:placeholder:text-[#78a5f2] placeholder:font-medium"
          />
        </form>
        <div className="relative" ref={moreRef}>
          <button
            type="button"
            title="更多"
            onClick={() => setMoreOpen((v) => !v)}
            className={`p-1 rounded cursor-pointer ${darkMode ? 'text-[#a19f9d] hover:bg-[#3b3a39]' : 'text-[#8a8886] hover:bg-[#edebe9]'}`}
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
          {moreOpen && (
            <div className={`absolute right-0 bottom-full mb-1 w-32 rounded-md border shadow-xl py-1 z-30 ${menuCls}`}>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenGraph();
                }}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-[12px] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
              >
                <Link2 className="w-3.5 h-3.5" />
                关系图
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setPicking(true);
                }}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-[12px] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
              >
                <Plus className="w-3.5 h-3.5" />
                添加关联
              </button>
            </div>
          )}
        </div>
      </div>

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
