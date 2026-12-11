import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Link2, Maximize2, Minus, Plus, X } from 'lucide-react';
import { TodoTask } from '../types/todo';
import { buildDependencyGraph, predecessorsOf } from '../utils/dependencies';

interface DependencyGraphModalProps {
  open: boolean;
  darkMode: boolean;
  tasks: TodoTask[];
  title?: string;
  onClose: () => void;
  onSelectTask: (taskId: string) => void;
  /** 连线模式：先点前置、再点后续，创建依赖。 */
  onCreateDependency?: (predecessorId: string, successorId: string) => void;
}

const NODE_W = 176;
const NODE_H = 48;
const GAP_X = 92;
const GAP_Y = 20;
const PAD = 28;

/** 关系图：拖动平移、滚轮缩放、点节点高亮整条链、连线模式直接建依赖。 */
export const DependencyGraphModal: React.FC<DependencyGraphModalProps> = ({
  open,
  darkMode,
  tasks,
  title,
  onClose,
  onSelectTask,
  onCreateDependency,
}) => {
  const { positions, edges, width, height, layers } = useMemo(() => {
    const graph = buildDependencyGraph(tasks);
    const pos = new Map<string, { x: number; y: number }>();
    let maxRows = 0;
    graph.layers.forEach((layer, li) => {
      maxRows = Math.max(maxRows, layer.length);
      layer.forEach((task, ri) => {
        pos.set(task.id, { x: PAD + li * (NODE_W + GAP_X), y: PAD + ri * (NODE_H + GAP_Y) });
      });
    });
    return {
      positions: pos,
      edges: graph.edges,
      layers: graph.layers.length,
      width: Math.max(420, PAD * 2 + graph.layers.length * NODE_W + Math.max(0, graph.layers.length - 1) * GAP_X),
      height: Math.max(260, PAD * 2 + Math.max(1, maxRows) * (NODE_H + GAP_Y)),
    };
  }, [tasks]);

  const [view, setView] = useState({ x: 0, y: 0, scale: 1 });
  const [focusId, setFocusId] = useState<string | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const dragRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  // Reset the viewport whenever the dialog opens.
  useEffect(() => {
    if (open) {
      setView({ x: 0, y: 0, scale: 1 });
      setFocusId(null);
      setLinkMode(false);
      setLinkFrom(null);
    }
  }, [open]);

  const byId = useMemo(() => {
    const map = new Map<string, TodoTask>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  // Whole chain around the focused node (ancestors + descendants).
  const chain = useMemo(() => {
    if (!focusId) return null;
    const up = new Set<string>();
    const down = new Set<string>();
    const walk = (id: string, dir: 'up' | 'down') => {
      const bucket = dir === 'up' ? up : down;
      const task = byId.get(id);
      if (!task) return;
      const next =
        dir === 'up'
          ? predecessorsOf(task)
          : tasks.filter((t) => predecessorsOf(t).includes(id)).map((t) => t.id);
      for (const nid of next) {
        if (bucket.has(nid)) continue;
        bucket.add(nid);
        walk(nid, dir);
      }
    };
    walk(focusId, 'up');
    walk(focusId, 'down');
    return new Set<string>([focusId, ...up, ...down]);
  }, [focusId, byId, tasks]);

  const handleNodeClick = useCallback(
    (taskId: string) => {
      if (linkMode && onCreateDependency) {
        if (!linkFrom) {
          setLinkFrom(taskId);
          return;
        }
        if (linkFrom !== taskId) onCreateDependency(linkFrom, taskId);
        setLinkFrom(null);
        return;
      }
      setFocusId((prev) => (prev === taskId ? null : taskId));
    },
    [linkMode, linkFrom, onCreateDependency]
  );

  const onBackgroundPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setView((v) => ({ ...v, x: drag.vx + (e.clientX - drag.x), y: drag.vy + (e.clientY - drag.y) }));
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
      e.preventDefault();
    }
    const direction = e.deltaY > 0 ? -1 : 1;
    zoomBy(direction > 0 ? 1.12 : 0.89, e.clientX, e.clientY);
  };

  const containerRef = useRef<HTMLDivElement | null>(null);
  const zoomBy = (factor: number, clientX?: number, clientY?: number) => {
    setView((v) => {
      const nextScale = Math.min(2.2, Math.max(0.35, v.scale * factor));
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || clientX === undefined || clientY === undefined) {
        return { ...v, scale: nextScale };
      }
      const cx = clientX - rect.left;
      const cy = clientY - rect.top;
      const k = nextScale / v.scale;
      return { x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, scale: nextScale };
    });
  };

  if (!open) return null;

  const linked = tasks.filter((t) => predecessorsOf(t).length > 0);

  const nodeOpacity = (id: string) => {
    if (linkMode && linkFrom) return id === linkFrom ? 1 : 0.85;
    if (!chain) return 1;
    return chain.has(id) ? 1 : 0.25;
  };

  return (
    <div className="fixed inset-0 z-[77] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[1040px] h-[80vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${
          darkMode ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className={`flex items-center justify-between gap-2 px-4 py-2.5 border-b ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[14px] font-semibold shrink-0">关系图</span>
            <span className="text-[11.5px] text-[#8a8886] truncate">
              {title ? `${title} · ` : ''}
              {linked.length} 个有前置 · {edges.length} 条依赖 · {layers} 层
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onCreateDependency && (
              <button
                type="button"
                onClick={() => {
                  setLinkMode((v) => !v);
                  setLinkFrom(null);
                }}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[12px] cursor-pointer ${
                  linkMode
                    ? 'bg-[#2564cf] text-white'
                    : darkMode
                    ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                    : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                }`}
                title="连线：先点前置，再点后续"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>连线</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => zoomBy(0.89)}
              className={`p-1 rounded cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
              title="缩小"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] text-[#8a8886] w-10 text-center">{Math.round(view.scale * 100)}%</span>
            <button
              type="button"
              onClick={() => zoomBy(1.12)}
              className={`p-1 rounded cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
              title="放大"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setView({ x: 0, y: 0, scale: 1 })}
              className={`p-1 rounded cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
              title="复位"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div ref={containerRef} className="flex-1 relative overflow-hidden">
          {linked.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[12.5px] text-[#8a8886] px-6 text-center">
              当前列表还没有依赖关系。在任务详情的「关联任务」里添加前置，或点右上角「连线」后依次点两个节点。
            </div>
          ) : (
            <svg
              className="w-full h-full cursor-grab active:cursor-grabbing select-none"
              onPointerDown={onBackgroundPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={onWheel}
            >
              <defs>
                <marker id="dep-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill={darkMode ? '#8a8886' : '#a19f9d'} />
                </marker>
              </defs>
              <g transform={`translate(${view.x}, ${view.y}) scale(${view.scale})`}>
                {edges.map((edge, i) => {
                  const from = positions.get(edge.from);
                  const to = positions.get(edge.to);
                  if (!from || !to) return null;
                  const highlight = chain && chain.has(edge.from) && chain.has(edge.to);
                  const x1 = from.x + NODE_W;
                  const y1 = from.y + NODE_H / 2;
                  const x2 = to.x;
                  const y2 = to.y + NODE_H / 2;
                  const midX = (x1 + x2) / 2;
                  return (
                    <path
                      key={`${edge.from}-${edge.to}-${i}`}
                      d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                      stroke={highlight ? '#2564cf' : darkMode ? '#5c5c5c' : '#c8c6c4'}
                      strokeWidth={highlight ? 2.2 : 1.4}
                      fill="none"
                      markerEnd="url(#dep-arrow)"
                      opacity={chain && !highlight ? 0.35 : 1}
                    />
                  );
                })}
                {tasks.map((task) => {
                  const pos = positions.get(task.id);
                  if (!pos) return null;
                  const done = task.status === 'completed';
                  const focused = focusId === task.id;
                  const picked = linkFrom === task.id;
                  return (
                    <g
                      key={task.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      opacity={nodeOpacity(task.id)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleNodeClick(task.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onSelectTask(task.id);
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        width={NODE_W}
                        height={NODE_H}
                        rx={8}
                        fill={
                          picked
                            ? '#2564cf'
                            : focused
                            ? darkMode
                              ? '#264f7a'
                              : '#e8f2ff'
                            : darkMode
                            ? done
                              ? '#1f3a24'
                              : '#2f2e2d'
                            : done
                            ? '#e8f5e9'
                            : '#ffffff'
                        }
                        stroke={focused || picked ? '#2564cf' : darkMode ? '#4a4a49' : '#e1dfdd'}
                        strokeWidth={focused || picked ? 2 : 1}
                      />
                      <foreignObject x={8} y={6} width={NODE_W - 26} height={NODE_H - 12}>
                        <div
                          className={`text-[11.5px] leading-[1.3] ${
                            picked
                              ? 'text-white'
                              : done
                              ? 'line-through text-[#8a8886]'
                              : darkMode
                              ? 'text-[#f3f2f1]'
                              : 'text-[#323130]'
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
                          <path d="M 4 7 L 6 9.4 L 10.4 4.6" stroke="#fff" strokeWidth={1.6} fill="none" strokeLinecap="round" />
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
        </div>

        <div className={`px-4 py-2 border-t text-[11.5px] text-[#8a8886] flex flex-wrap gap-x-4 gap-y-1 ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <span>拖动空白处平移 · 滚轮缩放</span>
          <span>点节点高亮整条链（再点一次取消）</span>
          <span>双击节点打开任务</span>
          {onCreateDependency && <span>连线：点「连线」→ 点前置 → 点后续</span>}
          {linkMode && <span className="text-[#2564cf]">{linkFrom ? '已选前置，请点后续节点' : '请点前置节点'}</span>}
        </div>
      </div>
    </div>
  );
};
