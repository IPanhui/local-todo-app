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

export interface TodoTask {
  id: string;
  listId: string;
  title: string;
  status: 'notStarted' | 'completed';
  importance: Importance;
  isStarred?: boolean;
  myDayDate: string | null; // YYYY-MM-DD when added to "My Day"
  dueDate: string | null;   // YYYY-MM-DD
  reminderDateTime: string | null; // ISO string or YYYY-MM-DDTHH:mm
  recurrence: RecurrencePattern | null;
  categories: CategoryColor[];
  body: string;
  bodyLastModifiedDateTime: string | null;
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

export type SortField = 'manual' | 'importance' | 'dueDate' | 'myDay' | 'title' | 'createdDateTime';

export interface AppSettings {
  darkMode: boolean;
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
  trashRetentionDays: number;
  apiEnabled: boolean;
  apiKey: string;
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
