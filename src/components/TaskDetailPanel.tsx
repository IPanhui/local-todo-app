import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowUpRight,
  Bell,
  Bot,
  Calendar,
  CalendarClock,
  Check,
  Download,
  ExternalLink,
  Eye,
  GripVertical,
  History,
  Loader2,
  Maximize2,
  MoreHorizontal,
  FolderOpen,
  Paperclip,
  PanelRightClose,
  Link2,
  Share2,
  Plus,
  Repeat,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  Sun,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import {
  AgentConversation,
  CategoryColor,
  ChecklistItem,
  RecurrencePattern,
  TaskAttachment,
  TodoList,
  TodoTask,
} from '../types/todo';
import { AgentActionCards } from './AgentActionCards';
import { DatePickerPopover } from './DatePickerPopover';
import { polishText } from '../utils/aiPolish';
import { PROGRESS_STEPS, normalizeProgress, progressColor } from '../utils/progress';
import {
  forgetPolishUndo,
  getPolishUndoSnapshot,
  rememberPolishUndo,
  subscribePolishUndo,
} from '../utils/polishUndo';
import { ProgressBar } from './ProgressBar';
import { openExternalUrl, urlAtTextareaCaret } from '../utils/desktop';
import { useFieldUndo } from '../hooks/useFieldUndo';
import { RichNoteTextarea } from './RichNoteTextarea';
import { blockReason, indexTasks } from '../utils/dependencies';
import { TaskDependencies } from './TaskDependencies';
import { DueDateOptions } from './DueDateOptions';
import { TagCorrectionBubble, TagSuggestList } from './TagAssist';
import { useTagAssist, prefetchTagSuggestions } from '../hooks/useTagAssist';
import {
  addTagToTitle,
  extractTags,
  hasTag,
  normalizeTag,
  removeTagFromTitle,
  TagSummary,
} from '../utils/tags';
import { stripMarkdownToPlainText } from '../utils/text';
import {
  extractUrls,
  fileNameFromLink,
  formatDueDateLabel,
  formatFileSize,
  formatRecurrenceLabel,
  formatRelativeDateTime,
  formatReminderLabel,
  getNextWeekMondayStr,
  getTodayStr,
  getTomorrowStr,
} from '../utils/helpers';

/** Grow a step textarea so long sub-task text wraps instead of being cut off. */
function autoResizeStepTextarea(el: HTMLTextAreaElement): void {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

interface TaskDetailPanelProps {
  task: TodoTask;
  list?: TodoList;
  darkMode: boolean;
  accentColor: string;
  onClose: () => void;
  onUpdateTask: (patch: Partial<TodoTask>) => void;
  onToggleComplete: () => void;
  onToggleImportant: () => void;
  onToggleMyDay: () => void;
  onDeleteTask: () => void;
  onAddStep: (title: string) => void;
  onToggleStep: (stepId: string) => void;
  onUpdateStep: (stepId: string, title: string) => void;
  onDeleteStep: (stepId: string) => void;
  onReorderSteps: (draggedStepId: string, targetStepId: string) => void;
  onPromoteStep: (stepId: string) => void;
  onStepContextMenu?: (e: React.MouseEvent, step: ChecklistItem) => void;
  allTags?: TagSummary[];
  /** settings.showProgress — hide the whole progress card when false. */
  showProgress?: boolean;
aiEnabled?: boolean;
  onAddAttachment: (att: TaskAttachment) => void;
  onApplyAttachmentUpload?: (added: TaskAttachment[], updatedExisting?: TaskAttachment[]) => void;
  onRemoveAttachment: (att: TaskAttachment) => void;
  onPreviewAttachment: (att: TaskAttachment) => void;
  onExpandNote?: (rect?: { x: number; y: number; width: number; height: number }) => void;
  /** 依赖关系相关。 */
  allTasks?: TodoTask[];
  onAddDependency?: (taskId: string, predecessorId: string) => void;
  onRemoveDependency?: (taskId: string, predecessorId: string) => void;
  onSelectTask?: (taskId: string) => void;
  onOpenGraph?: () => void;
  /** 打开「任务快照」（任务级快照）。 */
  onOpenTaskHistory?: () => void;
  taskAgentConversation?: AgentConversation | null;
  agentSending?: boolean;
  agentProgress?: string;
  agentError?: string | null;
  onSendTaskAgentMessage?: (message: string) => void;
  onConfirmTaskAgentActions?: (
    conversationId: string,
    messageId: string,
    decision: 'confirm' | 'cancel',
    actionIds?: string[]
  ) => void;
  onOpenFloatingAgent?: (conversationId?: string | null) => void;
}

export const TaskDetailPanel: React.FC<TaskDetailPanelProps> = ({
  task,
  list,
  darkMode,
  accentColor,
  onClose,
  onUpdateTask,
  onToggleComplete,
  onToggleImportant,
  onToggleMyDay,
  onDeleteTask,
  onAddStep,
  onToggleStep,
  onUpdateStep,
  onDeleteStep,
  onReorderSteps,
  onPromoteStep,
  onStepContextMenu,
  allTags,
  aiEnabled = true,
  showProgress = true,
  onAddAttachment,
  onApplyAttachmentUpload,
  onRemoveAttachment,
  onPreviewAttachment,
  onExpandNote,
  onOpenTaskHistory,
  allTasks,
  onAddDependency,
  onRemoveDependency,
  onSelectTask,
  onOpenGraph,
  taskAgentConversation,
  agentSending = false,
  agentProgress = '',
  agentError = null,
  onSendTaskAgentMessage,
  onConfirmTaskAgentActions,
  onOpenFloatingAgent,
}) => {
  const [newStep, setNewStep] = useState('');
  const [taskAgentInput, setTaskAgentInput] = useState('');
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [aiMenuUp, setAiMenuUp] = useState(false);
  const [aiExpanded, setAiExpanded] = useState(false);
  const [openMenu, setOpenMenu] = useState<
    'reminder' | 'due' | 'repeat' | 'category' | 'progress' | null
  >(null);
  const [newTagInput, setNewTagInput] = useState('');
  const [polishing, setPolishing] = useState<'title' | 'note' | null>(null);
  // Shared, task-scoped undo history: survives task switches and editor remounts,
  // and can only ever restore the text of the task it was recorded for.
  const polishUndo = useSyncExternalStore(subscribePolishUndo, getPolishUndoSnapshot);
  const taskProgress = normalizeProgress(task.progress);
  const currentUndo = polishUndo[task.id];
  const [relatedOpen, setRelatedOpen] = useState(true);
  const [stepDropActive, setStepDropActive] = useState(false);
  const relatedTasks = (allTasks || []).length
    ? [...(task.dependsOn || [])
        .map((id) => (allTasks || []).find((t) => t.id === id))
        .filter(Boolean)
        .map((t) => ({ ...(t as TodoTask), __successor: false }))]
        .concat(
          (allTasks || [])
            .filter((t) => (t.dependsOn || []).includes(task.id))
            .map((t) => ({ ...t, __successor: true }))
        )
    : [];
  const blockedLabel = (allTasks || []).length
    ? blockReason(task, indexTasks(allTasks || []))
    : '';
  const titleUndo = useFieldUndo(task.title, (next) => onUpdateTask({ title: next }));
  // 子任务标题的多步撤回：每个 step 各自一条历史（Ctrl+Z / Ctrl+Shift+Z）。
  const stepUndoRef = useRef<Map<string, { stack: string[]; redo: string[]; last: number }>>(new Map());
  const stepHistory = (id: string) => {
    let entry = stepUndoRef.current.get(id);
    if (!entry) {
      entry = { stack: [], redo: [], last: 0 };
      stepUndoRef.current.set(id, entry);
    }
    return entry;
  };
  const applyStepEdit = (id: string, prev: string, next: string) => {
    const entry = stepHistory(id);
    const now = Date.now();
    if (now - entry.last > 800 && next !== prev) {
      entry.stack.push(prev);
      if (entry.stack.length > 20) entry.stack.shift();
      entry.redo = [];
    }
    entry.last = now;
    onUpdateStep(id, next);
  };
  const stepUndoKey = (id: string, current: string, e: React.KeyboardEvent): boolean => {
    if (!(e.ctrlKey || e.metaKey)) return false;
    const key = e.key.toLowerCase();
    const entry = stepHistory(id);
    if (key === 'z' && !e.shiftKey) {
      const prev = entry.stack.pop();
      if (prev === undefined) return false;
      entry.redo.push(current);
      e.preventDefault();
      onUpdateStep(id, prev);
      return true;
    }
    if ((key === 'z' && e.shiftKey) || key === 'y') {
      const next = entry.redo.pop();
      if (next === undefined) return false;
      entry.stack.push(current);
      e.preventDefault();
      onUpdateStep(id, next);
      return true;
    }
    return false;
  };
  const noteUndo = useFieldUndo(task.body, (next) => onUpdateTask({ body: next }));
  const [datePickerKind, setDatePickerKind] = useState<{
    kind: 'due' | 'reminder';
    anchor: { x: number; y: number };
  } | null>(null);
  const [stepMenuId, setStepMenuId] = useState<string | null>(null);
  const [customInterval, setCustomInterval] = useState<number>(2);
  const [customUnit, setCustomUnit] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [uploading, setUploading] = useState(false);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);  const fileDragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const titleTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const taskAttachmentsRef = useRef<TaskAttachment[]>(task.attachments || []);
  const uploadQueueRef = useRef<Promise<void>>(Promise.resolve());
  const aiMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const newTagInputRef = useRef<HTMLInputElement | null>(null);
  const aiCardRef = useRef<HTMLDivElement | null>(null);
  const aiInputRef = useRef<HTMLInputElement | null>(null);
  const aiMessagesRef = useRef<HTMLDivElement | null>(null);
  const noteLinks = extractUrls(task.body);

  // Tags are hashtags inside the title (Microsoft To Do style).
  const titleTags = extractTags(task.title);
  const toggleTag = (tag: string) => {
    if (hasTag(task.title, tag)) {
      onUpdateTask({ title: removeTagFromTitle(task.title, tag) });
    } else {
      onUpdateTask({ title: addTagToTitle(task.title, tag) });
    }
  };
  const commitNewTag = () => {
    const tag = normalizeTag(newTagInput);
    if (!tag) return;
    onUpdateTask({ title: addTagToTitle(task.title, tag) });
    setNewTagInput('');
  };

  // `#` autocomplete + typo suggestion for the title.
  // Exclude tags that are already in the title: editing saves immediately, so the tag being typed
  // would otherwise look "known" and never be flagged as a typo.
  const tagsForTitle = useMemo(
    () =>
      (allTags ?? []).filter(
        (t) => !titleTags.some((x) => x.toLowerCase() === t.tag.toLowerCase())
      ),
    [allTags, task.title]
  );
  const tagAssist = useTagAssist({
    value: task.title,
    tags: tagsForTitle,
    onChange: (title) => onUpdateTask({ title }),
    inputRef: titleTextareaRef,
    aiEnabled,
    aiContext: { title: task.title, body: task.body, listName: list?.displayName },
  });

  // Typo suggestion for the "new tag" input.
  const newTagAssist = useTagAssist({
    value: newTagInput,
    tags: allTags ?? [],
    onChange: (next) => setNewTagInput(next),
    inputRef: newTagInputRef,
    treatAsTagInput: true,
    aiEnabled: aiEnabled && openMenu === 'category',
    aiAlways: true,
    aiContext: { title: task.title, body: task.body, listName: list?.displayName },
  });

  // `#` suggestions for the note editor.
  const noteAssist = useTagAssist({
    value: task.body,
    tags: allTags ?? [],
    onChange: (body) => onUpdateTask({ body }),
    inputRef: noteTextareaRef,
    aiEnabled,
    aiContext: { title: task.title, body: task.body, listName: list?.displayName },
  });

  // Warm the AI tag-suggestion cache when a task opens, so the first `#` is instant.
  useEffect(() => {
    if (!aiEnabled) return;
    const timer = window.setTimeout(() => {
      prefetchTagSuggestions(
        { title: task.title, body: task.body, listName: list?.displayName },
        allTags ?? []
      );
    }, 800);
    return () => window.clearTimeout(timer);
  }, [aiEnabled, task.id, task.title, task.body, list?.displayName, allTags]);

  // AI polish for the title / note, with a per-task one-level undo.
  const runPolish = async (kind: 'title' | 'note') => {
    const source = kind === 'title' ? task.title : task.body;
    const ownerId = task.id;
    if (!source.trim() || polishing) return;
    setPolishing(kind);
    const polished = await polishText(source, kind);
    setPolishing(null);
    if (!polished || polished === source) return;
    rememberPolishUndo(ownerId, kind, source);
    if (kind === 'title') {
      onUpdateTask({ title: polished });
    } else {
      onUpdateTask({ body: polished });
    }
  };
  const undoTitlePolish = () => {
    const original = polishUndo[task.id]?.title;
    if (original == null) return;
    onUpdateTask({ title: original });
    forgetPolishUndo(task.id, 'title');
  };
  const undoNotePolish = () => {
    const original = polishUndo[task.id]?.note;
    if (original == null) return;
    onUpdateTask({ body: original });
    forgetPolishUndo(task.id, 'note');
  };

  useEffect(() => {
    const el = titleTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(180, Math.max(44, el.scrollHeight))}px`;
  }, [task.id, task.title]);

  // Scroll the detail body just enough to keep the whole input row (not just the input) visible.
  const keepAiInputVisible = useCallback(() => {
    const body = aiCardRef.current?.parentElement;
    const row = aiInputRef.current?.parentElement;
    if (!body || !row) return;
    const bodyRect = body.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const overflow = rowRect.bottom - (bodyRect.bottom - 8);
    if (overflow > 0) body.scrollTop += overflow;
  }, []);

  // AI card: collapse when clicking outside it or pressing Esc (draft text is kept).
  useEffect(() => {
    if (!aiExpanded) return;
    const onPointerDown = (e: MouseEvent) => {
      if (aiCardRef.current && !aiCardRef.current.contains(e.target as Node)) {
        setAiExpanded(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        setAiExpanded(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [aiExpanded]);

  // Collapse the AI card when switching to another task.
  useEffect(() => {
    setAiExpanded(false);
    setPolishing(null);
    setStepMenuId(null);
  }, [task.id]);

  // Keep the input row visible through the whole expand animation (and after it).
  useEffect(() => {
    if (!aiExpanded) return;
    let raf = 0;
    const start = performance.now();
    const tick = () => {
      keepAiInputVisible();
      if (performance.now() - start < 420) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [aiExpanded, keepAiInputVisible]);

  // Keep the input visible while a long/streaming reply grows the card.
  useEffect(() => {
    if (!aiExpanded) return;
    const card = aiCardRef.current;
    if (!card || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => keepAiInputVisible());
    observer.observe(card);
    return () => observer.disconnect();
  }, [aiExpanded, keepAiInputVisible]);

  // Auto-scroll the message list to the newest content while expanded.
  const aiMessages = taskAgentConversation?.messages ?? [];
  const lastAiMessage = aiMessages[aiMessages.length - 1];
  useEffect(() => {
    if (!aiExpanded) return;
    const list = aiMessagesRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [aiExpanded, aiMessages.length, lastAiMessage?.content.length]);

  useEffect(() => {
    taskAttachmentsRef.current = task.attachments || [];
  }, [task.id, task.attachments]);

  useEffect(() => {
    fileDragDepthRef.current = 0;
    setIsFileDragOver(false);
    setUploadNotice(null);
  }, [task.id]);

  useEffect(() => {
    const resetDrag = () => {
      fileDragDepthRef.current = 0;
      setIsFileDragOver(false);
    };
    window.addEventListener('drop', resetDrag);
    window.addEventListener('dragend', resetDrag);
    return () => {
      window.removeEventListener('drop', resetDrag);
      window.removeEventListener('dragend', resetDrag);
    };
  }, []);

  const isCompleted = task.status === 'completed';
  const isImportant = task.importance === 'high';
  const isInMyDay = task.myDayDate === getTodayStr();
  const dueInfo = formatDueDateLabel(task.dueDate);
  const reminderInfo = formatReminderLabel(task.reminderDateTime);
  const recurrenceLabel = formatRecurrenceLabel(task.recurrence);

  const cardCls = `rounded-[4px] border transition-[background-color,border-color,box-shadow] duration-200 ease-out ${
    darkMode
      ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
      : 'bg-white border-[#edebe9] text-[#323130] shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
  }`;

  const rowBtnCls = `w-full flex items-center justify-between px-3.5 py-2.5 text-[13px] text-left cursor-pointer transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.99] ${
    darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#faf9f8]'
  }`;

  const handleStepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStep.trim()) return;
    onAddStep(newStep.trim());
    setNewStep('');
  };

  const handleFileUpload = (files: FileList | File[] | null) => {
    const fileList = files ? Array.from(files) : [];
    if (fileList.length === 0) return;

    const targetTaskId = task.id;
    const targetTaskTitle = task.title || '未命名任务';

    const runBatch = async () => {
      setUploading(true);
      setUploadNotice(null);
      try {
        const currentExisting = taskAttachmentsRef.current;
        const formData = new FormData();
        formData.append('taskId', targetTaskId);
        formData.append('taskTitle', targetTaskTitle);
        formData.append('existingAttachments', JSON.stringify(currentExisting));
        for (const file of fileList) {
          formData.append('files', file);
        }
        const res = await fetch('/api/attachments', {
          method: 'POST',
          body: formData,
        });
        if (res.ok) {
          const data = (await res.json()) as TaskAttachment & {
            added?: TaskAttachment[];
            updatedExisting?: TaskAttachment[];
          };
          const added = Array.isArray(data.added) && data.added.length > 0 ? data.added : [data];
          const nextBase =
            data.updatedExisting && data.updatedExisting.length > 0
              ? data.updatedExisting
              : currentExisting;
          taskAttachmentsRef.current = [...nextBase, ...added];

          if (onApplyAttachmentUpload) {
            onApplyAttachmentUpload(added, data.updatedExisting);
          } else {
            for (const att of added) onAddAttachment(att);
          }
        } else {
          // Fallback: store small data URL locally in browser if server offline
          for (const file of fileList) {
            const reader = new FileReader();
            reader.onload = () => {
              onAddAttachment({
                id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                name: file.name,
                storedName: '',
                size: file.size,
                mimeType: file.type || 'application/octet-stream',
                url: typeof reader.result === 'string' ? reader.result : '',
                createdAt: new Date().toISOString(),
              });
            };
            reader.readAsDataURL(file);
          }
        }
      } catch {
        setUploadNotice('部分文件上传失败，请重试');
      } finally {
        setUploading(false);
      }
    };

    uploadQueueRef.current = uploadQueueRef.current.then(runBatch, runBatch);
  };

  const hasDraggedFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types || []).includes('Files');

  const handleAttachmentDragEnter = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    fileDragDepthRef.current += 1;
    setIsFileDragOver(true);
  };

  const handleAttachmentDragOver = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isFileDragOver) setIsFileDragOver(true);
  };

  const handleAttachmentDragLeave = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (fileDragDepthRef.current === 0) {
      setIsFileDragOver(false);
    }
  };

  /** Open (and create if needed) this task's own attachment folder. */
  const openAttachmentsFolder = async () => {
    try {
      const res = await fetch(`/api/v1/tasks/${encodeURIComponent(task.id)}/attachments/folder`, {
        method: 'POST',
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setUploadNotice(data?.error || '打开附件文件夹失败');
        window.setTimeout(() => setUploadNotice(null), 3200);
      }
    } catch {
      setUploadNotice('打开附件文件夹失败');
      window.setTimeout(() => setUploadNotice(null), 3200);
    }
  };

  const handleAttachmentDrop = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    fileDragDepthRef.current = 0;
    setIsFileDragOver(false);

    const droppedFiles: File[] = [];
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      for (const item of Array.from(e.dataTransfer.items)) {
        if (item.kind !== 'file') continue;
        const entry = item.webkitGetAsEntry?.();
        if (entry?.isDirectory) continue;
        const file = item.getAsFile();
        if (file) droppedFiles.push(file);
      }
    } else if (e.dataTransfer.files) {
      droppedFiles.push(...Array.from(e.dataTransfer.files));
    }

    if (droppedFiles.length === 0) {
      setUploadNotice('暂不支持直接拖入文件夹，请拖拽具体文件');
      window.setTimeout(() => setUploadNotice(null), 3000);
      return;
    }

    handleFileUpload(droppedFiles);
  };

  const setQuickReminder = (hoursOffsetFromNow?: number, fixedTime?: { dayOffset: number; hour: number }) => {
    const dt = new Date();
    if (hoursOffsetFromNow !== undefined) {
      dt.setHours(dt.getHours() + hoursOffsetFromNow, 0, 0, 0);
    } else if (fixedTime) {
      dt.setDate(dt.getDate() + fixedTime.dayOffset);
      dt.setHours(fixedTime.hour, 0, 0, 0);
    }
    const localIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}:${String(
      dt.getMinutes()
    ).padStart(2, '0')}`;
    onUpdateTask({ reminderDateTime: localIso });
    setOpenMenu(null);
  };

  const setRepeat = (rec: RecurrencePattern | null) => {
    onUpdateTask({
      recurrence: rec,
      dueDate: rec && !task.dueDate ? getTodayStr() : task.dueDate,
    });
    setOpenMenu(null);
  };

  return (
    <aside
      onClick={() => setStepMenuId(null)}
      className={`w-[360px] max-w-[92vw] h-full shrink-0 flex flex-col border-l z-20 ${
        darkMode
          ? 'bg-[#201f1e] border-[#323130] text-[#f3f2f1]'
          : 'bg-[#faf9f8] border-[#edebe9] text-[#323130]'
      }`}
    >
      {/* Top Bar with Close Button */}
      <div
        className={`h-10 px-4 flex items-center justify-between shrink-0 ${
          darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
        }`}
      >
        <span className="text-[12px] font-medium truncate">
          {list ? `${list.emoji ? `${list.emoji} ` : ''}${list.displayName}` : '任务详情'}
        </span>
        <button
          type="button"
          onClick={onClose}
          title="关闭任务详情 (Esc)"
          aria-label="关闭任务详情"
          className={`p-1.5 -mr-1.5 rounded-[4px] transition-colors cursor-pointer ${
            darkMode
              ? 'text-[#a19f9d] hover:bg-[#323130] hover:text-white'
              : 'text-[#605e5c] hover:bg-[#edebe9] hover:text-[#323130]'
          }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {datePickerKind && (
        <DatePickerPopover
          anchor={datePickerKind.anchor}
          initialDate={
            datePickerKind.kind === 'due'
              ? task.dueDate
              : task.reminderDateTime
              ? task.reminderDateTime.slice(0, 10)
              : null
          }
          initialTime={
            datePickerKind.kind === 'reminder' && task.reminderDateTime
              ? task.reminderDateTime.slice(11, 16)
              : '09:00'
          }
          withTime={datePickerKind.kind === 'reminder'}
          accentColor={accentColor}
          darkMode={darkMode}
          onCancel={() => setDatePickerKind(null)}
          onSave={(date, time) => {
            if (datePickerKind.kind === 'due') {
              onUpdateTask({ dueDate: date });
            } else if (date) {
              onUpdateTask({ reminderDateTime: `${date}T${time || '09:00'}` });
            }
            setDatePickerKind(null);
          }}
        />
      )}

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-1 space-y-2.5">
        {/* Title & Steps Card */}
        <div className={`${cardCls} p-3`}>
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onToggleComplete}
              className={`mt-1 w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110 active:scale-95 ${
                isCompleted
                  ? 'border-transparent text-white animate-ring-pop'
                  : darkMode
                  ? 'border-[#8a8886] hover:border-white text-transparent hover:text-[#8a8886]'
                  : 'border-[#605e5c] hover:border-[#2564cf] text-transparent hover:text-[#2564cf]'
              }`}
              style={isCompleted ? { backgroundColor: accentColor } : undefined}
            >
              <Check className={`w-3 h-3 stroke-[2.7] ${isCompleted ? 'animate-check-pop' : ''}`} />
            </button>

            <div className="flex-1 min-w-0 relative">
              <textarea
                ref={titleTextareaRef}
                rows={2}
                value={task.title}
                onChange={(e) => {
                  titleUndo.apply(e.target.value);
                  window.requestAnimationFrame(() => tagAssist.syncToken());
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (titleUndo.onKeyDown(e)) return;
                  tagAssist.onKeyDown(e);
                  if (e.defaultPrevented) return;
                  if (e.key === 'Enter') {
                    if (e.altKey || e.ctrlKey) {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const start = el.selectionStart ?? task.title.length;
                      const end = el.selectionEnd ?? task.title.length;
                      const nextTitle = `${task.title.slice(0, start)}\n${task.title.slice(end)}`;
                      onUpdateTask({ title: nextTitle });
                      window.requestAnimationFrame(() => {
                        el.selectionStart = start + 1;
                        el.selectionEnd = start + 1;
                      });
                    } else {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }
                }}
                onSelect={() => tagAssist.syncToken()}
                onClick={() => tagAssist.syncToken()}
                onBlur={() => tagAssist.close()}
                title="Enter 确定完成编辑，Alt+Enter 或 Ctrl+Enter 换行"
                className={`w-full resize-none bg-transparent text-[15px] font-semibold outline-none leading-snug ${
                  isCompleted ? 'line-through text-[#8a8886]' : ''
                }`}
              />
              {tagAssist.token && (
                <TagSuggestList
                  items={tagAssist.items}
                  activeIndex={tagAssist.activeIndex}
                  darkMode={darkMode}
                  accentColor={accentColor}
                  onPick={tagAssist.applyTag}
                  aiTags={tagAssist.aiItems}
                  aiLoading={tagAssist.aiLoading}
                  onRefreshAi={tagAssist.refreshAi}
                />
              )}
              {tagAssist.correction && (
                <TagCorrectionBubble
                  original={tagAssist.correction.original}
                  suggestion={tagAssist.correction.suggestion}
                  darkMode={darkMode}
                  accentColor={accentColor}
                  onApply={tagAssist.applyCorrection}
                  onDismiss={tagAssist.dismissCorrection}
                  className="mt-1.5"
                />
              )}
            </div>

            <button
              type="button"
              onClick={onToggleImportant}
              className="mt-0.5 p-1 rounded cursor-pointer transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-115 active:scale-90"
              style={isImportant ? { color: accentColor } : undefined}
            >
              <Star
                className={`w-[18px] h-[18px] ${
                  isImportant ? 'fill-current animate-check-pop' : 'text-[#8a8886]'
                }`}
              />
            </button>

            {onOpenGraph && (
              <button
                type="button"
                onClick={onOpenGraph}
                title={`关系图（${(task.dependsOn || []).length} 个前置）`}
                aria-label="关系图"
                className="mt-0.5 p-1 rounded text-[#8a8886] hover:text-[#2564cf] hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] transition-colors cursor-pointer"
              >
                <Share2 className="w-[17px] h-[17px]" />
              </button>
            )}

            {aiEnabled && (
              <button
                type="button"
                onClick={() => runPolish('title')}
                disabled={polishing !== null || !task.title.trim()}
                title="AI 润色标题"
                className="mt-0.5 p-1 rounded text-[#8a8886] hover:text-[#2564cf] dark:hover:text-[#78a5f2] disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                {polishing === 'title' ? (
                  <Loader2 className="w-[18px] h-[18px] animate-spin" />
                ) : (
                  <Sparkles className="w-[18px] h-[18px]" />
                )}
              </button>
            )}
            {currentUndo?.title != null && (
              <button
                type="button"
                onClick={undoTitlePolish}
                title="撤销润色，恢复原文"
                className="mt-0.5 p-1 rounded text-[#8a8886] hover:text-[#323130] dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-[18px] h-[18px]" />
              </button>
            )}
          </div>

          {/* Steps：把任务拖进来 = 自动加为关联任务（作为本任务的后续） */}
          <div
            className={`mt-3 space-y-1 rounded-md transition-colors min-h-[44px] ${
              stepDropActive ? 'bg-[#2564cf]/8 ring-1 ring-[#2564cf]/40' : ''
            }`}
            onDragOver={(e) => {
              if (!onAddDependency) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'link';
              setStepDropActive(true);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node)) return;
              setStepDropActive(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setStepDropActive(false);
              if (!onAddDependency) return;
              const draggedId =
                e.dataTransfer.getData('text/task-id') || e.dataTransfer.getData('text/plain');
              if (!draggedId || draggedId === task.id) return;
              onAddDependency(draggedId, task.id);
            }}
          >
            {task.checklistItems.map((step) => (
              <div
                key={step.id}
                draggable
                onDragStart={(e) => {
                  e.stopPropagation();
                  e.dataTransfer.setData('text/step-id', step.id);
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const draggedId = e.dataTransfer.getData('text/step-id');
                  if (draggedId && draggedId !== step.id) {
                    onReorderSteps(draggedId, step.id);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setStepMenuId(null);
                  onStepContextMenu?.(e, step);
                }}
                className={`group relative flex items-start gap-2 py-1.5 px-1 rounded animate-task-enter transition-colors duration-150 ${
                  darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                }`}
              >
                <GripVertical className="mt-0.5 w-3.5 h-3.5 text-[#8a8886] opacity-0 group-hover:opacity-70 transition-opacity duration-150 cursor-grab shrink-0" />
                <button
                  type="button"
                  onClick={() => onToggleStep(step.id)}
                  className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110 active:scale-95 ${
                    step.isChecked
                      ? 'border-transparent text-white'
                      : 'border-[#8a8886] text-transparent'
                  }`}
                  style={step.isChecked ? { backgroundColor: accentColor } : undefined}
                >
                  <Check className={`w-2.5 h-2.5 stroke-[2.8] ${step.isChecked ? 'animate-check-pop' : ''}`} />
                </button>
                <textarea
                  data-step-input={step.id}
                  rows={1}
                  value={step.displayName}
                  ref={(el) => {
                    if (el) autoResizeStepTextarea(el);
                  }}
                  onChange={(e) => {
                    applyStepEdit(step.id, step.displayName, e.target.value);
                    autoResizeStepTextarea(e.currentTarget);
                  }}
                  onKeyDown={(e) => {
                    if (stepUndoKey(step.id, step.displayName, e)) return;
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  className={`flex-1 min-w-0 resize-none bg-transparent text-[13px] leading-snug outline-none break-words whitespace-pre-wrap overflow-hidden ${
                    step.isChecked ? 'line-through text-[#8a8886]' : ''
                  }`}
                />                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setStepMenuId(stepMenuId === step.id ? null : step.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/10 text-[#8a8886] cursor-pointer transition-all duration-150 active:scale-90"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>

                {stepMenuId === step.id && (
                  <div
                    className={`absolute right-1 top-8 z-30 w-40 rounded shadow-lg border py-1 text-[12px] animate-menu-in ${
                      darkMode
                        ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                        : 'bg-white border-[#edebe9] text-[#323130]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onPromoteStep(step.id);
                        setStepMenuId(null);
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 text-left cursor-pointer ${
                        darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                      }`}
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      提升为任务
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteStep(step.id);
                        setStepMenuId(null);
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-[#d13438] cursor-pointer ${
                        darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      删除步骤
                    </button>
                  </div>
                )}
              </div>
            ))}

            {relatedTasks.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setRelatedOpen((v) => !v)}
                  className={`w-full flex items-center gap-1.5 px-1 py-1 text-[11.5px] text-[#8a8886] cursor-pointer ${
                    darkMode ? 'hover:text-[#f3f2f1]' : 'hover:text-[#323130]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>关联任务（{relatedTasks.length}）</span>
                  {blockedLabel && <span className="text-amber-600 dark:text-amber-400">{blockedLabel}</span>}
                  <span className="ml-auto">{relatedOpen ? '收起' : '展开'}</span>
                </button>
                {relatedOpen && (
                  <div className="space-y-0.5 pl-1">
                    {relatedTasks.map((rel) => (
                      <div key={rel.id} className="flex items-center gap-2 py-0.5">
                        <span
                          className={`w-3 h-3 rounded-sm border shrink-0 flex items-center justify-center ${
                            rel.status === 'completed' ? 'bg-[#107c10] border-[#107c10]' : 'border-[#a19f9d]'
                          }`}
                        >
                          {rel.status === 'completed' && <Check className="w-2 h-2 text-white" />}
                        </span>
                        <button
                          type="button"
                          onClick={() => (rel.__successor ? undefined : onSelectTask?.(rel.id))}
                          className={`flex-1 min-w-0 text-left text-[12.5px] truncate cursor-pointer ${
                            rel.status === 'completed' ? 'line-through text-[#8a8886]' : ''
                          }`}
                          title={rel.__successor ? '后续任务' : '点击跳转并定位到该任务'}
                        >
                          {rel.title || '(无标题)'}
                        </button>
                        <button
                          type="button"
                          title={rel.__successor ? '点击改为前置' : '点击改为后续'}
                          onClick={() => {
                            if (!onAddDependency || !onRemoveDependency) return;
                            if (rel.__successor) {
                              onRemoveDependency(rel.id, task.id);
                              onAddDependency(task.id, rel.id);
                            } else {
                              onRemoveDependency(task.id, rel.id);
                              onAddDependency(rel.id, task.id);
                            }
                          }}
                          className={
                            rel.__successor
                              ? 'shrink-0 px-1.5 py-0.5 rounded text-[10.5px] cursor-pointer bg-[#2564cf]/12 text-[#2564cf] dark:text-[#78a5f2]'
                              : 'shrink-0 px-1.5 py-0.5 rounded text-[10.5px] cursor-pointer bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          }
                        >
                          {rel.__successor ? '后续' : '前置'}
                        </button>
                        <button
                          type="button"
                          title="清除这条关联"
                          onClick={() => {
                            if (!onRemoveDependency) return;
                            if (rel.__successor) onRemoveDependency(rel.id, task.id);
                            else onRemoveDependency(task.id, rel.id);
                          }}
                          className="shrink-0 p-0.5 rounded text-[#8a8886] hover:text-[#d13438] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Add Step Input */}
            {stepDropActive && (
              <div className="px-1 pb-1 text-[11px] text-[#2564cf]">松开：把它加为后续任务</div>
            )}
            <form onSubmit={handleStepSubmit} className="flex items-center gap-2.5 pt-1 px-1">
              <Plus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <input
                type="text"
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                placeholder={task.checklistItems.length > 0 ? '下一步' : '添加步骤'}
                className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#2564cf] dark:placeholder:text-[#78a5f2]"
              />
            </form>
          </div>
        </div>

        {/* Add to My Day */}
        <div className={cardCls}>
          <button type="button" onClick={onToggleMyDay} className={rowBtnCls}>
            <span
              className="flex items-center gap-3"
              style={isInMyDay ? { color: accentColor, fontWeight: 500 } : undefined}
            >
              <Sun className="w-4 h-4" />
              {isInMyDay ? '已添加到“我的一天”' : '添加到“我的一天”'}
            </span>
            {isInMyDay && (
              <X className="w-3.5 h-3.5 text-[#8a8886] hover:text-[#d13438]" />
            )}
          </button>
        </div>

        {/* Reminder / Due Date / Repeat */}
        <div className={`${cardCls} divide-y ${darkMode ? 'divide-[#3b3a39]' : 'divide-[#edebe9]'}`}>
          {/* Reminder */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'reminder' ? null : 'reminder')}
              className={rowBtnCls}
            >
              <span
                className={`flex items-center gap-3 ${
                  reminderInfo.isPast ? 'text-[#d13438]' : ''
                }`}
                style={
                  task.reminderDateTime && !reminderInfo.isPast
                    ? { color: accentColor, fontWeight: 500 }
                    : undefined
                }
              >
                <Bell className="w-4 h-4" />
                {task.reminderDateTime ? `在 ${reminderInfo.label} 时提醒我` : '提醒我'}
              </span>
              {task.reminderDateTime && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTask({ reminderDateTime: null });
                  }}
                  className="p-0.5 rounded hover:bg-black/10 text-[#8a8886]"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              )}
            </button>

            {openMenu === 'reminder' && (
              <div
                className={`p-2 border-t space-y-1 text-[12px] animate-menu-in ${
                  darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#edebe9]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setQuickReminder(3)}
                  className={rowBtnCls}
                >
                  <span>今天晚些时候</span>
                  <span className="text-[#8a8886]">3小时后</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickReminder(undefined, { dayOffset: 1, hour: 9 })}
                  className={rowBtnCls}
                >
                  <span>明天</span>
                  <span className="text-[#8a8886]">09:00</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickReminder(undefined, { dayOffset: 7, hour: 9 })}
                  className={rowBtnCls}
                >
                  <span>下周</span>
                  <span className="text-[#8a8886]">09:00</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    setOpenMenu(null);
                    setDatePickerKind({ kind: 'reminder', anchor: { x: e.clientX, y: e.clientY } });
                  }}
                  className={rowBtnCls}
                >
                  <span className="flex items-center gap-3">
                    <CalendarClock className="w-4 h-4" />
                    <span>选择日期和时间</span>
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Due Date */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'due' ? null : 'due')}
              className={rowBtnCls}
            >
              <span
                className={`flex items-center gap-3 ${
                  dueInfo.isOverdue ? 'text-[#d13438] font-medium' : ''
                }`}
                style={
                  task.dueDate && !dueInfo.isOverdue
                    ? { color: accentColor, fontWeight: 500 }
                    : undefined
                }
              >
                <Calendar className="w-4 h-4" />
                {task.dueDate ? `${dueInfo.label}到期` : '添加截止日期'}
              </span>
              {task.dueDate && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTask({ dueDate: null });
                  }}
                  className="p-0.5 rounded hover:bg-black/10 text-[#8a8886]"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              )}
            </button>

            {openMenu === 'due' && (
              <div
                className={`p-1.5 border-t animate-menu-in ${
                  darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#edebe9]'
                }`}
              >
                <DueDateOptions
                  darkMode={darkMode}
                  onPick={(date) => {
                    onUpdateTask({ dueDate: date });
                    setOpenMenu(null);
                  }}
                  onOpenCalendar={(e) => {
                    setOpenMenu(null);
                    setDatePickerKind({ kind: 'due', anchor: { x: e.clientX, y: e.clientY } });
                  }}
                />
              </div>
            )}
          </div>

          {/* Repeat */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'repeat' ? null : 'repeat')}
              className={rowBtnCls}
            >
              <span
                className="flex items-center gap-3"
                style={task.recurrence ? { color: accentColor, fontWeight: 500 } : undefined}
              >
                <Repeat className="w-4 h-4" />
                {task.recurrence ? `重复：${recurrenceLabel}` : '重复'}
              </span>
              {task.recurrence && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTask({ recurrence: null });
                  }}
                  className="p-0.5 rounded hover:bg-black/10 text-[#8a8886]"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              )}
            </button>

            {openMenu === 'repeat' && (
              <div
                className={`p-2 border-t space-y-1 text-[12px] animate-menu-in ${
                  darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#edebe9]'
                }`}
              >
                {[
                  { label: '每天', pattern: { type: 'daily' as const, interval: 1 } },
                  { label: '工作日', pattern: { type: 'weekdays' as const, interval: 1 } },
                  { label: '每周', pattern: { type: 'weekly' as const, interval: 1 } },
                  { label: '每月', pattern: { type: 'monthly' as const, interval: 1 } },
                  { label: '每年', pattern: { type: 'yearly' as const, interval: 1 } },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setRepeat(opt.pattern)}
                    className={rowBtnCls}
                  >
                    <span>{opt.label}</span>
                    {task.recurrence?.type === opt.pattern.type && (task.recurrence.interval || 1) === 1 && (
                      <Check className="w-3.5 h-3.5" style={{ color: accentColor }} />
                    )}
                  </button>
                ))}

                {/* Custom Recurrence Interval */}
                <div className="pt-1.5 mt-1 border-t border-[#edebe9] dark:border-[#3b3a39] px-2 space-y-1.5">
                  <div className="text-[11px] text-[#8a8886] font-medium">自定义重复间隔</div>
                  <div className="flex items-center gap-1.5">
                    <span>每</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={customInterval}
                      onChange={(e) => setCustomInterval(Math.max(1, Number(e.target.value) || 1))}
                      className={`w-14 px-1.5 py-1 rounded border text-[12px] text-center ${
                        darkMode ? 'bg-[#323130] border-[#605e5c]' : 'bg-white border-[#c8c6c4]'
                      }`}
                    />
                    <select
                      value={customUnit}
                      onChange={(e) =>
                        setCustomUnit(e.target.value as 'daily' | 'weekly' | 'monthly' | 'yearly')
                      }
                      className={`flex-1 px-1.5 py-1 rounded border text-[12px] ${
                        darkMode ? 'bg-[#323130] border-[#605e5c]' : 'bg-white border-[#c8c6c4]'
                      }`}
                    >
                      <option value="daily">天</option>
                      <option value="weekly">周</option>
                      <option value="monthly">个月</option>
                      <option value="yearly">年</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setRepeat({ type: customUnit, interval: customInterval })}
                      className="px-2 py-1 rounded text-white text-[11px] cursor-pointer"
                      style={{ backgroundColor: accentColor }}
                    >
                      应用
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Progress (0 / 25 / 50 / 75 / 100) */}
        {showProgress && (
        <div className={cardCls}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'progress' ? null : 'progress')}
            className={rowBtnCls}
          >
            <span
              className="flex items-center gap-3"
              style={taskProgress > 0 ? { color: progressColor(taskProgress), fontWeight: 500 } : undefined}
            >
              <TrendingUp className="w-4 h-4" />
              {taskProgress > 0 ? `进度：${taskProgress}%` : '进度'}
            </span>
            {taskProgress > 0 && (
              <span className="flex items-center gap-1.5">
                <ProgressBar
                  value={taskProgress}
                  darkMode={darkMode}
                  onChange={(value) => onUpdateTask({ progress: value })}
                  className="w-[96px]"
                  height={8}
                  title="左右拖动可调整进度"
                />
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTask({ progress: 0 });
                  }}
                  title="清除进度"
                  className="p-0.5 rounded hover:bg-black/10 text-[#8a8886]"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              </span>
            )}
            {taskProgress === 0 && (
              <span className="flex items-center gap-1.5">
                <ProgressBar
                  value={0}
                  darkMode={darkMode}
                  onChange={(value) => onUpdateTask({ progress: value })}
                  className="w-[96px]"
                  height={8}
                  title="左右拖动可调整进度"
                />
              </span>
            )}
          </button>

          {openMenu === 'progress' && (
            <div
              className={`p-2 border-t animate-menu-in ${
                darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#edebe9]'
              }`}
            >
              <div className="flex items-center gap-1">
                {PROGRESS_STEPS.map((value) => {
                  const active = taskProgress === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        onUpdateTask({ progress: value });
                        setOpenMenu(null);
                      }}
                      className={`flex-1 py-1.5 rounded text-[12px] font-medium cursor-pointer transition-colors ${
                        active
                          ? 'text-white'
                          : darkMode
                          ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                          : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                      }`}
                      style={active ? { backgroundColor: progressColor(value) } : undefined}
                    >
                      {value}%
                    </button>
                  );
                })}
              </div>
              <div className="mt-2">
                <ProgressBar
                  value={taskProgress}
                  darkMode={darkMode}
                  onChange={(value) => onUpdateTask({ progress: value })}
                  className="w-full"
                  height={8}
                  title="左右拖动可调整进度"
                />
              </div>
            </div>
          )}
        </div>
        )}

        {/* Tags (#hashtags in the title) */}
        <div className={cardCls}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'category' ? null : 'category')}
            className={rowBtnCls}
          >
            <span className="flex items-center gap-3">
              <Tag className="w-4 h-4 text-[#8a8886]" />
              {titleTags.length > 0 ? '已选标签' : '选择标签'}
            </span>
            <div className="flex items-center gap-1 flex-wrap justify-end max-w-[55%]">
              {titleTags.map((tag) => (
                <span
                  key={tag}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                    darkMode ? 'bg-[#2564cf]/22 text-[#78a5f2]' : 'bg-[#2564cf]/10 text-[#2564cf]'
                  }`}
                >
                  {tag}
                </span>
              ))}
            </div>
          </button>

          {openMenu === 'category' && (
            <div
              className={`p-2 border-t space-y-1.5 animate-menu-in ${
                darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
              }`}
            >
              <div className="flex items-center gap-1.5 px-0.5">
                <input
                  ref={newTagInputRef}
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitNewTag();
                    }
                  }}
                  placeholder="输入新标签，如 退休"
                  className={`flex-1 min-w-0 px-2 py-1 rounded border text-[12px] outline-none ${
                    darkMode
                      ? 'bg-[#201f1e] border-[#484644] text-white placeholder:text-[#8a8886]'
                      : 'bg-white border-[#c8c6c4] text-[#323130] placeholder:text-[#8a8886]'
                  }`}
                />
                <button
                  type="button"
                  onClick={commitNewTag}
                  disabled={!newTagInput.trim()}
                  className="px-2.5 py-1 rounded text-[12px] text-white disabled:opacity-40 cursor-pointer disabled:cursor-default"
                  style={{ backgroundColor: accentColor }}
                >
                  添加
                </button>
              </div>
              {newTagAssist.correction && (
                <TagCorrectionBubble
                  original={newTagAssist.correction.original}
                  suggestion={newTagAssist.correction.suggestion}
                  darkMode={darkMode}
                  accentColor={accentColor}
                  onApply={newTagAssist.applyCorrection}
                  onDismiss={newTagAssist.dismissCorrection}
                />
              )}
              {aiEnabled && openMenu === 'category' && (
                <div className="flex flex-wrap items-center gap-1 px-0.5">
                  <button
                    type="button"
                    onClick={() => newTagAssist.refreshAi()}
                    disabled={newTagAssist.aiLoading}
                    title="点一下换一批 AI 标签"
                    className="text-[10.5px] flex items-center gap-1 cursor-pointer disabled:cursor-default transition-opacity hover:opacity-80"
                    style={{ color: accentColor }}
                  >
                    <Sparkles className="w-3 h-3" />
                    {newTagAssist.aiLoading ? 'AI 正在挑选…' : 'AI 建议'}
                    {!newTagAssist.aiLoading && <span className="opacity-70">换一批</span>}
                  </button>
                  {newTagAssist.aiItems.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className="px-1.5 py-0.5 rounded text-[11px] cursor-pointer"
                      style={{ color: accentColor, backgroundColor: `${accentColor}18` }}
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              )}
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                {(allTags ?? []).length === 0 && (
                  <div className="text-[12px] text-[#8a8886] px-2 py-1.5">
                    还没有标签。在任务标题里输入 #标签 就会出现在这里。
                  </div>
                )}
                {(allTags ?? []).map(({ tag, count }) => {
                  const active = hasTag(task.title, tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-[12.5px] text-left cursor-pointer transition-colors ${
                        darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                      } ${active ? 'font-medium' : ''}`}
                      style={active ? { color: accentColor } : undefined}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="truncate">{tag}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] text-[#8a8886]">{count}</span>
                        {active && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Local File Attachments (Click or Drag & Drop files to upload & preview!) */}
        <div
          onDragEnter={handleAttachmentDragEnter}
          onDragOver={handleAttachmentDragOver}
          onDragLeave={handleAttachmentDragLeave}
          onDrop={handleAttachmentDrop}
          className={`${cardCls} p-3 space-y-2 transition-all duration-150 ${
            isFileDragOver
              ? 'border-dashed ring-2 ring-offset-1'
              : ''
          }`}
          style={
            isFileDragOver
              ? {
                  borderColor: accentColor,
                  backgroundColor: darkMode ? 'rgba(120, 165, 242, 0.12)' : 'rgba(37, 100, 207, 0.08)',
                  boxShadow: `0 0 0 2px ${accentColor}33`,
                }
              : undefined
          }
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className={`flex-1 min-w-0 flex items-center gap-3 text-[13px] cursor-pointer py-0.5 transition-colors ${
                isFileDragOver
                  ? 'font-medium'
                  : darkMode
                  ? 'hover:text-white'
                  : 'hover:text-[#2564cf]'
              }`}
              style={isFileDragOver ? { color: accentColor } : undefined}
            >
              {isFileDragOver ? (
                <Upload className="w-4 h-4 shrink-0 animate-bounce" style={{ color: accentColor }} />
              ) : (
                <Paperclip className="w-4 h-4 text-[#8a8886] shrink-0" />
              )}
              <span className="truncate">
                {uploading
                  ? '正在保存到本地...'
                  : isFileDragOver
                  ? '松开鼠标即可上传附件到此任务'
                  : '添加文件'}
              </span>
            </button>
            <button
              type="button"
              onClick={openAttachmentsFolder}
              title="打开该任务的附件文件夹（放入文件会自动同步）"
              aria-label="打开附件文件夹"
              className={`p-1 rounded shrink-0 cursor-pointer transition-colors ${
                darkMode
                  ? 'text-[#a19f9d] hover:text-white hover:bg-[#3b3a39]'
                  : 'text-[#605e5c] hover:text-[#323130] hover:bg-[#f3f2f1]'
              }`}
            >
              <FolderOpen className="w-4 h-4" />
            </button>
          </div>
          {uploadNotice && (
            <div className="text-[11.5px] text-amber-600 dark:text-amber-400 px-1">
              {uploadNotice}
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFileUpload(e.target.files);
              e.target.value = '';
            }}
          />

          {task.attachments.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {task.attachments.map((att) => (
                <div
                  key={att.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-[12px] border animate-task-enter transition-colors duration-150 ${
                    darkMode
                      ? 'bg-[#201f1e] border-[#3b3a39] hover:border-[#484644]'
                      : 'bg-[#faf9f8] border-[#edebe9] hover:border-[#c8c6c4]'
                  }`}
                >
                  <div
                    onClick={() => onPreviewAttachment(att)}
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="truncate font-medium hover:underline">{att.name}</div>
                    <div className="text-[11px] text-[#8a8886]">{formatFileSize(att.size)}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreviewAttachment(att)}
                      title="预览文件"
                      className="p-1 rounded hover:bg-black/10 text-[#605e5c] dark:text-[#a19f9d] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={
                        att.storedName
                          ? `/api/attachments-file?path=${encodeURIComponent(
                              att.storedName.replace(/\\/g, '/')
                            )}`
                          : att.url
                      }
                      download={att.name}
                      title="下载"
                      className="p-1 rounded hover:bg-black/10 text-[#605e5c] dark:text-[#a19f9d]"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(att)}
                      title="移除附件"
                      className="p-1 rounded hover:bg-black/10 text-[#d13438] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notes */}
        <div className={`${cardCls} p-3 group/notes`}>
          <div
            className="flex items-center justify-between mb-1.5"
            onDoubleClick={() => onExpandNote?.()}
          >
            <span className="text-[11px] font-medium text-[#8a8886] select-none">备注</span>
            {onExpandNote && (
              <div className="flex items-center gap-0.5">
                {aiEnabled && (
                  <button
                    type="button"
                    onClick={() => runPolish('note')}
                    disabled={polishing !== null || !task.body.trim()}
                    title="AI 润色备注"
                    className="p-1 rounded text-[#8a8886] hover:text-[#2564cf] dark:hover:text-[#78a5f2] disabled:opacity-40 cursor-pointer disabled:cursor-default"
                  >
                    {polishing === 'note' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                {currentUndo?.note != null && (
                  <button
                    type="button"
                    onClick={undoNotePolish}
                    title="撤销润色，恢复原文"
                    className="p-1 rounded text-[#8a8886] hover:text-[#323130] dark:hover:text-[#f3f2f1] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                {onExpandNote && (
                  <button
                    type="button"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      onExpandNote({ x: r.left, y: r.top, width: r.width, height: r.height });
                    }}
                    title="弹出放大编辑备注"
                    aria-label="弹出放大编辑备注"
                    className="p-1 -mr-1 rounded text-[#8a8886] hover:text-[#323130] dark:hover:text-[#f3f2f1] hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onOpenTaskHistory && (
                  <button
                    type="button"
                    onClick={onOpenTaskHistory}
                    title={`任务快照（${(task.taskSnapshots || []).length} 个版本）`}
                    aria-label="任务快照"
                    className="flex items-center gap-1 px-1.5 py-1 rounded text-[11px] text-[#8a8886] hover:text-[#2564cf] hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] transition-colors cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>快照{(task.taskSnapshots || []).length ? `(${(task.taskSnapshots || []).length})` : ''}</span>
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="relative">
            <RichNoteTextarea
              textareaRef={noteTextareaRef}
              rows={4}
              value={task.body}
              onChange={(next) => {
                noteUndo.apply(next);
                window.requestAnimationFrame(() => noteAssist.syncToken());
              }}
              onSelect={() => noteAssist.syncToken()}
              onClick={(e) => {
                noteAssist.syncToken();
                // Clicking a URL inside the note opens it (Microsoft To Do behaviour);
                // hold Alt/Ctrl to place the caret and edit it instead.
                if (e.altKey || e.ctrlKey || e.metaKey) return;
                const url = urlAtTextareaCaret(e.currentTarget);
                if (url) openExternalUrl(url);
              }}
              onKeyDown={(e) => {
                if (noteUndo.onKeyDown(e)) return;
                noteAssist.onKeyDown(e);
              }}
              onBlur={() => noteAssist.close()}
              placeholder="添加备注"
              wrapperClassName="w-full"
              className="w-full resize-y text-[13px] outline-none leading-relaxed"
            />
            {noteAssist.token && (
              <TagSuggestList
                items={noteAssist.items}
                activeIndex={noteAssist.activeIndex}
                darkMode={darkMode}
                accentColor={accentColor}
                onPick={noteAssist.applyTag}
                aiTags={noteAssist.aiItems}
                aiLoading={noteAssist.aiLoading}
                onRefreshAi={noteAssist.refreshAi}
              />
            )}
          </div>
          {noteLinks.length > 0 && (
            <div className="mt-2 pt-2 border-t border-[#edebe9] dark:border-[#3b3a39] space-y-1">
              <div className="text-[11px] text-[#8a8886]">备注中的链接：</div>
              <div className="flex flex-wrap gap-1.5">
                {noteLinks.map((url) => {
                  const fileName = fileNameFromLink(url);
                  return (
                    <a
                      key={url}
                      href={url}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openExternalUrl(url);
                      }}
                      title={`文件名：${fileName}\n完整链接：${url}`}
                      className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded text-[11px] bg-[#2564cf]/10 text-[#2564cf] dark:text-[#78a5f2] hover:underline truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{fileName}</span>
                    </a>
                  );
                })}
              </div>
            </div>
          )}
          {task.bodyLastModifiedDateTime && (
            <div className="text-[11px] text-[#8a8886] mt-1">
              更新于 {formatRelativeDateTime(task.bodyLastModifiedDateTime)}
            </div>
          )}
        </div>

        {/* Inline AI Task Assistant */}
        {onSendTaskAgentMessage && (
          <div
            ref={aiCardRef}
            className={`${cardCls} p-3 space-y-2.5 transition-shadow duration-300 ${
              aiExpanded ? 'shadow-lg' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                <Bot className="w-3.5 h-3.5" style={{ color: accentColor }} />
                <span>AI 任务助手</span>
              </div>
              <div className="flex items-center gap-1.5">
                {onOpenFloatingAgent && (
                  <button
                    type="button"
                    onClick={() => onOpenFloatingAgent(taskAgentConversation?.id || null)}
                    title="在 AI 页打开"
                    className="p-1 rounded text-[#2564cf] dark:text-[#78a5f2] hover:bg-[#2564cf]/10 dark:hover:bg-[#78a5f2]/10 cursor-pointer"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                )}
                <div className="relative">
                  <button
                    ref={aiMenuBtnRef}
                    type="button"
                    onClick={() => {
                      const btn = aiMenuBtnRef.current;
                      if (btn) {
                        const rect = btn.getBoundingClientRect();
                        setAiMenuUp(window.innerHeight - rect.bottom < 200);
                      }
                      setAiMenuOpen((v) => !v);
                    }}
                    title="更多操作"
                    className={`p-1 rounded cursor-pointer ${
                      darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#edebe9]'
                    }`}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {aiMenuOpen && (
                    <div
                      className={`absolute right-0 z-40 w-48 rounded-lg border shadow-xl py-1 ${
                        aiMenuUp ? 'bottom-full mb-1 animate-popover-up' : 'top-8 animate-menu-in'
                      } ${
                        darkMode
                          ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                          : 'bg-white border-[#e1dfdd] text-[#323130]'
                      }`}
                    >
                      {[
                        {
                          label: '✨ 拆解步骤',
                          prompt: `请结合当前任务「${task.title}」的备注和附件，拆解 3~5 个清晰可执行的子步骤并直接添加。`,
                        },
                        {
                          label: '📎 解读备注附件',
                          prompt: `请读取并总结当前任务「${task.title}」的备注与本地附件内容要点，给出下一步行动建议。`,
                        },
                        {
                          label: '📅 优化排期',
                          prompt: `结合当前所有待办，帮我优化任务「${task.title}」的截止日期、重要性和我的一天安排。`,
                        },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          disabled={agentSending}
                          onClick={() => {
                            onSendTaskAgentMessage(chip.prompt);
                            setAiMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 text-[12px] cursor-pointer disabled:opacity-50 ${
                            darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {(aiExpanded ||
              (taskAgentConversation && taskAgentConversation.messages.length > 0)) && (
              <div
                ref={aiMessagesRef}
                className={`space-y-2 overflow-y-auto pr-0.5 pt-1 border-t border-[#edebe9] dark:border-[#3b3a39] transition-[max-height,min-height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  aiExpanded ? 'min-h-[160px] max-h-[min(56vh,520px)]' : 'min-h-0 max-h-[240px]'
                }`}
              >
                {(() => {
                  const allMessages = taskAgentConversation?.messages ?? [];
                  const visibleMessages = aiExpanded ? allMessages : allMessages.slice(-4);
                  if (visibleMessages.length === 0) {
                    return (
                      <div className="text-[11.5px] text-[#8a8886] py-8 text-center">
                        输入指令开始对话，例如「把这个任务拆解成步骤」
                      </div>
                    );
                  }
                  return visibleMessages.map((msg) => (
                    <div key={msg.id} className="text-[12px] space-y-1">
                      {msg.role === 'user' ? (
                        <div className="text-right">
                          <span
                            className="inline-block px-2.5 py-1 rounded-xl text-white text-[11.5px] max-w-[90%] text-left whitespace-pre-wrap break-words"
                            style={{ backgroundColor: accentColor }}
                          >
                            {msg.content}
                          </span>
                        </div>
                      ) : (
                        <div
                          className={`p-2 rounded-lg border text-[12px] leading-relaxed whitespace-pre-wrap break-words ${
                            darkMode
                              ? 'bg-[#1b1a19] border-[#3b3a39]'
                              : 'bg-[#faf9f8] border-[#edebe9]'
                          }`}
                        >
                          {stripMarkdownToPlainText(msg.content)}
                          {onConfirmTaskAgentActions && (
                            <AgentActionCards
                              actions={msg.actions}
                              conversationId={taskAgentConversation?.id || ''}
                              messageId={msg.id}
                              darkMode={darkMode}
                              onConfirm={onConfirmTaskAgentActions}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  ));
                })()}
              </div>
            )}

            {agentSending && (
              <div className="flex items-center gap-1.5 text-[11.5px] text-[#8a8886]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2564cf] shrink-0" />
                <span className="truncate">{agentProgress || 'AI 正在处理当前任务…'}</span>
              </div>
            )}

            {agentError && (
              <div className="text-[11.5px] px-2 py-1 rounded bg-red-500/12 text-red-600 dark:text-red-400">
                {agentError}
              </div>
            )}

            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 ${
                darkMode
                  ? 'bg-[#1b1a19] border-[#3b3a39] focus-within:border-[#78a5f2]'
                  : 'bg-[#faf9f8] border-[#c8c6c4] focus-within:border-[#2564cf]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#8a8886] shrink-0" />
              <input
                ref={aiInputRef}
                type="text"
                value={taskAgentInput}
                onFocus={() => setAiExpanded(true)}
                onClick={() => setAiExpanded(true)}
                onChange={(e) => setTaskAgentInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    const text = taskAgentInput.trim();
                    if (!text || agentSending) return;
                    setTaskAgentInput('');
                    onSendTaskAgentMessage(text);
                  }
                }}
                placeholder="对这个任务发指令（如：拆解步骤 / 改期到周五）"
                className="flex-1 min-w-0 bg-transparent text-[12px] outline-none placeholder:text-[#8a8886]"
              />
              <button
                type="button"
                disabled={agentSending || !taskAgentInput.trim()}
                onClick={() => {
                  const text = taskAgentInput.trim();
                  if (!text || agentSending) return;
                  setTaskAgentInput('');
                  onSendTaskAgentMessage(text);
                }}
                className="p-1 rounded text-white disabled:opacity-35 cursor-pointer disabled:cursor-default shrink-0"
                style={{ backgroundColor: accentColor }}
                title="发送指令"
              >
                <Send className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      {allTasks && onAddDependency && onRemoveDependency && onSelectTask && onOpenGraph && (
        <div className="px-4">
          <TaskDependencies
            task={task}
            allTasks={allTasks}
            darkMode={darkMode}
            onAddDependency={onAddDependency}
            onRemoveDependency={onRemoveDependency}
            onSelectTask={onSelectTask}
            onOpenGraph={onOpenGraph}
          />
        </div>
      )}

      {/* Footer */}
      <div
        className={`h-11 px-3 border-t flex items-center justify-between text-[12px] shrink-0 ${
          darkMode
            ? 'border-[#323130] text-[#a19f9d] bg-[#201f1e]'
            : 'border-[#edebe9] text-[#605e5c] bg-[#faf9f8]'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          title="收起详情面板"
          className={`p-1.5 rounded cursor-pointer ${
            darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#edebe9]'
          }`}
        >
          <PanelRightClose className="w-4 h-4" />
        </button>

        <span>创建于 {formatRelativeDateTime(task.createdDateTime).split(' ')[0]}</span>

        {onOpenTaskHistory && (
          <button
            type="button"
            onClick={onOpenTaskHistory}
            title="查看任务快照（整条任务的历史版本）"
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11.5px] cursor-pointer ${
              darkMode
                ? 'text-[#c8c6c4] hover:bg-[#323130]'
                : 'text-[#605e5c] hover:bg-[#edebe9]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              任务快照
              {(task.taskSnapshots || []).length ? `（${(task.taskSnapshots || []).length}）` : ''}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onDeleteTask}
          title="删除任务"
          className={`p-1.5 rounded text-[#8a8886] hover:text-[#d13438] cursor-pointer ${
            darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#edebe9]'
          }`}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
