import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AgentChatMessage,
  AgentConversation,
  DetectedCliInfo,
  TaskAttachment,
} from '../types/todo';

export function useAgentChat(onDbMutated: () => Promise<void> | void) {
  const [conversations, setConversations] = useState<AgentConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [detectedClis, setDetectedClis] = useState<DetectedCliInfo[]>([]);
  const [sending, setSending] = useState(false);
  const [progressStage, setProgressStage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/agent/history');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.conversations)) {
        setConversations(data.conversations);
      }
    } catch {
      // ignore offline load
    }
  }, []);

  const scanClis = useCallback(async () => {
    try {
      const res = await fetch('/api/agent/scan-clis');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.clis)) {
        setDetectedClis(data.clis);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
    scanClis();
  }, [loadHistory, scanClis]);

  const stopSending = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setProgressStage('');
  }, []);

  const upsertConversation = useCallback((conv: AgentConversation) => {
    setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
    setActiveConversationId(conv.id);
  }, []);

  const sendMessage = useCallback(
    async (opts: {
      message: string;
      conversationId?: string | null;
      focusedTaskId?: string | null;
      includeAttachments?: boolean;
      attachments?: TaskAttachment[];
    }): Promise<AgentConversation | null> => {
      const trimmed = opts.message.trim();
      const attachments = Array.isArray(opts.attachments) ? opts.attachments : [];
      if ((!trimmed && attachments.length === 0) || sending) return null;

      setSending(true);
      setError(null);
      setProgressStage('正在准备上下文与本地引擎…');

      const controller = new AbortController();
      abortRef.current = controller;

      // Wait briefly so any debounced UI save flushes before backend reads todo-db.json
      await new Promise((r) => setTimeout(r, 260));

      try {
        const res = await fetch('/api/agent/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: opts.conversationId || undefined,
            message: trimmed,
            focusedTaskId: opts.focusedTaskId || null,
            includeAttachments: opts.includeAttachments !== false,
            attachments: attachments.length > 0 ? attachments : undefined,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`请求失败 (HTTP ${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let finalConv: AgentConversation | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';

          for (const block of blocks) {
            let eventName = 'message';
            let dataLine = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLine += line.slice(5).trim();
              }
            }
            if (!dataLine) continue;
            const parsed = JSON.parse(dataLine);
            if (eventName === 'progress' && parsed.stage) {
              setProgressStage(String(parsed.stage));
            } else if (eventName === 'done' && parsed.conversation) {
              finalConv = parsed.conversation as AgentConversation;
              upsertConversation(finalConv);
              const assistantMsg = parsed.assistantMessage as AgentChatMessage | undefined;
              if (assistantMsg?.actions?.some((a) => a.status === 'executed')) {
                await onDbMutated();
              }
            } else if (eventName === 'error') {
              throw new Error(parsed.error || 'Agent 执行失败');
            }
          }
        }

        return finalConv;
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError((err as Error).message || '发送失败');
        }
        return null;
      } finally {
        abortRef.current = null;
        setSending(false);
        setProgressStage('');
      }
    },
    [onDbMutated, sending, upsertConversation]
  );

  const confirmActions = useCallback(
    async (
      conversationId: string,
      messageId: string,
      decision: 'confirm' | 'cancel',
      actionIds?: string[]
    ) => {
      setError(null);
      try {
        const res = await fetch('/api/agent/actions/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversationId, messageId, decision, actionIds }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || '操作确认失败');
        }
        if (data.conversation) {
          upsertConversation(data.conversation as AgentConversation);
        }
        if (data.executedCount > 0) {
          await onDbMutated();
        }
      } catch (err) {
        setError((err as Error).message || '操作确认失败');
      }
    },
    [onDbMutated, upsertConversation]
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/agent/history/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.conversations)) {
          setConversations(data.conversations);
          if (id === 'all' || id === activeConversationId) {
            setActiveConversationId(null);
          }
        }
      } catch {
        // ignore
      }
    },
    [activeConversationId]
  );

  const deleteConversations = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      try {
        const res = await fetch('/api/agent/history/batch-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.conversations)) {
          setConversations(data.conversations);
          if (activeConversationId && ids.includes(activeConversationId)) {
            setActiveConversationId(null);
          }
        }
      } catch {
        // ignore
      }
    },
    [activeConversationId]
  );

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) || null;

  return {
    conversations,
    activeConversation,
    activeConversationId,
    setActiveConversationId,
    detectedClis,
    scanClis,
    sending,
    progressStage,
    error,
    setError,
    sendMessage,
    stopSending,
    confirmActions,
    deleteConversation,
    deleteConversations,
  };
}
