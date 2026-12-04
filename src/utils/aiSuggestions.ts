export interface SuggestionCandidate {
  id: string;
  title: string;
  dueDate: string | null;
  importance: string;
  listName: string;
}

export interface AiSuggestionItem {
  taskId: string;
  reason: string;
}

export function buildMyDaySuggestionPrompt(
  today: string,
  candidates: SuggestionCandidate[]
): string {
  return [
    `你是我的任务规划助手。今天是 ${today}。`,
    '下面是我还没加入「我的一天」的候选任务（JSON 数组，字段：id / title / dueDate / importance / listName）：',
    JSON.stringify(candidates),
    '',
    '请结合紧急程度、重要性、截止日期和工作量，挑出最适合今天做的 3~6 个任务，并按优先级从高到低排序。',
    '输出要求：',
    '1. 每行一条建议，格式严格为：- [任务id] 简短理由（20 字以内）',
    '2. 只输出这些行，不要表格、不要代码块、不要额外解释。',
  ].join('\n');
}

export function parseAiSuggestionLines(text: string): AiSuggestionItem[] {
  const items: AiSuggestionItem[] = [];
  const seen = new Set<string>();
  const lineRe = /^[-*•]\s*\[([^\]\s]+)\]\s*(.+?)\s*$/;
  for (const raw of (text || '').split('\n')) {
    const match = raw.trim().match(lineRe);
    if (!match) continue;
    const taskId = match[1].trim();
    const reason = match[2].replace(/\*\*/g, '').trim();
    if (!taskId || !reason || seen.has(taskId)) continue;
    seen.add(taskId);
    items.push({ taskId, reason });
    if (items.length >= 8) break;
  }
  return items;
}
