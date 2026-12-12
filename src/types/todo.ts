export type SmartListId = 'myDay' | 'important' | 'planned' | 'calendar' | 'all' | 'completed';

export type Importance = 'low' | 'normal' | 'high';

export type RecurrenceType = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrencePattern {
  type: RecurrenceType;
  interval: number;
}

export interface ChecklistItem {
  id: string;
  displayName: string;
  isChecked: boolean;
  createdDateTime: string;
  /** 已转换成的本地子任务 id（幂等标记）。 */
  convertedTaskId?: string;
}

export interface TaskAttachment {
  id: string;
  name: string;
  storedName: string;
  size: number;
  mimeType: string;
  url: string;
  createdAt: string;
}

export type CategoryColor = 'blue' | 'green' | 'orange' | 'purple' | 'red' | 'yellow';

/** A full copy of a task, used by 任务历史（任务级快照）. */
export interface TaskSnapshot {
  at: string;
  title: string;
  body: string;
  checklistItems: ChecklistItem[];
  dueDate: string | null;
  reminderDateTime: string | null;
  importance: Importance;
  progress: number;
  status: 'notStarted' | 'completed';
  /** Signature used to skip unchanged snapshots. */
  signature?: string;
}
export interface TodoTask {
  id: string;
  listId: string;
  title: string;
  status: 'notStarted' | 'completed';
  importance: Importance;
  /** Manual progress: 0 / 25 / 50 / 75 / 100. */
  progress?: number;
  isStarred?: boolean;
  myDayDate: string | null; // YYYY-MM-DD when added to "My Day"
  dueDate: string | null;   // YYYY-MM-DD
  reminderDateTime: string | null; // ISO string or YYYY-MM-DDTHH:mm
  recurrence: RecurrencePattern | null;
  categories: CategoryColor[];
  body: string;
  bodyLastModifiedDateTime: string | null;
  /** Recent note versions (newest first, capped at 5). */
  bodySnapshots?: NoteSnapshot[];
  /** 子任务被手动拖拽排序过（为 true 时按 order 排序，否则按时间）。 */
  subtaskManualOrder?: boolean;
  /** Predecessor task ids this task waits for (依赖). */
  dependsOn?: string[];
  /** Full-task snapshots (newest first), used by 任务快照. */
  taskSnapshots?: TaskSnapshot[];
  checklistItems: ChecklistItem[];
  attachments: TaskAttachment[];
  order: number;
  createdDateTime: string;
  completedDateTime: string | null;
}

export interface TrashedTask extends TodoTask {
  deletedAt: string;
  originalListName?: string;
}

export type ListThemeId =
  | 'blue'
  | 'purple'
  | 'pink'
  | 'red'
  | 'green'
  | 'teal'
  | 'sky'
  | 'sunset'
  | 'forest'
  | 'ocean'
  | 'night';

export interface ViewPrefs {
  themeId: ListThemeId;
  customBgUrl?: string | null;
  showCompleted: boolean;
  sortBy: SortField;
  sortDir: 'asc' | 'desc';
}

export interface TodoList {
  id: string;
  displayName: string;
  emoji?: string;
  isDefault?: boolean; // "任务" default list
  groupId: string | null;
  themeId: ListThemeId;
  customBgUrl?: string | null;
  showCompleted: boolean;
  sortBy: SortField;
  sortDir: 'asc' | 'desc';
  order: number;
  createdDateTime: string;
}

export interface ListGroup {
  id: string;
  displayName: string;
  isExpanded: boolean;
  order: number;
}

export type SortField =
  | 'manual'
  | 'importance'
  | 'dueDate'
  | 'myDay'
  | 'title'
  | 'createdDateTime'
  | 'progress';

export type NoteSnapshotMode = 'off' | 'onClose' | '1m' | '5m' | '15m';

export interface NoteSnapshot {
  /** ISO timestamp of when the snapshot was taken. */
  at: string;
  text: string;
}

export type SwipeAction = 'none' | 'myDay' | 'complete' | 'important' | 'delete';

export type AgentEngineType =
  | 'auto'
  | 'codex'
  | 'claude'
  | 'antigravity'
  | 'codebuddy'
  | 'dsh'
  | 'openai-api'
  | 'custom-cli'
  | 'doubao'
  | 'ollama'
  | 'gemini'
  | 'trae';

export type AgentConfirmMode = 'high-risk' | 'always' | 'never';

export interface DetectedCliInfo {
  id: string;
  name: string;
  engineType: AgentEngineType;
  executable: string;
  version?: string;
  available: boolean;
  supportsNativeTools?: boolean;
  category?: 'chat-agent' | 'ecosystem';
  models?: string[];
  detail?: string;
}

export interface AgentProposedAction {
  id: string;
  type: string;
  summary: string;
  highRisk: boolean;
  params: Record<string, unknown>;
  status?: 'pending' | 'executed' | 'rejected' | 'failed';
  resultText?: string;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  engineLabel?: string;
  taskIdContext?: string | null;
  taskTitleContext?: string | null;
  attachments?: TaskAttachment[];
  actions?: AgentProposedAction[];
  error?: string;
}

export interface AgentConversation {
  id: string;
  title: string;
  taskId?: string | null;
  createdAt: string;
  updatedAt: string;
  messages: AgentChatMessage[];
}

export interface AppSettings {
  darkMode: boolean;
  /** Show the four-level progress bar in lists and task details. */
  showProgress?: boolean;
  /** Snooze duration used by the Windows toast buttons. */
  reminderSnooze?: '15m' | '1h' | 'tomorrow';
  /** Trackpad horizontal swipe action on a task row. */
  swipeLeftAction?: SwipeAction;
  /** When to auto-save a note version snapshot. */
  noteSnapshotMode?: NoteSnapshotMode;
  /** How many days note snapshots are kept (Obsidian-style retention). */
  noteSnapshotRetentionDays?: number;
  /** Task-level snapshot retention in days (0 = forever). */
  taskSnapshotMode?: 'onClose' | 'off';
  taskSnapshotRetentionDays?: number;
  /** Cap on total snapshot storage in MB (0 = unlimited). */
  snapshotSizeLimitMb?: number;
  /** Flip horizontal swipe direction when the trackpad reports inverted deltas. */
  swipeInvert?: boolean;
  swipeRightAction?: SwipeAction;
  /** Per-action keyboard combos; missing entries use the built-in defaults. */
  /** 关联任务开关：开=子任务折叠进主任务；关=恢复旧的步骤清单。 */
  relatedTasksEnabled?: boolean;
  shortcuts?: Record<string, string>;
  /** Preferred theme; `system` follows the OS light/dark setting. */
  themeMode?: 'light' | 'dark' | 'system';
  completionSound: boolean;
  notificationsEnabled: boolean;
  minimizeToTray: boolean;
  smartDateRecognition: boolean;
  confirmBeforeDelete: boolean;
  addNewTasksOnTop: boolean;
  moveStarredToTop: boolean;
  showAllSmartList: boolean;
  showCompletedSmartList: boolean;
  compactMode: boolean;
  animationsEnabled?: boolean;
  trashRetentionDays: number;
  apiEnabled: boolean;
  apiKey: string;
  aiEnabled?: boolean;
  agentEngine?: AgentEngineType;
  agentCliOrder?: AgentEngineType[];
  agentCliPath?: string;
  agentModel?: string;
  agentApiBaseUrl?: string;
  agentApiKey?: string;
  agentConfirmMode?: AgentConfirmMode;
  /** Daily time (HH:mm) for the background AI tag-suggestion prefetch. */
  tagPrefetchTime?: string;
  /** When to prefetch: daily at a fixed time, or N minutes after the app opens. */
  tagPrefetchMode?: 'daily' | 'afterOpen';
  tagPrefetchAfterOpenMinutes?: number;
  agentSystemPrompt?: string;
}

export interface TodoDatabase {
  version: number;
  lists: TodoList[];
  groups: ListGroup[];
  tasks: TodoTask[];
  trash?: TrashedTask[];
  settings: AppSettings;
  smartListPrefs: {
    myDay: ViewPrefs;
    important: ViewPrefs;
    planned: ViewPrefs;
    calendar: ViewPrefs;
    all: ViewPrefs;
    completed: ViewPrefs;
  };
  lastUpdated: string;
}
