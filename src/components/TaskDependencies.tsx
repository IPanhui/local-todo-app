import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, MoreVertical, Plus } from 'lucide-react';
import { TodoTask } from '../types/todo';
import { indexTasks, predecessorsOf } from '../utils/dependencies';
import { DependencyPickerModal } from './DependencyPickerModal';

interface TaskDependenciesProps {
  task: TodoTask;
  allTasks: TodoTask[];
  darkMode: boolean;
  onAddDependency: (taskId: string, predecessorId: string) => void;
  onRemoveDependency: (taskId: string, predecessorId: string) => void;
  onSelectTask: (taskId: string) => void;
  onOpenGraph?: () => void;
  onToggleComplete?: (taskId: string) => void;
  onAddNewSubtask?: (title: string) => void;
  onDissolveRelations?: () => void;
  onDeleteTask?: (taskId: string) => void;
  /** 子任务之间拖拽排序。 */
  onReorderSubtask?: (draggedId: string, targetId: string) => void;
}

/**
 * 子任务（没有前置/后续方向）：
 * 只显示「哪些任务以本任务为父」，按截止/提醒时间排序（手动拖拽过的按 order）。
 */
export const TaskDependencies: React.FC<TaskDependenciesProps> = ({
  task,
  allTasks,
  darkMode,
  onAddDependency,
  onRemoveDependency,
  onSelectTask,
  onToggleComplete,
  onAddNewSubtask,
  onDissolveRelations,
  onDeleteTask,
  onReorderSubtask,
}) => {
  const byId = useMemo(() => indexTasks(allTasks), [allTasks]);
  const [picking, setPicking] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  /** 指针拖拽子任务排序（比原生 HTML5 拖拽稳）。 */
  const startRowDrag = (e: React.PointerEvent, id: string) => {
    if (!onReorderSubtask) return;
    const target = e.target as HTMLElement;
    // 点按钮（勾选、菜单）不触发拖拽
    if (target.closest('button')) return;
    const startY = e.clientY;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientY - startY) < 6) return;
      moved = true;
      setDraggingId(id);
      const under = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest('[data-subtask-row]') as HTMLElement | null;
      setDragOverId(under ? under.getAttribute('data-subtask-row') : null);
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDraggingId(null);
      setDragOverId(null);
      if (!moved) return;
      const under = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest('[data-subtask-row]') as HTMLElement | null;
      const targetId = under ? under.getAttribute('data-subtask-row') : null;
      if (targetId && targetId !== id) onReorderSubtask(id, targetId);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
  const [moreOpen, setMoreOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // 点菜单外任意位置 / 按 Esc 关闭菜单
  useEffect(() => {
    if (!menuId && !moreOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-subtask-menu]')) return;
      setMenuId(null);
      setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuId(null);
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [menuId, moreOpen]);
  const [newTitle, setNewTitle] = useState('');

  const timeOf = (t: TodoTask) => t.reminderDateTime || t.dueDate || t.createdDateTime || '';
  const children = useMemo(() => {
    const list = allTasks.filter((t) => predecessorsOf(t).includes(task.id));
    return list.sort((a, b) => {
      // 未完成优先，已完成的排到最后
      const da = a.status === 'completed' ? 1 : 0;
      const db = b.status === 'completed' ? 1 : 0;
      if (da !== db) return da - db;
      if (task.subtaskManualOrder) return a.order - b.order;
      const ta = timeOf(a);
      const tb = timeOf(b);
      if (ta === tb) return a.order - b.order;
      return ta.localeCompare(tb);
    });
  }, [allTasks, task.id, task.subtaskManualOrder]);

  const rowCls = darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]';
  const menuCls = darkMode
    ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
    : 'bg-white border-[#edebe9] text-[#323130]';

  return (
    <div
      ref={rootRef}
      className={`relative mt-1 rounded-md transition-colors ${dropActive ? 'ring-1 ring-[#2564cf]/50 bg-[#2564cf]/8' : ''}`}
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
        {[...children.filter((c) => c.status === 'completed'), ...children.filter((c) => c.status !== 'completed')].map((rel) => (
          <div
            key={rel.id}
            data-subtask-row={rel.id}
            onPointerDown={(e) => startRowDrag(e, rel.id)}
            className={`flex items-center gap-2 px-1 py-1.5 rounded ${rowCls} ${
              dragOverId === rel.id ? 'ring-1 ring-[#2564cf]/50 bg-[#2564cf]/10' : ''
            } ${draggingId === rel.id ? 'opacity-50' : ''}`}
          >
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
            <div
              onClick={() => onSelectTask(rel.id)}
              className={`flex-1 min-w-0 text-left text-[13px] truncate cursor-pointer ${
                rel.status === 'completed'
                  ? 'line-through text-[#8a8886]'
                  : darkMode
                  ? 'text-[#f3f2f1]'
                  : 'text-[#323130]'
              }`}
              title="点击打开该任务"
            >
              {rel.title || '(无标题)'}
            </div>
            <div className="relative shrink-0">
              <button
                type="button"
                title="更多"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuId((prev) => (prev === rel.id ? null : rel.id));
                }}
                className={`p-1 rounded cursor-pointer ${
                  darkMode ? 'text-[#a19f9d] hover:bg-[#3b3a39]' : 'text-[#8a8886] hover:bg-[#edebe9]'
                }`}
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
              {menuId === rel.id && (
                <div data-subtask-menu className={`absolute right-0 top-full mt-1 w-32 rounded-md border shadow-xl py-1 z-30 ${menuCls}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuId(null);
                      onRemoveDependency(rel.id, task.id);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-[12px] text-[#d13438] cursor-pointer ${
                      darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                    }`}
                  >
                    移出子任务
                  </button>
                  {onDeleteTask && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuId(null);
                        onDeleteTask(rel.id);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-[12px] text-[#d13438] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
                    >
                      删除子任务
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between pl-1 pr-1 pt-1">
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
        <div className="relative shrink-0">
          <button
            type="button"
            title="更多"
            onClick={() => setMoreOpen((v) => !v)}
            className={`p-1 rounded cursor-pointer ${
              darkMode ? 'text-[#a19f9d] hover:bg-[#3b3a39]' : 'text-[#8a8886] hover:bg-[#edebe9]'
            }`}
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {moreOpen && (
        <div data-subtask-menu className={`absolute w-36 rounded-md border shadow-xl py-1 z-40 ${menuCls}`} style={{ right: 12, bottom: 44 }}>
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              setPicking(true);
            }}
            className={`w-full text-left px-3 py-1.5 text-[12px] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
          >
            添加已有任务
          </button>
          {onDissolveRelations && (
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onDissolveRelations();
              }}
              className={`w-full text-left px-3 py-1.5 text-[12px] text-[#d13438] cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
            >
              解散关联
            </button>
          )}
        </div>
      )}

      <DependencyPickerModal
        open={picking}
        darkMode={darkMode}
        task={task}
        allTasks={allTasks}
        onClose={() => setPicking(false)}
        onPick={(id) => onAddDependency(id, task.id)}
      />
    </div>
  );
};
