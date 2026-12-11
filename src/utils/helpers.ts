import { RecurrencePattern, TodoDatabase, TodoTask } from '../types/todo';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalDateStr(isoOrDate: string | null | undefined): string | null {
  if (!isoOrDate) return null;
  const trimmed = isoOrDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return null;
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function addDaysStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getTomorrowStr(): string {
  return addDaysStr(getTodayStr(), 1);
}

/** Add calendar months, clamping the day to the target month's last day. */
export function addMonthsStr(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const dt = new Date(target.getFullYear(), target.getMonth(), Math.min(d, lastDay));
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getNextWeekMondayStr(): string {
  const now = new Date();
  const day = now.getDay(); // 0=Sun..6=Sat
  const daysUntilMonday = day === 0 ? 1 : 8 - day;
  return addDaysStr(getTodayStr(), daysUntilMonday);
}

export function formatHeaderToday(): string {
  const now = new Date();
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${now.getMonth() + 1}月${now.getDate()}日 ${weekdays[now.getDay()]}`;
}

/** Section heading for per-day groups in 计划内, e.g. "周一 12月7日". */
export function formatDaySectionTitle(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${weekdays[dt.getDay()]} ${m}月${d}日`;
}

export function formatDueDateLabel(dateStr: string | null): {
  label: string;
  isOverdue: boolean;
  isToday: boolean;
} {
  if (!dateStr) return { label: '', isOverdue: false, isToday: false };
  const today = getTodayStr();
  const tomorrow = getTomorrowStr();
  const yesterday = addDaysStr(today, -1);

  if (dateStr === today) return { label: '今天', isOverdue: false, isToday: true };
  if (dateStr === tomorrow) return { label: '明天', isOverdue: false, isToday: false };
  if (dateStr === yesterday) return { label: '昨天', isOverdue: true, isToday: false };

  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const currentYear = new Date().getFullYear();
  const isOverdue = dateStr < today;

  if (y === currentYear) {
    return {
      label: `${m}月${d}日 ${weekdays[dt.getDay()]}`,
      isOverdue,
      isToday: false,
    };
  }
  return {
    label: `${y}年${m}月${d}日`,
    isOverdue,
    isToday: false,
  };
}

export function formatReminderLabel(isoOrLocal: string | null): {
  label: string;
  isPast: boolean;
} {
  if (!isoOrLocal) return { label: '', isPast: false };
  const dt = new Date(isoOrLocal);
  if (Number.isNaN(dt.getTime())) return { label: isoOrLocal, isPast: false };
  const datePart = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const timePart = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  const today = getTodayStr();
  const tomorrow = getTomorrowStr();

  let dayText = `${dt.getMonth() + 1}月${dt.getDate()}日`;
  if (datePart === today) dayText = '今天';
  else if (datePart === tomorrow) dayText = '明天';

  return {
    label: `${dayText} ${timePart}`,
    isPast: dt.getTime() < Date.now(),
  };
}

export function formatRecurrenceLabel(rec: RecurrencePattern | null): string {
  if (!rec) return '';
  const n = rec.interval || 1;
  switch (rec.type) {
    case 'daily':
      return n === 1 ? '每天' : `每 ${n} 天`;
    case 'weekdays':
      return '工作日';
    case 'weekly':
      return n === 1 ? '每周' : `每 ${n} 周`;
    case 'monthly':
      return n === 1 ? '每月' : `每 ${n} 个月`;
    case 'yearly':
      return n === 1 ? '每年' : `每 ${n} 年`;
    default:
      return '';
  }
}

export function computeNextDueDate(currentDue: string | null, rec: RecurrencePattern): string {
  const base = currentDue || getTodayStr();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const interval = Math.max(1, rec.interval || 1);

  switch (rec.type) {
    case 'daily':
      dt.setDate(dt.getDate() + interval);
      break;
    case 'weekdays': {
      do {
        dt.setDate(dt.getDate() + 1);
      } while (dt.getDay() === 0 || dt.getDay() === 6);
      break;
    }
    case 'weekly':
      dt.setDate(dt.getDate() + 7 * interval);
      break;
    case 'monthly':
      dt.setMonth(dt.getMonth() + interval);
      break;
    case 'yearly':
      dt.setFullYear(dt.getFullYear() + interval);
      break;
  }

  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

/**
 * Iconic Microsoft To Do crisp completion chime using Web Audio API
 */
export function playCompletionSound(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';

    // Pleasant ascending bell interval (C6 -> E6)
    osc1.frequency.setValueAtTime(1046.5, now);
    osc1.frequency.setValueAtTime(1318.5, now + 0.065);

    osc2.frequency.setValueAtTime(2093, now);
    osc2.frequency.setValueAtTime(2637, now + 0.065);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.3);
    osc2.stop(now + 0.3);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 450);
  } catch {
    // Ignore audio context errors when autoplay restricted
  }
}

export function isTaskInMyDay(task: TodoTask, todayStr = getTodayStr()): boolean {
  return task.myDayDate === todayStr;
}

export function playReminderChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.66, now + 0.12);
    osc.frequency.setValueAtTime(1318.51, now + 0.24);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
    setTimeout(() => ctx.close().catch(() => {}), 550);
  } catch {
    // ignore
  }
}

export function extractUrls(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
  return Array.from(new Set(matches));
}

/** Best-effort file name from a link (last path segment), falling back to the host. */
export function fileNameFromLink(url: string): string {
  try {
    const parsed = new URL(url);
    const pathname = decodeURIComponent(parsed.pathname || '');
    const last = pathname.split('/').filter(Boolean).pop();
    if (last) return last;
    return parsed.hostname || url;
  } catch {
    const last = url.split(/[\\/]/).filter(Boolean).pop();
    return last || url;
  }
}

const WEEKDAY_CHAR_MAP: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
};

/**
 * Smart Chinese/ISO date recognition from task title input (e.g. "明天 交周报", "下周五 开会", "12月15日 体检")
 */
export function parseSmartDateFromTitle(
  rawTitle: string
): { cleanTitle: string; dueDate: string; matchedText: string } | null {
  const text = rawTitle.trim();
  if (!text) return null;

  const today = getTodayStr();
  const now = new Date();
  const currentDay = now.getDay(); // 0=Sun..6=Sat

  const tryReplace = (regex: RegExp, getDate: (m: RegExpMatchArray) => string | null) => {
    const m = text.match(regex);
    if (!m) return null;
    const dueDate = getDate(m);
    if (!dueDate) return null;
    const matchedText = m[0].trim();
    const cleanTitle = text.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
    if (!cleanTitle) return null;
    return { cleanTitle, dueDate, matchedText };
  };

  return (
    tryReplace(/(?:^|\s)(今天|今日)(?=$|\s)/, () => today) ||
    tryReplace(/(?:^|\s)(明天|明日)(?=$|\s)/, () => addDaysStr(today, 1)) ||
    tryReplace(/(?:^|\s)(后天)(?=$|\s)/, () => addDaysStr(today, 2)) ||
    tryReplace(/(?:^|\s)(大后天)(?=$|\s)/, () => addDaysStr(today, 3)) ||
    tryReplace(/(?:^|\s)(下周|下星期|下礼拜)([一二三四五六日天])(?=$|\s)/, (m) => {
      const targetDow = WEEKDAY_CHAR_MAP[m[2]];
      const mondayOffset = currentDay === 0 ? 1 : 8 - currentDay;
      const offsetFromNextMonday = targetDow === 0 ? 6 : targetDow - 1;
      return addDaysStr(today, mondayOffset + offsetFromNextMonday);
    }) ||
    tryReplace(/(?:^|\s)(本周|这周|这星期)([一二三四五六日天])(?=$|\s)/, (m) => {
      const targetDow = WEEKDAY_CHAR_MAP[m[2]];
      const curMonOffset = currentDay === 0 ? -6 : 1 - currentDay;
      const targetFromMon = targetDow === 0 ? 6 : targetDow - 1;
      return addDaysStr(today, curMonOffset + targetFromMon);
    }) ||
    tryReplace(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?=$|\s)/, (m) => m[1]) ||
    tryReplace(/(?:^|\s)(\d{1,2})月(\d{1,2})[日号](?=$|\s)/, (m) => {
      const month = Number(m[1]);
      const day = Number(m[2]);
      if (month < 1 || month > 12 || day < 1 || day > 31) return null;
      let year = now.getFullYear();
      const candidate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (candidate < today) year += 1;
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    })
  );
}

export function createInitialDatabase(): TodoDatabase {
  const today = getTodayStr();
  const tomorrow = getTomorrowStr();
  const nowIso = new Date().toISOString();

  const defaultListId = 'list_default_tasks';
  const workListId = 'list_work';
  const lifeListId = 'list_life';

  return {
    version: 1,
    groups: [
      {
        id: 'group_sample',
        displayName: '工作与生活',
        isExpanded: true,
        order: 0,
      },
    ],
    lists: [
      {
        id: defaultListId,
        displayName: '任务',
        isDefault: true,
        groupId: null,
        themeId: 'blue',
        showCompleted: true,
        sortBy: 'manual',
        sortDir: 'asc',
        order: 0,
        createdDateTime: nowIso,
      },
      {
        id: workListId,
        displayName: '日常工作',
        emoji: '💼',
        groupId: 'group_sample',
        themeId: 'teal',
        showCompleted: true,
        sortBy: 'manual',
        sortDir: 'asc',
        order: 1,
        createdDateTime: nowIso,
      },
      {
        id: lifeListId,
        displayName: '个人生活',
        emoji: '🏡',
        groupId: 'group_sample',
        themeId: 'sunset',
        showCompleted: true,
        sortBy: 'manual',
        sortDir: 'asc',
        order: 2,
        createdDateTime: nowIso,
      },
    ],
    tasks: [
      {
        id: uid('task'),
        listId: defaultListId,
        title: '欢迎使用本地版 Microsoft To Do（零云端 · 纯本地存储）',
        status: 'notStarted',
        importance: 'high',
        myDayDate: today,
        dueDate: today,
        reminderDateTime: null,
        recurrence: null,
        categories: ['blue'],
        body: '所有任务、列表、步骤、本地文件附件都保存在你的电脑硬盘（data/todo-db.json）中，不需要任何微软账号或联网登录。\n\n你可以点击右侧“添加文件”上传本地文档或图片附件！',
        bodyLastModifiedDateTime: nowIso,
        checklistItems: [
          { id: uid('step'), displayName: '点击任务圆圈体验完成音效与归档', isChecked: false, createdDateTime: nowIso },
          { id: uid('step'), displayName: '尝试右键点击任务查看快捷菜单', isChecked: false, createdDateTime: nowIso },
          { id: uid('step'), displayName: '点击左下角新建自定义列表或列表组', isChecked: true, createdDateTime: nowIso },
        ],
        attachments: [],
        order: 0,
        createdDateTime: nowIso,
        completedDateTime: null,
      },
      {
        id: uid('task'),
        listId: workListId,
        title: '整理本周工作汇总与会议纪要',
        status: 'notStarted',
        importance: 'normal',
        myDayDate: today,
        dueDate: tomorrow,
        reminderDateTime: null,
        recurrence: { type: 'weekly', interval: 1 },
        categories: ['green'],
        body: '每周循环任务：完成后会自动生成下周的待办事项。',
        bodyLastModifiedDateTime: nowIso,
        checklistItems: [],
        attachments: [],
        order: 1,
        createdDateTime: nowIso,
        completedDateTime: null,
      },
      {
        id: uid('task'),
        listId: lifeListId,
        title: '周末采购清单',
        status: 'notStarted',
        importance: 'normal',
        myDayDate: null,
        dueDate: addDaysStr(today, 4),
        reminderDateTime: null,
        recurrence: null,
        categories: ['orange'],
        body: '',
        bodyLastModifiedDateTime: null,
        checklistItems: [
          { id: uid('step'), displayName: '牛奶、面包', isChecked: false, createdDateTime: nowIso },
          { id: uid('step'), displayName: '常用日用品', isChecked: false, createdDateTime: nowIso },
        ],
        attachments: [],
        order: 2,
        createdDateTime: nowIso,
        completedDateTime: null,
      },
    ],
    settings: {
      darkMode: false,
      themeMode: 'system',
      showProgress: true,
      reminderSnooze: '1h',
      swipeLeftAction: 'myDay',
      noteSnapshotMode: 'onClose',
      noteSnapshotRetentionDays: 30,
      taskSnapshotMode: 'onClose',
      taskSnapshotRetentionDays: 90,
      snapshotSizeLimitMb: 50,
      swipeInvert: false,
      swipeRightAction: 'delete',
      shortcuts: {},
      completionSound: true,
      notificationsEnabled: true,
      minimizeToTray: true,
      smartDateRecognition: true,
      confirmBeforeDelete: true,
      addNewTasksOnTop: true,
      moveStarredToTop: true,
      showAllSmartList: true,
      showCompletedSmartList: true,
      compactMode: false,
      animationsEnabled: true,
      trashRetentionDays: 30,
      apiEnabled: true,
      apiKey: '',
      aiEnabled: true,
      agentEngine: 'auto',
      agentCliOrder: ['codex', 'codebuddy', 'claude', 'dsh', 'antigravity'],
      agentConfirmMode: 'high-risk',
      tagPrefetchTime: '08:00',
      tagPrefetchMode: 'daily',
      tagPrefetchAfterOpenMinutes: 5,
    },
    trash: [],
    smartListPrefs: {
      myDay: { themeId: 'sky', showCompleted: true, sortBy: 'manual', sortDir: 'asc' },
      important: { themeId: 'pink', showCompleted: false, sortBy: 'createdDateTime', sortDir: 'desc' },
      planned: { themeId: 'teal', showCompleted: true, sortBy: 'dueDate', sortDir: 'asc' },
      calendar: { themeId: 'blue', showCompleted: true, sortBy: 'dueDate', sortDir: 'asc' },
      all: { themeId: 'purple', showCompleted: false, sortBy: 'createdDateTime', sortDir: 'desc' },
      completed: { themeId: 'green', showCompleted: true, sortBy: 'createdDateTime', sortDir: 'desc' },
    },
    lastUpdated: nowIso,
  };
}

/**
 * Shared Shift-range / Ctrl-toggle selection helper for task rows, trash items, and history lists.
 */
export function computeNextSelection(params: {
  clickedId: string;
  orderedIds: string[];
  currentSelectedIds: string[];
  anchorId: string | null;
  shiftKey: boolean;
  ctrlOrMetaKey: boolean;
}): { mode: 'range' | 'toggle' | 'single'; nextSelectedIds: string[]; nextAnchorId: string | null } {
  const { clickedId, orderedIds, currentSelectedIds, anchorId, shiftKey, ctrlOrMetaKey } = params;

  if (shiftKey && orderedIds.length > 0) {
    const fallbackAnchor =
      (anchorId && orderedIds.includes(anchorId) ? anchorId : null) ||
      currentSelectedIds.find((x) => orderedIds.includes(x)) ||
      orderedIds[0];
    const a = orderedIds.indexOf(fallbackAnchor);
    const b = orderedIds.indexOf(clickedId);
    if (a !== -1 && b !== -1) {
      const [start, end] = a < b ? [a, b] : [b, a];
      return {
        mode: 'range',
        nextSelectedIds: orderedIds.slice(start, end + 1),
        nextAnchorId: fallbackAnchor,
      };
    }
  }

  if (ctrlOrMetaKey) {
    const base =
      currentSelectedIds.length > 0
        ? currentSelectedIds
        : anchorId && orderedIds.includes(anchorId)
        ? [anchorId]
        : [];
    const exists = base.includes(clickedId);
    const nextSelectedIds = exists ? base.filter((x) => x !== clickedId) : [...base, clickedId];
    return {
      mode: 'toggle',
      nextSelectedIds,
      nextAnchorId: clickedId,
    };
  }

  return {
    mode: 'single',
    nextSelectedIds: [],
    nextAnchorId: clickedId,
  };
}
