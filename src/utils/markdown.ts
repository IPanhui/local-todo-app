import { TodoDatabase, TodoTask } from '../types/todo';

export interface MarkdownRange {
  mode: 'today' | 'custom';
  from?: string;
  to?: string;
}

export type MarkdownStatus = 'all' | 'todo' | 'done';

export interface MarkdownResult {
  content: string;
  count: number;
  label: string;
}

/** Anchor date used for range filtering: due date first, then My Day. */
function anchorDate(task: TodoTask): string {
  return task.dueDate || task.myDayDate || '';
}

function statusMatches(task: TodoTask, status: MarkdownStatus): boolean {
  if (status === 'all') return true;
  if (status === 'done') return task.status === 'completed';
  return task.status !== 'completed';
}

export function buildTaskMarkdown(
  tasks: TodoTask[],
  lists: { id: string; displayName: string }[],
  range: MarkdownRange,
  today: string,
  status: MarkdownStatus = 'all'
): MarkdownResult {
  const from = range.mode === 'today' ? today : range.from || '';
  const to = range.mode === 'today' ? today : range.to || '';

  const selected = tasks.filter((t) => {
    if (!statusMatches(t, status)) return false;
    const date = anchorDate(t);
    // "所有" (empty from/to) keeps tasks without any date as well.
    if (!date) return !from && !to;
    if (from && date < from) return false;
    if (to && date > to) return false;
    return true;
  });

  const label =
    range.mode === 'today'
      ? `今天（${today}）`
      : !from && !to
      ? '所有时间'
      : `${from || '最早'} ~ ${to || '最新'}`;

  const lines: string[] = [];
  lines.push(`# To Do · ${label}`);
  lines.push('');
  lines.push(`导出时间：${new Date().toLocaleString('zh-CN')} · 共 ${selected.length} 项`);
  lines.push('');

  for (const list of lists) {
    const items = selected.filter((t) => t.listId === list.id);
    if (items.length === 0) continue;
    lines.push(`## ${list.displayName}`);
    lines.push('');
    for (const task of items) {
      const meta: string[] = [];
      if (task.dueDate) meta.push(`截止 ${task.dueDate}`);
      if (task.reminderDateTime) meta.push(`提醒 ${task.reminderDateTime.replace('T', ' ')}`);
      if (task.importance === 'high') meta.push('重要');
      if (typeof task.progress === 'number' && task.progress > 0) meta.push(`进度 ${task.progress}%`);
      if (task.status === 'completed') meta.push('已完成');
      const checked = task.status === 'completed' ? 'x' : ' ';
      lines.push(`- [${checked}] ${task.title}${meta.length ? `（${meta.join(' · ')}）` : ''}`);
      if ((task.body || '').trim()) {
        for (const line of task.body.trim().split(/\r?\n/)) {
          lines.push(`  > ${line}`);
        }
      }
      for (const step of task.checklistItems || []) {
        lines.push(`  - [${step.isChecked ? 'x' : ' '}] ${step.displayName}`);
      }
    }
    lines.push('');
  }

  return { content: lines.join('\n').trimEnd() + '\n', count: selected.length, label };
}

/** Convenience wrapper for callers that hold the whole database. */
export function buildMarkdownFromDb(
  db: TodoDatabase,
  range: MarkdownRange,
  today: string,
  status: MarkdownStatus = 'all'
) {
  return buildTaskMarkdown(db.tasks, db.lists, range, today, status);
}
