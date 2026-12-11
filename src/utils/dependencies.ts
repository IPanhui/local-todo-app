import { TodoTask } from '../types/todo';

/** Map of id -> task for quick lookups. */
export function indexTasks(tasks: TodoTask[]): Map<string, TodoTask> {
  const map = new Map<string, TodoTask>();
  for (const task of tasks) map.set(task.id, task);
  return map;
}

/** Predecessors of a task (the ones it waits for). */
export function predecessorsOf(task: TodoTask): string[] {
  return Array.isArray(task.dependsOn) ? task.dependsOn : [];
}

/**
 * Successors: tasks that list this one as a predecessor.
 * Derived so the relation only has to be stored on one side.
 */
export function successorsOf(taskId: string, tasks: TodoTask[]): TodoTask[] {
  return tasks.filter((t) => predecessorsOf(t).includes(taskId));
}

/** A task is blocked while any of its predecessors is not completed. */
export function isBlocked(task: TodoTask, byId: Map<string, TodoTask>): boolean {
  return predecessorsOf(task).some((id) => {
    const pred = byId.get(id);
    // Missing predecessor (deleted task) no longer blocks.
    return pred ? pred.status !== 'completed' : false;
  });
}

/** Human summary: "2 个前置未完成 / 共 3 个前置". */
export function blockReason(task: TodoTask, byId: Map<string, TodoTask>): string {
  const preds = predecessorsOf(task);
  if (preds.length === 0) return '';
  const pending = preds.filter((id) => {
    const pred = byId.get(id);
    return pred ? pred.status !== 'completed' : false;
  });
  return pending.length > 0
    ? `等待中 · ${pending.length}/${preds.length} 个前置未完成`
    : `前置已完成 · ${preds.length} 个`;
}

/**
 * Adding `predId` as a predecessor of `taskId` is invalid when `predId` already
 * (transitively) waits for `taskId`, because that would create a cycle.
 */
export function wouldCreateCycle(
  taskId: string,
  predId: string,
  byId: Map<string, TodoTask>
): boolean {
  if (taskId === predId) return true;
  const seen = new Set<string>();
  const stack = [predId];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === taskId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    const node = byId.get(current);
    if (!node) continue;
    for (const next of predecessorsOf(node)) stack.push(next);
  }
  return false;
}

/**
 * Layered layout for the relation graph: depth = longest predecessor chain.
 * Returns nodes grouped by layer plus the edges between them.
 */
export function buildDependencyGraph(tasks: TodoTask[]): {
  layers: TodoTask[][];
  edges: { from: string; to: string }[];
} {
  const byId = indexTasks(tasks);
  const depthCache = new Map<string, number>();

  const depthOf = (id: string, guard = new Set<string>()): number => {
    if (depthCache.has(id)) return depthCache.get(id) as number;
    if (guard.has(id)) return 0;
    guard.add(id);
    const task = byId.get(id);
    const preds = task ? predecessorsOf(task) : [];
    let depth = 0;
    for (const pred of preds) {
      if (!byId.has(pred)) continue;
      depth = Math.max(depth, depthOf(pred, guard) + 1);
    }
    guard.delete(id);
    depthCache.set(id, depth);
    return depth;
  };

  const layers: TodoTask[][] = [];
  for (const task of tasks) {
    const depth = depthOf(task.id);
    while (layers.length <= depth) layers.push([]);
    layers[depth].push(task);
  }

  const edges: { from: string; to: string }[] = [];
  for (const task of tasks) {
    for (const pred of predecessorsOf(task)) {
      if (byId.has(pred)) edges.push({ from: pred, to: task.id });
    }
  }

  return { layers, edges };
}
