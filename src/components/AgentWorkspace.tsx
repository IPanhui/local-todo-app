import { decomposeTasks } from '../utils/aiPolish';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  CheckCheck,
  ClipboardCopy,
  CornerDownLeft,
  ChevronDown,
  ArrowUp,
  ArrowUpRight,
  FileText,
  ListTodo,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Paperclip,
  PanelLeft,
  Plus,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AgentChatMessage,
  AgentConversation,
  AgentEngineType,
  AppSettings,
  DetectedCliInfo,
  TaskAttachment,
  TodoTask,
} from '../types/todo';
import { computeNextSelection, formatFileSize } from '../utils/helpers';
import { normalizeCliOrder, stripMarkdownToPlainText } from '../utils/text';
import { AgentActionCards } from './AgentActionCards';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';

interface AgentWorkspaceProps {
  darkMode: boolean;
  accentColor: string;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  detectedClis: DetectedCliInfo[];
  tasks: TodoTask[];
  focusedTaskId: string | null;
  onChangeFocusedTaskId: (taskId: string | null) => void;
  onOpenTask?: (taskId: string) => void;
  conversations: AgentConversation[];
  activeConversation: AgentConversation | null;
  onSelectConversation: (id: string | null) => void;
  onDeleteConversation: (id: string) => void;
  onDeleteConversations?: (ids: string[]) => void;
  sending: boolean;
  progressStage: string;
  error: string | null;
  onApplyTaskPlan?: (items: { title: string; note: string; deps: number[] }[]) => void;
  onSendMessage: (opts: {
    message: string;
    conversationId?: string | null;
    focusedTaskId?: string | null;
    includeAttachments?: boolean;
    attachments?: TaskAttachment[];
  }) => Promise<unknown>;
  onStopSending: () => void;
  onConfirmActions: (
    conversationId: string,
    messageId: string,
    decision: 'confirm' | 'cancel',
    actionIds?: string[]
  ) => void;
  onOpenAgentSettings: () => void;
  onCreateTaskFromText?: (title: string, attachments?: TaskAttachment[]) => void;
  onNotify?: (message: string) => void;
  onPreviewAttachment?: (attachment: TaskAttachment) => void;
}

type AgentContextMenuState =
  | { kind: 'message'; x: number; y: number; msgIndex: number; msg: AgentChatMessage }
  | { kind: 'conversation'; x: number; y: number; conv: AgentConversation }
  | { kind: 'workspace'; x: number; y: number }
  | null;

const STARTER_CARDS = [
  {
    title: '总结我的一天与逾期项',
    desc: '梳理今日重点与已逾期任务，给出优先行动顺序',
    prompt: '帮我总结一下「我的一天」和目前已逾期的任务，按轻重缓急给出今日行动建议。',
  },
  {
    title: '整理未排期任务',
    desc: '查看没有截止日期的待办，并给出合理排期建议',
    prompt: '查看所有未设置截止日期的未完成任务，给出排期建议并问我是否批量调整。',
  },
  {
    title: '自然语言创建带步骤任务',
    desc: '一句话创建任务、设截止日期与重点，并自动拆解步骤',
    prompt: '创建一个明天到期的任务「准备周例会汇报」，标记为重要、加入我的一天，并拆解 3 个执行步骤。',
  },
  {
    title: '全局待办统计与清理建议',
    desc: '统计各清单未完成数量，识别可归档或合并的任务',
    prompt: '统计目前各个清单的未完成任务数量、重要事项和回收站情况，给出整理建议。',
  },
];

export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  darkMode,
  accentColor,
  settings,
  onUpdateSettings,
  detectedClis,
  tasks,
  focusedTaskId,
  onChangeFocusedTaskId,
  onOpenTask,
  conversations,
  activeConversation,
  onSelectConversation,
  onDeleteConversation,
  onDeleteConversations,
  sending,
  progressStage,
  error,
  onSendMessage,
  onApplyTaskPlan,
  onStopSending,
  onConfirmActions,
  onOpenAgentSettings,
  onCreateTaskFromText,
  onNotify,
  onPreviewAttachment,
}) => {
  const [input, setInput] = useState('');
  const [decomposeError, setDecomposeError] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<TaskAttachment[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [selectedConvIds, setSelectedConvIds] = useState<string[]>([]);
  const [historyCollapsed, setHistoryCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ms_todo_agent_history_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [contextMenu, setContextMenu] = useState<AgentContextMenuState>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const taskPickerRef = useRef<HTMLDivElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileDragDepthRef = useRef(0);
  const convAnchorIdRef = useRef<string | null>(null);
  const uploadQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const idSet = new Set(conversations.map((c) => c.id));
    setSelectedConvIds((prev) => prev.filter((id) => idSet.has(id)));
  }, [conversations]);

  // Remember whether the history column is collapsed.
  useEffect(() => {
    try {
      localStorage.setItem('ms_todo_agent_history_collapsed', historyCollapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [historyCollapsed]);

  // Task linked to the active conversation (for the "back to task" shortcut).
  const linkedTask = activeConversation?.taskId
    ? tasks.find((t) => t.id === activeConversation.taskId)
    : undefined;

  const handleBulkDeleteConversations = async (ids: string[]) => {
    if (ids.length === 0) return;
    if (onDeleteConversations) {
      await onDeleteConversations(ids);
    } else {
      for (const id of ids) {
        await onDeleteConversation(id);
      }
    }
    setSelectedConvIds([]);
    convAnchorIdRef.current = null;
  };

  useEffect(() => {
    if (selectedConvIds.length === 0) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === 'Escape') {
        setSelectedConvIds([]);
      } else if (e.key === 'Delete') {
        e.preventDefault();
        handleBulkDeleteConversations(selectedConvIds);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedConvIds]);

  const activeTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'completed'),
    [tasks]
  );

  const focusedTask = useMemo(
    () => (focusedTaskId ? tasks.find((t) => t.id === focusedTaskId) || null : null),
    [focusedTaskId, tasks]
  );

  // Empty / new-conversation state → Codex-style centered composer.
  const isEmpty = (!activeConversation || activeConversation.messages.length === 0) && !sending;

  // Close the "关联任务" picker when clicking anywhere outside it.
  useEffect(() => {
    if (!taskPickerOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (taskPickerRef.current && !taskPickerRef.current.contains(e.target as Node)) {
        setTaskPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [taskPickerOpen]);

  // Close the "+" menu (attachments / quick suggestions) on outside click.
  useEffect(() => {
    if (!plusMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [plusMenuOpen]);

  useEffect(() => {
    window.setTimeout(() => inputRef.current?.focus(), 60);
  }, [activeConversation?.id]);

  useEffect(() => {
    // When switching conversation, jump straight to the latest message (bottom).
    if ((activeConversation?.messages.length ?? 0) > 0) {
      virtuosoRef.current?.scrollToIndex({ index: 'LAST', align: 'end' });
    }
  }, [activeConversation?.id]);

  const orderedDetectedClis = useMemo(() => {
    const order = normalizeCliOrder(settings.agentCliOrder);
    return [...detectedClis].sort((a, b) => {
      const ia = order.indexOf(a.engineType);
      const ib = order.indexOf(b.engineType);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }, [detectedClis, settings.agentCliOrder]);

  const resolvedEngineType = useMemo<AgentEngineType>(() => {
    const engine = settings.agentEngine || 'auto';
    if (engine !== 'auto') return engine;
    const firstReady = orderedDetectedClis.find((c) => c.available);
    return firstReady?.engineType || 'codex';
  }, [orderedDetectedClis, settings.agentEngine]);

  const activeCliInfo = useMemo(
    () =>
      orderedDetectedClis.find(
        (c) =>
          c.engineType === resolvedEngineType &&
          (!settings.agentCliPath || c.executable === settings.agentCliPath)
      ) || orderedDetectedClis.find((c) => c.engineType === resolvedEngineType),
    [orderedDetectedClis, resolvedEngineType, settings.agentCliPath]
  );

  const availableModels = activeCliInfo?.models || [];

  const isImageAttachment = (att: TaskAttachment) =>
    att.mimeType?.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp)$/i.test(att.name || att.storedName || '');

  const showTempNotice = (msg: string) => {
    setUploadNotice(msg);
    window.setTimeout(() => {
      setUploadNotice((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  const handleFileUpload = (files: FileList | File[] | null) => {
    const fileList = files ? Array.from(files) : [];
    if (fileList.length === 0) return;

    const runBatch = async () => {
      setUploadingFiles(true);
      setUploadNotice(null);
      try {
        const formData = new FormData();
        formData.append('taskTitle', 'AI助手');
        formData.append('existingAttachments', '[]');
        for (const file of fileList) {
          formData.append('files', file);
        }
        const res = await fetch('/api/attachments', {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as TaskAttachment & {
          added?: TaskAttachment[];
        };
        const added =
          Array.isArray(data.added) && data.added.length > 0 ? data.added : [data];
        setPendingAttachments((prev) => [...prev, ...added.filter((a) => a && a.name)]);
        window.setTimeout(() => inputRef.current?.focus(), 20);
      } catch {
        showTempNotice('附件上传失败，请重试');
        onNotify?.('附件上传失败，请重试');
      } finally {
        setUploadingFiles(false);
      }
    };

    uploadQueueRef.current = uploadQueueRef.current.then(runBatch, runBatch);
  };

  const hasDraggedFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types || []).includes('Files');

  const handleWorkspaceDragEnter = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    fileDragDepthRef.current += 1;
    setIsFileDragOver(true);
  };

  const handleWorkspaceDragOver = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isFileDragOver) setIsFileDragOver(true);
  };

  const handleWorkspaceDragLeave = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (fileDragDepthRef.current === 0) {
      setIsFileDragOver(false);
    }
  };

  const handleWorkspaceDrop = (e: React.DragEvent) => {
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
      showTempNotice('暂不支持直接拖入文件夹，请拖拽具体文件');
      return;
    }

    handleFileUpload(droppedFiles);
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFiles: File[] = [];
    if (e.clipboardData?.files?.length) {
      pastedFiles.push(...Array.from(e.clipboardData.files));
    } else if (e.clipboardData?.items?.length) {
      for (const item of Array.from(e.clipboardData.items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      handleFileUpload(pastedFiles);
    }
  };

  const [decomposing, setDecomposing] = useState(false);
  const handleDecompose = async () => {
    const text = input.trim();
    if (!text || decomposing) return;
    setDecomposing(true);
    try {
      const result = await decomposeTasks(text);
      if (!result.available || result.tasks.length === 0) {
        setDecomposeError(result.error || 'AI 暂时不可用，请先在设置里启用 AI');
        return;
      }
      setDecomposeError(null);
      onApplyTaskPlan?.(result.tasks);
      setInput('');
    } finally {
      setDecomposing(false);
    }
  };

  const handleSend = async (customText?: string, customAttachments?: TaskAttachment[]) => {
    const text = (customText ?? input).trim();
    const attachmentsToSend = customAttachments ?? (!customText ? pendingAttachments : []);
    if ((!text && attachmentsToSend.length === 0) || sending || uploadingFiles) return;
    if (!customText) {
      setInput('');
      setPendingAttachments([]);
    }
    await onSendMessage({
      message: text,
      conversationId: activeConversation?.id || null,
      focusedTaskId: focusedTask?.id || null,
      includeAttachments: true,
      attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
    });
  };

  useLayoutEffect(() => {
    if (!contextMenu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(pad, Math.min(contextMenu.x, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(contextMenu.y, window.innerHeight - rect.height - pad));
    setMenuPos({ left, top });
  }, [contextMenu]);

  useEffect(() => {
    if (!contextMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    const handleResize = () => setContextMenu(null);
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [contextMenu]);

  const copyText = (text: string, toastMsg: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    onNotify?.(toastMsg);
  };

  const getResendPromptForMessage = (msgIndex: number, msg: AgentChatMessage): string | null => {
    if (msg.role === 'user') return msg.content.trim() || null;
    const msgs = activeConversation?.messages || [];
    for (let i = msgIndex - 1; i >= 0; i -= 1) {
      if (msgs[i].role === 'user' && msgs[i].content.trim()) {
        return msgs[i].content.trim();
      }
    }
    return null;
  };

  const getAttachmentsForMessage = (
    msgIndex: number,
    msg: AgentChatMessage
  ): TaskAttachment[] => {
    if (msg.attachments && msg.attachments.length > 0) return msg.attachments;
    const msgs = activeConversation?.messages || [];
    for (let i = msgIndex - 1; i >= 0; i -= 1) {
      const candidate = msgs[i];
      if (candidate.role === 'user') {
        return candidate.attachments && candidate.attachments.length > 0
          ? candidate.attachments
          : [];
      }
    }
    return [];
  };

  const createTaskTitleFromContent = (content: string): string => {
    const cleaned = content
      .replace(/```[\s\S]*?```/g, ' ')
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*#>\d.\s]+/, '').trim())
      .find(Boolean);
    return (cleaned || content.trim()).slice(0, 80);
  };

  const exportConversationAsMarkdown = (conv: AgentConversation): string => {
    const header = `${conv.title}\n`;
    const body = conv.messages
      .map(
        (m) =>
          `${m.role === 'user' ? '我' : m.engineLabel || 'AI 助手'}：\n${
            m.role === 'assistant' ? stripMarkdownToPlainText(m.content) : m.content
          }`
      )
      .join('\n\n----------------\n\n');
    return `${header}\n${body}`.trim();
  };

  return (
    <main
      onDragEnter={handleWorkspaceDragEnter}
      onDragOver={handleWorkspaceDragOver}
      onDragLeave={handleWorkspaceDragLeave}
      onDrop={handleWorkspaceDrop}
      className={`relative flex-1 min-w-0 h-full flex flex-col overflow-hidden ${
        darkMode ? 'bg-[#1b1a19] text-[#f3f2f1]' : 'bg-[#faf9f8] text-[#323130]'
      }`}
    >
      {isFileDragOver && (
        <div className="absolute inset-0 z-40 pointer-events-none flex items-center justify-center bg-[#2564cf]/12 backdrop-blur-[2px] border-2 border-dashed border-[#2564cf] m-3 rounded-2xl">
          <div
            className={`px-6 py-4 rounded-2xl border shadow-xl flex items-center gap-3 ${
              darkMode
                ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
                : 'bg-white border-[#edebe9] text-[#323130]'
            }`}
          >
            <Upload className="w-6 h-6 text-[#2564cf] animate-bounce shrink-0" />
            <div>
              <div className="text-[14px] font-semibold">松开即可添加附件到 AI 助手</div>
              <div className="text-[12px] text-[#8a8886]">
                支持拖拽文档（PDF / Word / Excel / Markdown / 代码）与图片
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Top Header */}
      <div
        className={`px-6 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
          darkMode ? 'bg-[#201f1e] border-[#323130]' : 'bg-white border-[#edebe9]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setHistoryCollapsed((v) => !v)}
            title={historyCollapsed ? '展开历史会话' : '收起历史会话'}
            className={`hidden md:inline-flex p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
              darkMode
                ? 'text-[#a19f9d] hover:bg-[#323130] hover:text-white'
                : 'text-[#605e5c] hover:bg-[#edebe9] hover:text-[#323130]'
            }`}
          >
            <PanelLeft className="w-[18px] h-[18px]" />
          </button>
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-sm shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            <Bot className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[16px] font-semibold leading-tight tracking-tight">AI 助手</h1>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  settings.agentEngine === 'openai-api'
                    ? settings.agentApiKey?.trim()
                      ? 'bg-[#107c41]/12 text-[#107c41] dark:text-[#6ccb5f]'
                      : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                    : activeCliInfo?.available
                    ? 'bg-[#107c41]/12 text-[#107c41] dark:text-[#6ccb5f]'
                    : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    settings.agentEngine === 'openai-api'
                      ? settings.agentApiKey?.trim()
                        ? 'bg-[#107c41] dark:bg-[#6ccb5f]'
                        : 'bg-amber-500'
                      : activeCliInfo?.available
                      ? 'bg-[#107c41] dark:bg-[#6ccb5f]'
                      : 'bg-amber-500'
                  }`}
                />
                {settings.agentEngine === 'openai-api'
                  ? settings.agentApiKey?.trim()
                    ? 'API 已配置'
                    : '未填 Key'
                  : activeCliInfo?.available
                  ? '已就绪'
                  : '未就绪'}
              </span>
            </div>
            <div className="text-[11.5px] text-[#8a8886] truncate mt-0.5">
              智能规划日程、拆解任务步骤与解析本地文档附件
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={settings.agentEngine || 'auto'}
            onChange={(e) => {
              const nextEngine = e.target.value as AgentEngineType;
              const cli = detectedClis.find((c) => c.engineType === nextEngine);
              onUpdateSettings({
                agentEngine: nextEngine,
                agentCliPath: cli?.executable || settings.agentCliPath,
                agentModel: '',
              });
            }}
            title="切换驱动方式（本地 CLI 或 API Key）"
            className={`px-2.5 py-1.5 rounded-lg border text-[12px] font-medium outline-none cursor-pointer transition-colors ${
              darkMode
                ? 'bg-[#252423] border-[#3b3a39] text-[#e1dfdd] hover:border-[#605e5c]'
                : 'bg-[#faf9f8] border-[#e1dfdd] text-[#323130] hover:border-[#c8c6c4]'
            }`}
          >
            <option value="auto">
              自动 CLI（{activeCliInfo?.name || '优先本地 CLI'}）
            </option>
            {orderedDetectedClis.map((cli) => (
              <option key={cli.id} value={cli.engineType}>
                {cli.name}
              </option>
            ))}
            <option value="openai-api">API Key 接口</option>
          </select>

          {settings.agentEngine !== 'openai-api' && availableModels.length > 0 && (
            <select
              value={settings.agentModel || ''}
              onChange={(e) => onUpdateSettings({ agentModel: e.target.value })}
              title="选择当前 CLI 使用的模型"
              className={`max-w-[180px] px-2.5 py-1.5 rounded-lg border text-[12px] font-medium outline-none cursor-pointer transition-colors ${
                darkMode
                  ? 'bg-[#252423] border-[#3b3a39] text-[#78a5f2]'
                  : 'bg-[#faf9f8] border-[#e1dfdd] text-[#2564cf]'
              }`}
            >
              <option value="">默认 ({availableModels[0]})</option>
              {availableModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onOpenAgentSettings}
            title="AI 助手与 API Key 设置"
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              darkMode
                ? 'bg-[#252423] border-[#3b3a39] hover:bg-[#323130]'
                : 'bg-[#faf9f8] border-[#e1dfdd] hover:bg-[#f3f2f1]'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body: Left History Column + Main Chat Column */}
      <div className="flex-1 min-h-0 flex">
        {/* Conversation History Sidebar */}
        <aside
          className={`hidden md:flex shrink-0 flex-col overflow-hidden transition-[width,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            historyCollapsed ? 'w-0 opacity-0' : 'w-[244px] opacity-100 border-r'
          } ${
            historyCollapsed
              ? ''
              : darkMode
              ? 'bg-[#201f1e]/85 border-[#323130]'
              : 'bg-[#f6f6f5] border-[#edebe9]'
          }`}
        >
          <div className="w-[244px] h-full flex flex-col">
          <div className="p-3 border-b border-[#edebe9] dark:border-[#323130]">
            <button
              type="button"
              onClick={() => onSelectConversation(null)}
              className="w-full py-2 px-3 rounded-lg text-[12.5px] font-medium text-white flex items-center justify-center gap-1.5 hover:opacity-92 active:scale-[0.99] transition-all cursor-pointer shadow-xs"
              style={{ backgroundColor: accentColor }}
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>新对话</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
            <div className="flex items-center justify-between gap-1 px-2 py-1 text-[11px] font-semibold text-[#8a8886]">
              <span>
                {selectedConvIds.length > 0
                  ? `已选 ${selectedConvIds.length} / ${conversations.length}`
                  : `历史会话（${conversations.length}）`}
              </span>
              {conversations.length > 0 && (
                <div className="flex items-center gap-2">
                  {selectedConvIds.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedConvIds(
                            selectedConvIds.length === conversations.length
                              ? []
                              : conversations.map((c) => c.id)
                          )
                        }
                        className="text-[#2564cf] dark:text-[#78a5f2] hover:underline cursor-pointer"
                      >
                        {selectedConvIds.length === conversations.length ? '取消' : '全选'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkDeleteConversations(selectedConvIds)}
                        className="text-[#d13438] hover:underline cursor-pointer"
                      >
                        删除
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onDeleteConversation('all')}
                      className="hover:text-[#d13438] cursor-pointer"
                    >
                      清空
                    </button>
                  )}
                </div>
              )}
            </div>

            {conversations.length === 0 ? (
              <div className="text-[12px] text-[#8a8886] text-center py-8 px-3">
                暂无对话记录，在右侧输入问题即可开始
              </div>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeConversation?.id;
                const isConvSelected = selectedConvIds.includes(conv.id);
                const hasPending = conv.messages.some((m) =>
                  m.actions?.some((a) => a.status === 'pending')
                );
                const convOrderIds = conversations.map((c) => c.id);
                const handleConvClick = (e: React.MouseEvent, forceToggle = false) => {
                  const { mode, nextSelectedIds, nextAnchorId } = computeNextSelection({
                    clickedId: conv.id,
                    orderedIds: convOrderIds,
                    currentSelectedIds: selectedConvIds,
                    anchorId: convAnchorIdRef.current || activeConversation?.id || null,
                    shiftKey: e.shiftKey,
                    ctrlOrMetaKey: forceToggle || e.ctrlKey || e.metaKey,
                  });
                  convAnchorIdRef.current = nextAnchorId;
                  if (mode === 'range' || mode === 'toggle') {
                    setSelectedConvIds(nextSelectedIds);
                    return;
                  }
                  setSelectedConvIds([]);
                  onSelectConversation(conv.id);
                };
                return (
                  <div
                    key={conv.id}
                    onClick={(e) => handleConvClick(e, false)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setContextMenu({
                        kind: 'conversation',
                        x: e.clientX,
                        y: e.clientY,
                        conv,
                      });
                    }}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg cursor-pointer select-none transition-colors border ${
                      isConvSelected
                        ? darkMode
                          ? 'bg-[#2564cf]/25 border-[#78a5f2] text-white'
                          : 'bg-[#deecf9] border-[#2564cf] text-[#323130]'
                        : isActive
                        ? darkMode
                          ? 'bg-[#323130] border-transparent text-white'
                          : 'bg-[#eff6fc] border-transparent text-[#2564cf]'
                        : darkMode
                        ? 'hover:bg-[#292827] border-transparent text-[#e1dfdd]'
                        : 'hover:bg-[#f3f2f1] border-transparent text-[#323130]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium truncate flex items-center gap-1.5">
                        <span className="truncate">{conv.title}</span>
                        {hasPending && (
                          <span className="w-2 h-2 rounded-full bg-[#d13438] shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-[#8a8886] truncate">
                        {conv.messages.length} 条 ·{' '}
                        {new Date(conv.updatedAt).toLocaleString('zh-CN', {
                          month: 'numeric',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="flex items-center shrink-0">
                      {conv.taskId && onOpenTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (conv.taskId) onOpenTask(conv.taskId);
                          }}
                          title="回到任务"
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#8a8886] hover:text-[#2564cf] dark:hover:text-[#78a5f2] cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteConversation(conv.id);
                        }}
                        title="删除会话"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#8a8886] hover:text-[#d13438] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          </div>
        </aside>

        {/* Main Chat Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Mobile top actions bar */}
          <div className="md:hidden px-4 py-2 border-b border-[#edebe9] dark:border-[#323130] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectConversation(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[12px] text-white cursor-pointer"
              style={{ backgroundColor: accentColor }}
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>新对话</span>
            </button>
            {conversations.length > 0 && (
              <select
                value={activeConversation?.id || ''}
                onChange={(e) => onSelectConversation(e.target.value || null)}
                className={`max-w-[60%] px-2 py-1 rounded border text-[12px] ${
                  darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-white border-[#c8c6c4]'
                }`}
              >
                <option value="">新对话</option>
                {conversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Task link bar */}
          {linkedTask && onOpenTask && (
            <div
              className={`flex items-center justify-between gap-2 px-4 py-1.5 border-b text-[12px] ${
                darkMode
                  ? 'border-[#323130] text-[#c8c6c4] bg-[#252423]'
                  : 'border-[#edebe9] text-[#605e5c] bg-[#faf9f8]'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <ListTodo className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                <span className="truncate">关联任务：{linkedTask.title}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (linkedTask) onOpenTask(linkedTask.id);
                }}
                title="回到任务"
                className="inline-flex items-center gap-1 px-2 py-1 rounded shrink-0 cursor-pointer transition-colors"
                style={{ color: accentColor, backgroundColor: `${accentColor}14` }}
              >
                <span>回到任务</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Messages Scroll Area */}
          {!isEmpty && (
          <div
            className="flex-1 min-h-0 relative"
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu({ kind: 'workspace', x: e.clientX, y: e.clientY });
            }}
          >
            <Virtuoso
              ref={virtuosoRef}
              style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
              data={activeConversation?.messages ?? []}
              followOutput={(isAtBottom) => (isAtBottom ? 'smooth' : false)}
              atBottomThreshold={80}
              computeItemKey={(_, msg) => msg.id}
              itemContent={(msgIndex, msg) => (
                <div className="max-w-[820px] mx-auto px-4 sm:px-8 py-2.5">
                  <div
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setContextMenu({
                        kind: 'message',
                        x: e.clientX,
                        y: e.clientY,
                        msgIndex,
                        msg,
                      });
                    }}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <div className="max-w-[82%] space-y-1.5">
                        {msg.taskTitleContext && (
                          <div className="text-[11px] text-[#8a8886] text-right">
                            关联任务：{msg.taskTitleContext}
                          </div>
                        )}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {msg.attachments.map((att) => (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => {
                                  if (onPreviewAttachment) {
                                    onPreviewAttachment(att);
                                  } else if (att.url) {
                                    window.open(att.url, '_blank');
                                  }
                                }}
                                title={`点击预览 ${att.name}`}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] cursor-pointer transition-colors ${
                                  darkMode
                                    ? 'bg-[#252423] border-[#3b3a39] text-[#e1dfdd] hover:bg-[#323130]'
                                    : 'bg-white border-[#edebe9] text-[#323130] hover:bg-[#f3f2f1]'
                                }`}
                              >
                                {isImageAttachment(att) && att.url ? (
                                  <img
                                    src={att.url}
                                    alt={att.name}
                                    className="w-4 h-4 rounded object-cover shrink-0"
                                  />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 text-[#2564cf] shrink-0" />
                                )}
                                <span className="max-w-[160px] truncate font-medium">
                                  {att.name}
                                </span>
                                <span className="text-[10.5px] text-[#8a8886]">
                                  {formatFileSize(att.size)}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                        <div
                          className="select-text px-4 py-2.5 rounded-2xl rounded-tr-[4px] text-[13.5px] text-white leading-[1.6] whitespace-pre-wrap break-words shadow-[0_2px_8px_rgba(37,100,207,0.18)]"
                          style={{ backgroundColor: accentColor }}
                        >
                          {msg.content}
                        </div>
                      </div>
                    ) : (
                      <div className="max-w-[92%] w-full flex items-start gap-2.5">
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 mt-0.5 shadow-xs"
                          style={{ backgroundColor: accentColor }}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div
                            className={`select-text px-4 py-3 rounded-2xl rounded-tl-[4px] border text-[13.5px] leading-[1.7] whitespace-pre-wrap break-words ${
                              darkMode
                                ? 'bg-[#252423] border-[#323130] text-[#f3f2f1]'
                                : 'bg-white border-[#edebe9] text-[#323130] shadow-[0_1px_4px_rgba(0,0,0,0.04)]'
                            }`}
                          >
                            {stripMarkdownToPlainText(msg.content)}
                            <AgentActionCards
                              actions={msg.actions}
                              conversationId={activeConversation?.id ?? ''}
                              messageId={msg.id}
                              darkMode={darkMode}
                              onConfirm={onConfirmActions}
                            />
                          </div>
                          {msg.engineLabel && (
                            <div className="text-[11px] text-[#8a8886] px-1">
                              {msg.engineLabel}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              components={{
                Header: () =>
                  (!activeConversation || activeConversation.messages.length === 0) && !sending ? (
                    <div className="max-w-[820px] mx-auto px-4 sm:px-8 py-6">
                      <div className="space-y-6">
                        <div className="flex items-start gap-3">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 mt-0.5 shadow-sm"
                            style={{ backgroundColor: accentColor }}
                          >
                            <Sparkles className="w-[18px] h-[18px]" />
                          </div>
                          <div
                            className={`px-4 py-3.5 rounded-2xl rounded-tl-[4px] border text-[13.5px] leading-[1.7] ${
                              darkMode
                                ? 'bg-[#252423] border-[#323130]'
                                : 'bg-white border-[#edebe9] shadow-[0_2px_8px_rgba(0,0,0,0.04)]'
                            }`}
                          >
                            <div className="font-medium mb-1">
                              你好！我是 Microsoft To Do 的 AI 任务助手
                            </div>
                            <div className="text-[13px] text-[#605e5c] dark:text-[#a19f9d]">
                              你可以直接用自然语言创建与拆解任务、总结每日重点，或拖拽 PDF / Word / Excel / 图片让我分析后自动归档为任务附件。
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {STARTER_CARDS.map((card) => (
                            <button
                              key={card.title}
                              type="button"
                              onClick={() => handleSend(card.prompt)}
                              className={`group text-left px-4 py-3.5 rounded-xl border transition-all duration-150 cursor-pointer hover:-translate-y-[1px] ${
                                darkMode
                                  ? 'bg-[#252423] border-[#323130] hover:border-[#78a5f2]/60 hover:bg-[#292827]'
                                  : 'bg-white border-[#edebe9] hover:border-[#2564cf]/50 hover:shadow-[0_4px_12px_rgba(37,100,207,0.08)]'
                              }`}
                            >
                              <div className="text-[13px] font-semibold flex items-center justify-between gap-2">
                                <span>{card.title}</span>
                                <CornerDownLeft className="w-3.5 h-3.5 opacity-0 group-hover:opacity-70 text-[#2564cf] dark:text-[#78a5f2] transition-opacity shrink-0" />
                              </div>
                              <div className="text-[12px] text-[#8a8886] mt-1 leading-relaxed">
                                {card.desc}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : null,
                Footer: () =>
                  sending || error ? (
                    <div className="max-w-[820px] mx-auto px-4 sm:px-8 pb-4">
                      {sending && (
                        <div className="flex items-center gap-2 text-[13px] text-[#8a8886] px-2 py-2">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#2564cf]" />
                          <span>{progressStage || '正在思考与调用工具…'}</span>
                        </div>
                      )}
                      {error && (
                        <div className="text-[13px] px-4 py-2.5 rounded-xl bg-red-500/12 border border-red-500/25 text-red-600 dark:text-red-400">
                          {error}
                        </div>
                      )}
                    </div>
                  ) : null,
              }}
            />
          </div>
          )}

          {/* Bottom Composer (Codex-style) */}
          <div
            className={`px-4 sm:px-8 ${
              isEmpty
                ? `flex-1 min-h-0 flex flex-col items-center justify-center overflow-hidden ${
                    darkMode ? 'bg-[#1b1a19]' : 'bg-white'
                  }`
                : `py-3 border-t shrink-0 ${
                    darkMode ? 'bg-[#201f1e] border-[#323130]' : 'bg-[#faf9f8] border-[#edebe9]'
                  }`
            }`}
          >
            {isEmpty && (
              <div
                className={`text-[22px] font-semibold mb-6 ${
                  darkMode ? 'text-[#f3f2f1]' : 'text-[#323130]'
                }`}
              >
                我们要做什么?
              </div>
            )}
            <div
              className={`w-full max-w-[680px] mx-auto rounded-2xl border shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition-colors ${
                darkMode
                  ? 'bg-[#1b1a19] border-[#3b3a39] focus-within:border-[#78a5f2]'
                  : 'bg-white border-[#e1dfdd] focus-within:border-[#2564cf]'
              }`}
            >
              <div className="px-4 py-2">
                {(pendingAttachments.length > 0 || uploadNotice) && (
                  <div className="flex flex-wrap items-center gap-1.5 pb-2 mb-1.5 border-b border-[#edebe9] dark:border-[#323130]">
                    {pendingAttachments.map((att) => (
                      <div
                        key={att.id}
                        className={`inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-md border text-[11.5px] ${
                          darkMode
                            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
                            : 'bg-[#faf9f8] border-[#e1dfdd] text-[#323130]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (onPreviewAttachment) {
                              onPreviewAttachment(att);
                            } else if (att.url) {
                              window.open(att.url, '_blank');
                            }
                          }}
                          title={`点击预览 ${att.name}`}
                          className="inline-flex items-center gap-1.5 cursor-pointer hover:underline"
                        >
                          {isImageAttachment(att) && att.url ? (
                            <img
                              src={att.url}
                              alt={att.name}
                              className="w-4 h-4 rounded object-cover shrink-0"
                            />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-[#2564cf] shrink-0" />
                          )}
                          <span className="max-w-[160px] truncate font-medium">
                            {att.name}
                          </span>
                          <span className="text-[10.5px] text-[#8a8886]">
                            {formatFileSize(att.size)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) =>
                              prev.filter((item) => item.id !== att.id)
                            )
                          }
                          title="移除该附件"
                          className="p-0.5 rounded text-[#8a8886] hover:text-[#d13438] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {uploadNotice && (
                      <span className="text-[11.5px] text-[#d13438] px-1">
                        {uploadNotice}
                      </span>
                    )}
                  </div>
                )}

                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onPaste={handleComposerPaste}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="输入指令，或拖拽 / 粘贴文件添加附件…"
                  className="w-full max-h-[140px] resize-none bg-transparent text-[13.5px] outline-none leading-relaxed placeholder:text-[#8a8886]"
                />

                <div className="flex items-center justify-between gap-2 pt-2">
                  <div className="flex items-center gap-1.5">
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
                    <div className="relative" ref={plusMenuRef}>
                      <button
                        type="button"
                        disabled={uploadingFiles}
                        onClick={() => setPlusMenuOpen((v) => !v)}
                        title="附件 / 快捷建议"
                        className={`w-7 h-7 rounded-full border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 ${
                          darkMode
                            ? 'border-[#3b3a39] hover:bg-[#323130] text-[#d2d0ce]'
                            : 'border-[#e1dfdd] hover:bg-[#f3f2f1] text-[#605e5c]'
                        }`}
                      >
                        {uploadingFiles ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#2564cf]" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                      </button>
                      {plusMenuOpen && (
                        <div
                          className={`absolute bottom-10 left-0 z-40 w-64 rounded-lg border shadow-xl py-1 animate-popover-up ${
                            darkMode
                              ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                              : 'bg-white border-[#e1dfdd] text-[#323130]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              fileInputRef.current?.click();
                              setPlusMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2 px-3 py-1.5 text-[12.5px] cursor-pointer ${
                              darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                            }`}
                          >
                            <Paperclip className="w-4 h-4 text-[#8a8886]" />
                            <span>添加附件</span>
                          </button>
                          <div
                            className={`my-1 border-t ${
                              darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
                            }`}
                          />
                          <div className="px-3 pb-1 pt-0.5 text-[10.5px] font-medium text-[#8a8886]">
                            快捷建议
                          </div>
                          {STARTER_CARDS.map((card) => (
                            <button
                              key={card.title}
                              type="button"
                              onClick={() => {
                                handleSend(card.prompt);
                                setPlusMenuOpen(false);
                              }}
                              className={`w-full text-left px-3 py-1.5 cursor-pointer ${
                                darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                              }`}
                            >
                              <div className="text-[12.5px]">{card.title}</div>
                              <div className="text-[10.5px] text-[#8a8886] truncate">
                                {card.desc}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {/* 关联任务 chip — right after the "+" button */}
                    <div className="relative" ref={taskPickerRef}>
                      <button
                        type="button"
                        onClick={() => setTaskPickerOpen((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[12px] cursor-pointer transition-colors ${
                          focusedTask
                            ? darkMode
                              ? 'bg-[#2564cf]/15 border-[#2564cf]/40 text-[#78a5f2]'
                              : 'bg-[#eff6fc] border-[#c7e0f4] text-[#2564cf]'
                            : darkMode
                            ? 'border-[#3b3a39] text-[#a19f9d] hover:bg-[#323130]'
                            : 'border-[#e1dfdd] text-[#605e5c] hover:bg-[#f3f2f1]'
                        }`}
                      >
                        <ListTodo className="w-3.5 h-3.5 shrink-0" />
                        <span className="max-w-[160px] truncate">
                          {focusedTask ? `关联任务：${focusedTask.title}` : '关联任务'}
                        </span>
                        <ChevronDown className="w-3 h-3 shrink-0" />
                      </button>
                      {taskPickerOpen && (
                        <div
                          className={`absolute bottom-9 left-0 z-40 w-64 max-h-64 overflow-y-auto rounded-lg border shadow-xl py-1 animate-popover-up ${
                            darkMode
                              ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
                              : 'bg-white border-[#e1dfdd] text-[#323130]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onChangeFocusedTaskId(null);
                              setTaskPickerOpen(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 text-[12.5px] cursor-pointer ${
                              darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                            }`}
                          >
                            不关联任务
                          </button>
                          {activeTasks.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                onChangeFocusedTaskId(t.id);
                                setTaskPickerOpen(false);
                              }}
                              className={`w-full flex items-center gap-1.5 text-left px-3 py-1.5 text-[12.5px] cursor-pointer ${
                                darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                              }`}
                            >
                              <ListTodo className="w-3.5 h-3.5 shrink-0 text-[#8a8886]" />
                              <span className="truncate">{t.title}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {focusedTask && (
                      <button
                        type="button"
                        onClick={() => onChangeFocusedTaskId(null)}
                        title="清除关联任务"
                        className={`p-1 rounded cursor-pointer ${
                          darkMode
                            ? 'hover:bg-[#323130] text-[#a19f9d]'
                            : 'hover:bg-[#f3f2f1] text-[#605e5c]'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {sending ? (
                      <button
                        type="button"
                        onClick={onStopSending}
                        title="停止生成"
                        className="w-8 h-8 rounded-full bg-[#d13438] text-white flex items-center justify-center hover:bg-[#b0262a] cursor-pointer transition-colors"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                      </button>
                    ) : (
                      <>
                      {onApplyTaskPlan && (
                        <button
                          type="button"
                          onClick={handleDecompose}
                          disabled={!input.trim() || decomposing}
                          title="AI 拆解为有先后关系的任务"
                          className="h-8 px-2.5 rounded-full text-[12px] flex items-center gap-1 border border-[#2564cf]/40 text-[#2564cf] disabled:opacity-40 cursor-pointer disabled:cursor-default"
                        >
                          {decomposing ? '拆解中…' : '拆解'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSend()}
                        disabled={(!input.trim() && pendingAttachments.length === 0) || uploadingFiles}
                        title="发送 (Enter)"
                        className="w-8 h-8 rounded-full text-white flex items-center justify-center disabled:opacity-40 cursor-pointer disabled:cursor-default transition-all active:scale-95"
                        style={{ backgroundColor: accentColor }}
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {contextMenu && (
        <div
          ref={menuRef}
          style={{ left: menuPos.left, top: menuPos.top }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className={`fixed z-50 w-[232px] py-1 rounded-[4px] border shadow-2xl select-none text-[13px] ${
            darkMode
              ? 'bg-[#292827] border-[#3b3a39] text-[#f3f2f1]'
              : 'bg-white border-[#e1dfdd] text-[#323130]'
          }`}
        >
          {(() => {
            const itemCls = `w-full px-3 py-1.5 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
              darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
            }`;
            const dividerCls = `my-1 border-t ${
              darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
            }`;

            if (contextMenu.kind === 'message') {
              const { msg, msgIndex } = contextMenu;
              const displayContent =
                msg.role === 'assistant' ? stripMarkdownToPlainText(msg.content) : msg.content;
              const resendPrompt = getResendPromptForMessage(msgIndex, msg);
              const msgAttachments = getAttachmentsForMessage(msgIndex, msg);
              const pendingActions =
                msg.actions?.filter((a) => a.status === 'pending') || [];

              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      copyText(displayContent, '已复制消息内容');
                      setContextMenu(null);
                    }}
                    className={itemCls}
                  >
                    <ClipboardCopy className="w-4 h-4 text-[#8a8886] shrink-0" />
                    <span>复制消息内容</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const snippet = displayContent.trim().slice(0, 180);
                      setInput((prev) =>
                        prev.trim()
                          ? `${prev.trim()}\n> ${snippet}\n`
                          : `针对上述内容「${snippet}」，请进一步说明：`
                      );
                      setContextMenu(null);
                      window.setTimeout(() => inputRef.current?.focus(), 20);
                    }}
                    className={itemCls}
                  >
                    <CornerDownLeft className="w-4 h-4 text-[#2564cf] dark:text-[#78a5f2] shrink-0" />
                    <span>引用此内容继续追问</span>
                  </button>
                  {resendPrompt && (
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        handleSend(
                          resendPrompt,
                          msgAttachments.length > 0 ? msgAttachments : undefined
                        );
                      }}
                      className={itemCls}
                    >
                      <RotateCcw className="w-4 h-4 text-[#107c41] shrink-0" />
                      <span>
                        {msg.role === 'user' ? '重新发送该指令' : '重新生成该回复'}
                      </span>
                    </button>
                  )}
                  {onCreateTaskFromText && msg.content.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const title = createTaskTitleFromContent(msg.content);
                        if (title) {
                          onCreateTaskFromText(
                            title,
                            msgAttachments.length > 0 ? msgAttachments : undefined
                          );
                        }
                        setContextMenu(null);
                      }}
                      className={itemCls}
                    >
                      <ListTodo className="w-4 h-4 text-[#ca5010] shrink-0" />
                      <span>
                        {msgAttachments.length > 0
                          ? `生成待办任务（含 ${msgAttachments.length} 个附件）`
                          : '生成待办任务'}
                      </span>
                    </button>
                  )}
                  {pendingActions.length > 0 && activeConversation && (
                    <>
                      <div className={dividerCls} />
                      <button
                        type="button"
                        onClick={() => {
                          onConfirmActions(
                            activeConversation.id,
                            msg.id,
                            'confirm'
                          );
                          setContextMenu(null);
                        }}
                        className={itemCls}
                      >
                        <CheckCheck className="w-4 h-4 text-[#107c41] shrink-0" />
                        <span>确认全部待定变更 ({pendingActions.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onConfirmActions(
                            activeConversation.id,
                            msg.id,
                            'cancel'
                          );
                          setContextMenu(null);
                        }}
                        className={`${itemCls} !text-[#d13438]`}
                      >
                        <X className="w-4 h-4 shrink-0" />
                        <span>取消全部待定变更</span>
                      </button>
                    </>
                  )}
                </>
              );
            }

            if (contextMenu.kind === 'conversation') {
              const { conv } = contextMenu;
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      setContextMenu(null);
                    }}
                    className={itemCls}
                  >
                    <MessageSquare className="w-4 h-4 text-[#2564cf] dark:text-[#78a5f2] shrink-0" />
                    <span>打开该会话</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      copyText(
                        exportConversationAsMarkdown(conv),
                        '已复制对话 Markdown'
                      );
                      setContextMenu(null);
                    }}
                    className={itemCls}
                  >
                    <ClipboardCopy className="w-4 h-4 text-[#8a8886] shrink-0" />
                    <span>复制对话为 Markdown</span>
                  </button>
                  <div className={dividerCls} />
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteConversation(conv.id);
                      setContextMenu(null);
                    }}
                    className={`${itemCls} !text-[#d13438]`}
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>删除该会话</span>
                  </button>
                </>
              );
            }

            return (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleSend(STARTER_CARDS[0].prompt);
                  }}
                  className={itemCls}
                >
                  <Sparkles className="w-4 h-4 text-[#2564cf] dark:text-[#78a5f2] shrink-0" />
                  <span>总结我的一天与逾期项</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleSend(STARTER_CARDS[1].prompt);
                  }}
                  className={itemCls}
                >
                  <ListTodo className="w-4 h-4 text-[#107c41] shrink-0" />
                  <span>整理未排期任务</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleSend(STARTER_CARDS[3].prompt);
                  }}
                  className={itemCls}
                >
                  <Check className="w-4 h-4 text-[#ca5010] shrink-0" />
                  <span>待办统计与清理建议</span>
                </button>
                <div className={dividerCls} />
                <button
                  type="button"
                  onClick={() => {
                    onSelectConversation(null);
                    setContextMenu(null);
                    window.setTimeout(() => inputRef.current?.focus(), 20);
                  }}
                  className={itemCls}
                >
                  <MessageSquarePlus className="w-4 h-4 text-[#8a8886] shrink-0" />
                  <span>开启新对话</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onOpenAgentSettings();
                  }}
                  className={itemCls}
                >
                  <Settings className="w-4 h-4 text-[#8a8886] shrink-0" />
                  <span>切换 CLI / 模型设置</span>
                </button>
              </>
            );
          })()}
        </div>
      )}
    </main>
  );
};
