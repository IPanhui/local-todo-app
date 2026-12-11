/** Ask the local AI to polish a task title or note. Returns null when AI is unavailable. */
export async function polishText(text: string, kind: 'title' | 'note'): Promise<string | null> {
  try {
    const res = await fetch('/api/agent/polish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, kind }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { available?: boolean; text?: string };
    const result = typeof data?.text === 'string' ? data.text.trim() : '';
    return data?.available && result ? result : null;
  } catch {
    return null;
  }
}

export interface AiTaskPlanItem {
  title: string;
  note: string;
  deps: number[];
}

/** 让 AI 把一段目标拆成有先后关系的任务。 */
export async function decomposeTasks(
  text: string
): Promise<{ available: boolean; tasks: AiTaskPlanItem[]; error?: string }> {
  try {
    const res = await fetch('/api/agent/decompose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return { available: false, tasks: [], error: '请求失败' };
    const data = (await res.json()) as { available?: boolean; tasks?: AiTaskPlanItem[]; error?: string };
    return {
      available: Boolean(data?.available),
      tasks: Array.isArray(data?.tasks) ? data.tasks : [],
      error: data?.error,
    };
  } catch (err) {
    return { available: false, tasks: [], error: (err as Error).message };
  }
}
