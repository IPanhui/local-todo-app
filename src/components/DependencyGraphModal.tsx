import React, { useMemo } from 'react';
import { Check, X } from 'lucide-react';
import { TodoTask } from '../types/todo';
import { buildDependencyGraph } from '../utils/dependencies';

interface DependencyGraphModalProps {
  open: boolean;
  darkMode: boolean;
  tasks: TodoTask[];
  title?: string;
  onClose: () => void;
  onSelectTask: (taskId: string) => void;
}

const NODE_W = 168;
const NODE_H = 46;
const GAP_X = 84;
const GAP_Y = 18;

/** 「关系图」：按前置层级从左到右排布，箭头表示「谁会等谁」。 */
export const DependencyGraphModal: React.FC<DependencyGraphModalProps> = ({
  open,
  darkMode,
  tasks,
  title,
  onClose,
  onSelectTask,
}) => {
  const { layers, edges, positions, width, height } = useMemo(() => {
    const graph = buildDependencyGraph(tasks);
    const pos = new Map<string, { x: number; y: number }>();
    let maxRows = 0;
    graph.layers.forEach((layer, li) => {
      maxRows = Math.max(maxRows, layer.length);
      layer.forEach((task, ri) => {
        pos.set(task.id, {
          x: 24 + li * (NODE_W + GAP_X),
          y: 24 + ri * (NODE_H + GAP_Y),
        });
      });
    });
    return {
      layers: graph.layers,
      edges: graph.edges,
      positions: pos,
      width: Math.max(360, 24 * 2 + graph.layers.length * NODE_W + Math.max(0, graph.layers.length - 1) * GAP_X),
      height: Math.max(240, 24 * 2 + Math.max(1, maxRows) * (NODE_H + GAP_Y)),
    };
  }, [tasks]);

  if (!open) return null;

  const linked = tasks.filter((t) => (t.dependsOn || []).length > 0);

  return (
    <div className="fixed inset-0 z-[77] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[980px] h-[76vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${
          darkMode ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className={`flex items-center justify-between px-4 py-2.5 border-b ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[14px] font-semibold shrink-0">关系图</span>
            <span className="text-[11.5px] text-[#8a8886] truncate">
              {title ? `${title} · ` : ''}
              {linked.length} 个任务有前置 · 共 {edges.length} 条依赖
            </span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-2">
          {linked.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[12.5px] text-[#8a8886]">
              当前列表还没有依赖关系。在任务详情的「关联任务」里添加前置即可。
            </div>
          ) : (
            <svg width={width} height={height} className="min-w-full">
              <defs>
                <marker id="dep-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill={darkMode ? '#8a8886' : '#a19f9d'} />
                </marker>
              </defs>
              {edges.map((edge, i) => {
                const from = positions.get(edge.from);
                const to = positions.get(edge.to);
                if (!from || !to) return null;
                const x1 = from.x + NODE_W;
                const y1 = from.y + NODE_H / 2;
                const x2 = to.x;
                const y2 = to.y + NODE_H / 2;
                const midX = (x1 + x2) / 2;
                return (
                  <path
                    key={`${edge.from}-${edge.to}-${i}`}
                    d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                    stroke={darkMode ? '#5c5c5c' : '#c8c6c4'}
                    strokeWidth={1.4}
                    fill="none"
                    markerEnd="url(#dep-arrow)"
                  />
                );
              })}
              {tasks.map((task) => {
                const pos = positions.get(task.id);
                if (!pos) return null;
                const done = task.status === 'completed';
                return (
                  <g
                    key={task.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => onSelectTask(task.id)}
                    className="cursor-pointer"
                  >
                    <rect
                      width={NODE_W}
                      height={NODE_H}
                      rx={8}
                      fill={darkMode ? (done ? '#1f3a24' : '#2f2e2d') : done ? '#e8f5e9' : '#ffffff'}
                      stroke={darkMode ? '#4a4a49' : '#e1dfdd'}
                    />
                    <foreignObject x={8} y={6} width={NODE_W - 26} height={NODE_H - 12}>
                      <div
                        className={`text-[11.5px] leading-[1.3] ${
                          done ? 'line-through text-[#8a8886]' : darkMode ? 'text-[#f3f2f1]' : 'text-[#323130]'
                        }`}
                        style={{
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {task.title || '(无标题)'}
                      </div>
                    </foreignObject>
                    {done && (
                      <g transform={`translate(${NODE_W - 20}, 8)`}>
                        <circle r={7} cx={7} cy={7} fill="#107c10" />
                        <path
                          d="M 4 7 L 6 9.4 L 10.4 4.6"
                          stroke="#fff"
                          strokeWidth={1.6}
                          fill="none"
                          strokeLinecap="round"
                        />
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <div className={`px-4 py-2 border-t text-[11.5px] text-[#8a8886] ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          左 → 右表示先后：右边的事项要等左边的事项完成。点击节点可打开该任务。
        </div>
      </div>
    </div>
  );
};
