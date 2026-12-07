import { useEffect, useRef, useState } from 'react';
import { TodoTask } from '../types/todo';
import { playReminderChime } from '../utils/helpers';

export function useReminderNotifier(
  tasks: TodoTask[],
  enabled: boolean,
  snooze: '15m' | '1h' | 'tomorrow' = '1h'
) {
  const [dueReminders, setDueReminders] = useState<TodoTask[]>([]);
  const notifiedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled) {
      setDueReminders([]);
      return;
    }

    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }

    const check = () => {
      const nowMs = Date.now();
      const newlyDue: TodoTask[] = [];

      for (const task of tasks) {
        if (task.status === 'completed' || !task.reminderDateTime) continue;
        const ts = new Date(task.reminderDateTime).getTime();
        if (Number.isNaN(ts)) continue;
        // Trigger if reminder time has arrived within the last 24h (or future check)
        if (ts <= nowMs) {
          const key = `${task.id}:${task.reminderDateTime}`;
          if (!notifiedKeysRef.current.has(key)) {
            notifiedKeysRef.current.add(key);
            newlyDue.push(task);
          }
        }
      }

      if (newlyDue.length > 0) {
        playReminderChime();
        setDueReminders((prev) => {
          const existingIds = new Set(prev.map((x) => x.id));
          return [...prev, ...newlyDue.filter((x) => !existingIds.has(x.id))];
        });

        // Prefer a native Windows toast (also lands in the Action Center).
        const api = (
          window as unknown as {
            electronAPI?: {
              notifyReminder?: (payload: {
                title: string;
                body: string;
                taskId?: string;
                snooze?: string;
              }) => void;
            };
          }
        ).electronAPI;
        for (const task of newlyDue) {
          try {
            if (api?.notifyReminder) {
              api.notifyReminder({
                title: '任务提醒',
                body: task.title,
                taskId: task.id,
                snooze,
              });
            } else if (
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              new Notification('Microsoft To Do 提醒', {
                body: task.title,
                silent: true,
              });
            }
          } catch {
            // ignore notification error
          }
        }
      }
    };

    check();
    const timer = window.setInterval(check, 15000);
    return () => window.clearInterval(timer);
  }, [tasks, enabled, snooze]);

  const dismissReminder = (taskId: string) => {
    setDueReminders((prev) => prev.filter((t) => t.id !== taskId));
  };

  return {
    dueReminders,
    dismissReminder,
  };
}
