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
