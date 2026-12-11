import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Link2, Maximize2, Minus, Plus, Search, X } from 'lucide-react';
import { TodoTask } from '../types/todo';
import { buildDependencyGraph, indexTasks, predecessorsOf, successorsOf } from '../utils/dependencies';

interface DependencyGraphModalProps {
  open: boolean;
  darkMode: boolean;
  /** All tasks available in the current page (used for layout + the drag list). */
  tasks: TodoTask[];
  /** Task to centre on when opened from a task detail panel. */
  focusTaskId?: string | null;
  title?: string;
  onClose: () => void;
  onSelectTask: (taskId: string) => void;
  /** 连线：先点前置、再点后续（从左侧拖拽时也会走这个回调）。 */
  onCreateDependency?: (predecessorId: string, successorId: string) => void;
  onRemoveDependency?: (successorId: string, predecessorId: string) => void;
}

const NODE_W = 176;
const NODE_H = 48;
const GAP_X = 92;
const GAP_Y = 20;
const PAD = 28;
const DRAG_MIME = 'application/x-todo-graph-task';

/** 关系图：左侧可拖拽未完成任务，拖到画布左侧=前置、右侧=后续。 */
export const DependencyGraphModal: React.FC<DependencyGraphModalProps> = ({
  open,
  darkMode,
  tasks,
  focusTaskId,
  title,
  onClose,
  onSelectTask,
  onCreateDependency,
  onRemoveDependency,
}) => {
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 });
  const [focusId, setFocusId] = useState<string | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [dropHint, setDropHint] = useState<string | null>(null);
  // 拖动节点后的位置偏移（相对于自动分层布局）
  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const offsetsRef = useRef<Record<string, { x: number; y: number }>>({});
  // 拖动节点时悬停在哪个节点上、以及会连成什么方向
  const [dragOver, setDragOver] = useState<{ id: string; side: 'left' | 'right' } | null>(null);
  const nodeDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
    moved: boolean;
  } | null>(null);
  const dragRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const byId = useMemo(() => {
    const map = new Map<string, TodoTask>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  /** Nodes shown on the canvas: tasks that take part in a dependency + the focused one. */
  const graphTasks = useMemo(() => {
    const involved = new Set<string>();
    for (const t of tasks) {
      if (predecessorsOf(t).length > 0) {
        involved.add(t.id);
        for (const p of predecessorsOf(t)) involved.add(p);
      }
    }
    if (focusTaskId) {
      // 从详情打开时：只画当前任务所在的那条链（所有前置 + 所有后续）
      const byId = indexTasks(tasks);
      const seen = new Set<string>([focusTaskId]);
      const walk = (id: string, dir: 'up' | 'down') => {
        const task = byId.get(id);
        if (!task) return;
        const next =
          dir === 'up'
            ? predecessorsOf(task)
            : tasks.filter((t) => predecessorsOf(t).includes(id)).map((t) => t.id);
        for (const nid of next) {
          if (seen.has(nid)) continue;
          seen.add(nid);
          walk(nid, dir);
        }
      };
      walk(focusTaskId, 'up');
      walk(focusTaskId, 'down');
      for (const id of seen) involved.add(id);
    } else {
      for (const t of tasks) {
        if (predecessorsOf(t).length > 0) {
          involved.add(t.id);
          for (const p of predecessorsOf(t)) involved.add(p);
        }
      }
    }
    return tasks.filter((t) => involved.has(t.id));
  }, [tasks, focusTaskId]);

  const { positions, edges, width, height } = useMemo(() => {
    const graph = buildDependencyGraph(graphTasks);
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
      width: Math.max(420, PAD * 2 + graph.layers.length * NODE_W + Math.max(0, graph.layers.length - 1) * GAP_X),
      height: Math.max(280, PAD * 2 + Math.max(1, maxRows) * (NODE_H + GAP_Y)),
    };
  }, [graphTasks]);

  // Centre on the task we came from, and highlight it.
  useEffect(() => {
    if (!open) return;
    setLinkMode(false);
    setLinkFrom(null);
    setQuery('');
    setOffsets({});
    setFocusId(focusTaskId ?? null);
    const target = focusTaskId ? positions.get(focusTaskId) : undefined;
    const rect = containerRef.current?.getBoundingClientRect();
    if (target && rect) {
      setView({
        x: rect.width / 2 - (target.x + NODE_W / 2),
        y: rect.height / 2 - (target.y + NODE_H / 2),
        scale: 1,
      });
    } else {
      setView({ x: 0, y: 0, scale: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, focusTaskId]);

  const chain = useMemo(() => {
    if (!focusId) return null;
    const all = new Set<string>([focusId]);
    const up = new Set<string>();
    const down = new Set<string>();
    const walkUp = (id: string) => {
      const task = byId.get(id);
      if (!task) return;
      for (const p of predecessorsOf(task)) {
        if (!up.has(p)) {
          up.add(p);
          walkUp(p);
        }
      }
    };
    const walkDown = (id: string) => {
      for (const succ of successorsOf(id, tasks)) {
        if (!down.has(succ.id)) {
          down.add(succ.id);
          walkDown(succ.id);
        }
      }
    };
    walkUp(focusId);
    walkDown(focusId);
    for (const id of [...up, ...down]) all.add(id);
    return all;
  }, [focusId, byId, tasks]);

  const zoomBy = (factor: number, clientX?: number, clientY?: number) => {
    setView((v) => {
      const nextScale = Math.min(2.2, Math.max(0.35, v.scale * factor));
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || clientX === undefined || clientY === undefined) return { ...v, scale: nextScale };
      const cx = clientX - rect.left;
      const cy = clientY - rect.top;
      const k = nextScale / v.scale;
      return { x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, scale: nextScale };
    });
  };

  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    zoomBy(e.deltaY > 0 ? 0.89 : 1.12, e.clientX, e.clientY);
  };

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

  const nodePos = (id: string) => {
    const base = positions.get(id);
    if (!base) return null;
    const off = offsetsRef.current[id] || offsets[id];
    return off ? { x: base.x + off.x, y: base.y + off.y } : base;
  };

  /** 把屏幕坐标换算成画布坐标（要考虑当前缩放与平移）。 */
  const toGraphPoint = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      gx: (clientX - rect.left - view.x) / view.scale,
      gy: (clientY - rect.top - view.y) / view.scale,
    };
  };

  /** 找到画布坐标下命中的节点。 */
  const hitTestNode = (gx: number, gy: number, excludeId?: string) => {
    for (const id of positions.keys()) {
      if (id === excludeId) continue;
      const pos = nodePos(id);
      if (!pos) continue;
      if (gx >= pos.x && gx <= pos.x + NODE_W && gy >= pos.y && gy <= pos.y + NODE_H) return id;
    }
    return null;
  };

  /**
   * 拖动节点（参照 React Flow 的做法：拖拽增量除以缩放、3px 阈值区分点击、拖动时锁住选中）。
   * 松手时若落在别的节点上：左半边=设为前置，右半边=设为后续。
   */
  const onNodePointerDown = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    e.preventDefault();
    const base = offsets[id] || { x: 0, y: 0 };
    nodeDragRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      baseX: base.x,
      baseY: base.y,
      moved: false,
    };
    const previousSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      const drag = nodeDragRef.current;
      if (!drag) return;
      const dx = (ev.clientX - drag.startX) / view.scale;
      const dy = (ev.clientY - drag.startY) / view.scale;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      const nextOffset = { x: drag.baseX + dx, y: drag.baseY + dy };
      offsetsRef.current = { ...offsetsRef.current, [drag.id]: nextOffset };
      setOffsets((prev) => ({ ...prev, [drag.id]: nextOffset }));

      // 悬停高亮：拖动时实时提示会连成前置还是后续
      const point = toGraphPoint(ev.clientX, ev.clientY);
      if (!point) return;
      const hit = hitTestNode(point.gx, point.gy, drag.id);
      if (!hit) {
        setDragOver(null);
        return;
      }
      const pos = nodePos(hit);
      if (!pos) {
        setDragOver(null);
        return;
      }
      setDragOver({ id: hit, side: point.gx < pos.x + NODE_W / 2 ? 'left' : 'right' });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = previousSelect;
      const drag = nodeDragRef.current;
      nodeDragRef.current = null;
      setDragOver(null);
      if (!drag) return;
      if (!drag.moved) {
        handleNodeClick(drag.id);
        return;
      }
      // 方向完全由「连线」时的点击顺序决定，这里不再按位置自动反转。
      if (!onCreateDependency) return;
      const point = toGraphPoint(ev.clientX, ev.clientY);
      if (!point) return;
      const targetId = hitTestNode(point.gx, point.gy, drag.id);
      if (!targetId) return;
      const tp = nodePos(targetId);
      if (!tp) return;
      if (point.gx < tp.x + NODE_W / 2) onCreateDependency(drag.id, targetId);
      else onCreateDependency(targetId, drag.id);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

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

  /** Drop a task dragged from the left list: left half = predecessor, right half = successor. */
  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDropHint(null);
    const draggedId = e.dataTransfer.getData(DRAG_MIME);
    if (!draggedId || !onCreateDependency) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const gx = (e.clientX - rect.left - view.x) / view.scale;
    const gy = (e.clientY - rect.top - view.y) / view.scale;

    // Prefer the node under the cursor; otherwise the focused node; otherwise nearest.
    let targetId: string | null = null;
    for (const [id, pos] of positions) {
      if (gx >= pos.x && gx <= pos.x + NODE_W && gy >= pos.y && gy <= pos.y + NODE_H) {
        targetId = id;
        break;
      }
    }
    if (!targetId && focusId && positions.has(focusId)) targetId = focusId;
    if (!targetId) {
      let best = Infinity;
      for (const [id, pos] of positions) {
        const d = Math.hypot(pos.x + NODE_W / 2 - gx, pos.y + NODE_H / 2 - gy);
        if (d < best) {
          best = d;
          targetId = id;
        }
      }
    }
    if (!targetId || targetId === draggedId) return;

    const targetPos = positions.get(targetId);
    if (!targetPos) return;
    const dropLeft = gx < targetPos.x + NODE_W / 2;
    if (dropLeft) {
      // 放在左侧：被拖的任务成为前置
      onCreateDependency(draggedId, targetId);
    } else {
      // 放在右侧：被拖的任务成为后续
      onCreateDependency(targetId, draggedId);
    }
  };

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks
      .filter((t) => t.status !== 'completed')
      .filter((t) => (q ? t.title.toLowerCase().includes(q) : true))
      .slice(0, 200);
  }, [tasks, query]);

  if (!open) return null;

  const nodeOpacity = (id: string) => {
    if (linkMode && linkFrom) return id === linkFrom ? 1 : 0.85;
    if (!chain) return 1;
    return chain.has(id) ? 1 : 0.25;
  };

  return (
    <div className="fixed inset-0 z-[77] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[1180px] h-[84vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${
          darkMode ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className={`flex items-center justify-between gap-2 px-4 py-2.5 border-b ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[14px] font-semibold shrink-0">关系图</span>
            <span className="text-[11.5px] text-[#8a8886] truncate">
              {title ? `${title} · ` : ''}
              {graphTasks.length} 个节点 · {edges.length} 条依赖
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
            <button type="button" onClick={() => zoomBy(0.89)} className={`p-1 rounded cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`} title="缩小">
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] text-[#8a8886] w-10 text-center">{Math.round(view.scale * 100)}%</span>
            <button type="button" onClick={() => zoomBy(1.12)} className={`p-1 rounded cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`} title="放大">
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const target = focusTaskId ? positions.get(focusTaskId) : undefined;
                const rect = containerRef.current?.getBoundingClientRect();
                if (target && rect) {
                  setView({ x: rect.width / 2 - (target.x + NODE_W / 2), y: rect.height / 2 - (target.y + NODE_H / 2), scale: 1 });
                } else {
                  setView({ x: 0, y: 0, scale: 1 });
                }
              }}
              className={`p-1 rounded cursor-pointer ${darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'}`}
              title="定位当前任务"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex min-h-0">
          {/* 左侧：未完成任务，可直接拖到画布 */}
          <div className={`w-[210px] shrink-0 border-r flex flex-col ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
            <div className={`px-2.5 py-2 border-b ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
              <div className="text-[11.5px] text-[#8a8886] mb-1">未完成任务（拖到画布连线）</div>
              <div className={`flex items-center gap-1.5 px-2 py-1 rounded border ${darkMode ? 'bg-[#1f1e1d] border-[#3b3a39]' : 'bg-white border-[#edebe9]'}`}>
                <Search className="w-3.5 h-3.5 text-[#8a8886]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索…"
                  className="flex-1 min-w-0 bg-transparent text-[12px] outline-none"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {candidates.length === 0 && (
                <div className="px-2 py-2 text-[11.5px] text-[#8a8886]">没有未完成任务</div>
              )}
              {candidates.map((task) => {
                const inGraph = positions.has(task.id);
                return (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG_MIME, task.id);
                      e.dataTransfer.setData('text/plain', task.title);
                      e.dataTransfer.effectAllowed = 'link';
                    }}
                    className={`px-2 py-1 rounded text-[12px] cursor-grab active:cursor-grabbing truncate ${
                      darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                    } ${inGraph ? 'opacity-60' : ''}`}
                    title={inGraph ? '已在图中（拖到画布可重新连线）' : '拖到画布：左侧=前置，右侧=后续'}
                  >
                    {task.title || '(无标题)'}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 画布 */}
          <div
            ref={containerRef}
            className="flex-1 relative overflow-hidden"
            onDragOver={(e) => {
              if (!onCreateDependency) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'link';
              const rect = containerRef.current?.getBoundingClientRect();
              if (!rect) return;
              const gx = (e.clientX - rect.left - view.x) / view.scale;
              let targetId: string | null = null;
              for (const [id, pos] of positions) {
                if (gx >= pos.x && gx <= pos.x + NODE_W) {
                  const gy = (e.clientY - rect.top - view.y) / view.scale;
                  if (gy >= pos.y && gy <= pos.y + NODE_H) {
                    targetId = id;
                    break;
                  }
                }
              }
              if (!targetId && focusId) targetId = focusId;
              if (!targetId) {
                setDropHint(null);
                return;
              }
              const targetPos = positions.get(targetId);
              if (!targetPos) return;
              setDropHint(gx < targetPos.x + NODE_W / 2 ? '松开：作为前置' : '松开：作为后续');
            }}
            onDragLeave={() => setDropHint(null)}
            onDrop={handleDrop}
          >
            {graphTasks.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[12.5px] text-[#8a8886] px-6 text-center">
                还没有依赖关系。把左侧的任务拖进来：拖到目标左侧=前置，右侧=后续。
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
                    const from = nodePos(edge.from);
                    const to = nodePos(edge.to);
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
                  {graphTasks.map((task) => {
                    const pos = nodePos(task.id);
                    if (!pos) return null;
                    const done = task.status === 'completed';
                    const focused = focusId === task.id;
                    const picked = linkFrom === task.id;
                    return (
                      <g
                        key={task.id}
                        transform={`translate(${pos.x}, ${pos.y})`}
                        opacity={nodeOpacity(task.id)}
                        onPointerDown={(e) => onNodePointerDown(e, task.id)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                        }}
                        className="cursor-grab active:cursor-grabbing"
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
                          stroke={
                            dragOver?.id === task.id || focused || picked
                              ? '#2564cf'
                              : darkMode
                              ? '#4a4a49'
                              : '#e1dfdd'
                          }
                          strokeWidth={dragOver?.id === task.id ? 3 : focused || picked ? 2 : 1}
                          strokeDasharray={dragOver?.id === task.id ? '6 3' : undefined}
                        />
                        {dragOver?.id === task.id && (
                          <g transform={`translate(${NODE_W / 2}, -9)`}>
                            <rect x={-34} y={-10} width={68} height={17} rx={8.5} fill="#2564cf" />
                            <text textAnchor="middle" y={2} fontSize="10.5" fill="#ffffff">
                              {dragOver.side === 'left' ? '设为前置' : '设为后续'}
                            </text>
                          </g>
                        )}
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
                            style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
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

            {dropHint && (
              <div className="absolute left-1/2 top-3 -translate-x-1/2 px-3 py-1.5 rounded-md bg-[#2564cf] text-white text-[12px] shadow-lg pointer-events-none">
                {dropHint}
              </div>
            )}
          </div>
        </div>

        <div className={`px-4 py-2 border-t text-[11.5px] text-[#8a8886] flex flex-wrap gap-x-4 gap-y-1 ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <span>从左栏拖任务到画布：左侧=前置，右侧=后续</span>
          <span>拖动空白处平移 · 滚轮缩放</span>
          <span>点节点高亮整条链（再点取消）</span>
          <span>双击节点打开任务</span>
          {linkMode && <span className="text-[#2564cf]">{linkFrom ? '已选前置，请点后续节点' : '请点前置节点'}</span>}
        </div>
      </div>
    </div>
  );
};
