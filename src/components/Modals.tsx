import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GripVertical,
  HardDrive,
  History,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  ShieldAlert,
  Sparkles,
  Loader2,
  Terminal,
  Trash2,
  Webhook,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AgentConfirmMode,
  AgentEngineType,
  AppSettings,
  DetectedCliInfo,
  NoteSnapshot,
  NoteSnapshotMode,
  SwipeAction,
  TaskAttachment,
  TodoList,
  TodoTask,
} from '../types/todo';
import { extractUrls, formatFileSize, formatRelativeDateTime } from '../utils/helpers';
import { polishText } from '../utils/aiPolish';
import { useFieldUndo } from '../hooks/useFieldUndo';
import { RichNoteTextarea } from './RichNoteTextarea';
import { openExternalUrl, urlAtTextareaCaret } from '../utils/desktop';
import {
  forgetPolishUndo,
  getPolishUndoSnapshot,
  rememberPolishUndo,
  subscribePolishUndo,
} from '../utils/polishUndo';
import { normalizeCliOrder } from '../utils/text';
import {
  SHORTCUT_DEFS,
  comboFromEvent,
  resolveShortcuts,
  type ShortcutId,
} from '../utils/shortcuts';

export type SettingsTab = 'general' | 'agent' | 'api' | 'data';

const SWIPE_OPTIONS: { value: SwipeAction; label: string }[] = [
  { value: 'myDay', label: '我的一天' },
  { value: 'complete', label: '完成' },
  { value: 'important', label: '重要' },
  { value: 'delete', label: '删除' },
  { value: 'none', label: '无' },
];

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  darkMode: boolean;
  settings: AppSettings;
  dbPath: string;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportBackup: () => void;
  onExportMarkdown?: (range: {
    mode: 'today' | 'custom';
    from?: string;
    to?: string;
  }) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  onResetDemo: () => void;
}

const CLI_EXAMPLES = [
  { label: '查看今日概览', cmd: 'todo summary --json' },
  { label: '查询未完成任务', cmd: 'todo tasks --status notStarted --json' },
  { label: '添加待办事项', cmd: 'todo add "提交周报" --due today --important --my-day --json' },
  { label: '完成指定任务', cmd: 'todo complete <taskId>' },
  { label: '查看完整命令帮助', cmd: 'todo help' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'general',
  darkMode,
  settings,
  dbPath,
  onClose,
  onUpdateSettings,
  onExportBackup,
  onExportMarkdown,
  onResetDemo,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [showKey, setShowKey] = useState(false);
  const [showAgentApiKey, setShowAgentApiKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [agentApiTesting, setAgentApiTesting] = useState(false);
  const [agentApiTestResult, setAgentApiTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [scannedClis, setScannedClis] = useState<DetectedCliInfo[]>([]);
  const [recordingShortcut, setRecordingShortcut] = useState<ShortcutId | null>(null);
  const [mdMode, setMdMode] = useState<'today' | 'custom'>('today');
  const [mdFrom, setMdFrom] = useState('');
  const [mdTo, setMdTo] = useState('');
  const [mdBusy, setMdBusy] = useState(false);
  const [mdMsg, setMdMsg] = useState<string | null>(null);
  const [logExport, setLogExport] = useState<{ ok: boolean; text: string; path?: string } | null>(null);
  const [scanningClis, setScanningClis] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [customModelMode, setCustomModelMode] = useState(false);
  const [lastCliEngine, setLastCliEngine] = useState<AgentEngineType>(
    settings.agentEngine && settings.agentEngine !== 'openai-api'
      ? settings.agentEngine
      : 'auto'
  );
  const shortcutMap = resolveShortcuts(settings.shortcuts);

  // Capture the next key combination while recording a shortcut.
  useEffect(() => {
    if (!recordingShortcut) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setRecordingShortcut(null);
        return;
      }
      const combo = comboFromEvent(event);
      if (!combo) return;
      onUpdateSettings({
        shortcuts: { ...(settings.shortcuts || {}), [recordingShortcut]: combo },
      });
      setRecordingShortcut(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingShortcut, settings.shortcuts]);
  const [draggedCliEngine, setDraggedCliEngine] = useState<AgentEngineType | null>(null);
  const [dragOverCliEngine, setDragOverCliEngine] = useState<AgentEngineType | null>(null);

  // Storage path management state
  const [storageInfo, setStorageInfo] = useState<{
    todoDir: string;
    dbFile: string;
    attachmentsDir: string;
    isCustom: boolean;
    attachmentCount: number;
  } | null>(null);
  const [customPathInput, setCustomPathInput] = useState('');
  const [storageBusy, setStorageBusy] = useState(false);
  const [storageMsg, setStorageMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const loadStorageInfo = async () => {
    try {
      const res = await fetch('/api/storage');
      if (!res.ok) return;
      const data = await res.json();
      setStorageInfo(data);
      setCustomPathInput(data.todoDir || '');
    } catch {
      // ignore
    }
  };

  const scanLocalClis = async () => {
    setScanningClis(true);
    setScanError(null);
    try {
      const res = await fetch('/api/agent/scan-clis');
      const data = await res.json();
      if (!res.ok) {
        setScanError(data.error || '扫描本机 CLI 失败');
      } else {
        setScannedClis(Array.isArray(data.clis) ? data.clis : []);
      }
    } catch {
      setScanError('无法连接本地服务以扫描本机 CLI');
    } finally {
      setScanningClis(false);
    }
  };

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      loadStorageInfo();
      scanLocalClis();
      setStorageMsg(null);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const computePreviewTodoDir = (raw: string): string => {
    const clean = raw.trim().replace(/[\\/]+$/, '');
    if (!clean) return '';
    const last = clean.split(/[\\/]/).pop()?.toLowerCase();
    return last === 'todo' ? clean : `${clean}\\Todo`;
  };

  const handlePickFolder = async () => {
    setStorageBusy(true);
    setStorageMsg(null);
    try {
      const res = await fetch('/api/storage/pick-folder', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setStorageMsg({ ok: false, text: data.error || '打开文件夹选择框失败' });
      } else if (!data.cancelled && data.resolvedTodoDir) {
        setCustomPathInput(data.resolvedTodoDir);
      }
    } catch {
      setStorageMsg({ ok: false, text: '无法调用本地文件夹选择框，请手动输入路径' });
    } finally {
      setStorageBusy(false);
    }
  };

  const handleApplyCustomPath = async (mode: 'migrate' | 'use-existing' = 'migrate') => {
    if (!customPathInput.trim()) {
      setStorageMsg({ ok: false, text: '请输入或选择目标本地路径' });
      return;
    }
    setStorageBusy(true);
    setStorageMsg(null);
    try {
      const res = await fetch('/api/storage/path', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: customPathInput.trim(), mode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStorageMsg({ ok: false, text: data.error || '切换存储路径失败' });
      } else {
        await loadStorageInfo();
        setStorageMsg({
          ok: true,
          text: `已切换至 ${data.todoDir}${
            data.copiedAttachments > 0 ? `（已迁移 ${data.copiedAttachments} 个附件）` : ''
          }`,
        });
      }
    } catch {
      setStorageMsg({ ok: false, text: '切换路径失败，请确认本地服务已运行' });
    } finally {
      setStorageBusy(false);
    }
  };

  const handleResetStoragePath = async () => {
    setStorageBusy(true);
    setStorageMsg(null);
    try {
      const res = await fetch('/api/storage/reset', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        await loadStorageInfo();
        setStorageMsg({ ok: true, text: `已恢复默认目录：${data.todoDir}` });
      } else {
        setStorageMsg({ ok: false, text: data.error || '恢复默认目录失败' });
      }
    } catch {
      setStorageMsg({ ok: false, text: '恢复默认目录失败' });
    } finally {
      setStorageBusy(false);
    }
  };

  const handleOpenTodoFolder = async () => {
    await fetch('/api/storage/open-folder', { method: 'POST' }).catch(() => {});
  };

  const apiBaseUrl = `${window.location.origin}/api/v1`;

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const generateRandomKey = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let token = 'todo_';
    for (let i = 0; i < 24; i++) {
      token += chars[Math.floor(Math.random() * chars.length)];
    }
    onUpdateSettings({ apiKey: token });
  };

  const handleTestAiApi = async () => {
    setAgentApiTesting(true);
    setAgentApiTestResult(null);
    try {
      const res = await fetch('/api/agent/test-api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: settings.agentApiBaseUrl || '',
          apiKey: settings.agentApiKey || '',
          model: settings.agentModel || 'gpt-4o-mini',
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setAgentApiTestResult({ ok: true, text: data.message || '连接成功' });
      } else {
        setAgentApiTestResult({ ok: false, text: data.error || `HTTP ${res.status}` });
      }
    } catch {
      setAgentApiTestResult({ ok: false, text: '无法连接到本地服务端，请确认应用服务已就绪' });
    } finally {
      setAgentApiTesting(false);
    }
  };

  const handleTestApi = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const headers: Record<string, string> = {};
      if (settings.apiKey?.trim()) {
        headers['X-API-Key'] = settings.apiKey.trim();
      }
      const res = await fetch('/api/v1/schema', { headers });
      const data = await res.json();
      if (res.ok) {
        setTestResult({
          ok: true,
          text: `连接成功 · 共 ${Array.isArray(data.endpoints) ? data.endpoints.length : 16} 个可用接口`,
        });
      } else {
        setTestResult({ ok: false, text: data.error || `HTTP ${res.status}` });
      }
    } catch {
      setTestResult({ ok: false, text: '无法连接到本地服务端（请确认本地服务已启动）' });
    } finally {
      setTesting(false);
    }
  };

  const agentPromptText = [
    `你可以操作我的本地 Microsoft To Do 数据（纯本地存储，修改后桌面端会实时同步）：`,
    `- HTTP API 基地址：${apiBaseUrl}`,
    settings.apiKey?.trim()
      ? `- 请求头鉴权：X-API-Key: ${settings.apiKey.trim()}（或 Authorization: Bearer ${settings.apiKey.trim()}）`
      : `- 请求头鉴权：无需密钥（本地直连）`,
    `- 接口文档：GET ${apiBaseUrl}/schema`,
    `- 常用接口：GET /summary、GET /tasks、POST /tasks、PATCH /tasks/:id、POST /tasks/:id/complete、DELETE /tasks/:id`,
    `- 本地 CLI 命令（全局可用，支持 --json）：todo summary --json | todo tasks --json | todo add "标题" --due today --important --json | todo complete <id>`,
  ].join('\n');

  const toggleRow = (label: string, desc: string, checked: boolean, onChange: (val: boolean) => void) => (
    <div className="flex items-center justify-between py-2.5 gap-4">
      <div>
        <div className="text-[14px] font-medium">{label}</div>
        <div className="text-[12px] text-[#8a8886]">{desc}</div>
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`w-10 h-5 rounded-full transition-colors duration-200 relative cursor-pointer shrink-0 active:scale-95 ${
          checked ? 'bg-[#2564cf]' : darkMode ? 'bg-[#484644]' : 'bg-[#c8c6c4]'
        }`}
      >
        <span
          className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-xs transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            checked ? 'left-5.5' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  );

  const tabBtn = (id: SettingsTab, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={`flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 transition-colors cursor-pointer ${
        tab === id
          ? 'border-[#2564cf] text-[#2564cf] dark:text-[#78a5f2] dark:border-[#78a5f2]'
          : 'border-transparent text-[#8a8886] hover:text-[#323130] dark:hover:text-white'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[580px] rounded-lg shadow-2xl border overflow-hidden animate-modal-panel ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between ${
            darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-[15.5px]">
            <Settings className="w-4 h-4 text-[#2564cf]" />
            <span>设置</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-black/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Tabs */}
        <div
          className={`px-5 border-b flex items-center gap-2 overflow-x-auto ${
            darkMode ? 'border-[#3b3a39] bg-[#201f1e]' : 'border-[#edebe9] bg-[#faf9f8]'
          }`}
        >
          {tabBtn('general', '常规', <Settings className="w-3.5 h-3.5" />)}
          {tabBtn('agent', 'AI 助手', <Bot className="w-3.5 h-3.5" />)}
          {tabBtn('data', '本地数据', <HardDrive className="w-3.5 h-3.5" />)}
          {tabBtn('api', '开发者接口', <Terminal className="w-3.5 h-3.5" />)}
        </div>

        <div className="p-5 max-h-[72vh] overflow-y-auto">
          <div key={tab} className="animate-tab-enter">
          {tab === 'general' && (
            <div className="divide-y divide-[#edebe9] dark:divide-[#3b3a39]">
              <div className="pb-2">
                <div className="text-[12px] font-semibold text-[#2564cf] uppercase mb-1">常规设置</div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium">主题</div>
                    <div className="text-[11.5px] text-[#8a8886] mt-0.5">
                      跟随系统会随 Windows 的浅色/深色设置自动切换
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(['light', 'dark', 'system'] as const).map((mode) => {
                      const current = settings.themeMode ?? (settings.darkMode ? 'dark' : 'light');
                      const active = current === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onUpdateSettings({ themeMode: mode })}
                          className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                            active
                              ? 'text-white'
                              : darkMode
                              ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                              : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                          }`}
                          style={active ? { backgroundColor: '#2564cf' } : undefined}
                        >
                          {mode === 'light' ? '浅色' : mode === 'dark' ? '深色' : '跟随系统'}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium">通知上的「推迟」时长</div>
                    <div className="text-[11.5px] text-[#8a8886] mt-0.5">
                      Windows 通知里点「推迟」时，提醒往后顺延多久
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(
                      [
                        { value: '15m', label: '15 分钟' },
                        { value: '1h', label: '1 小时' },
                        { value: 'tomorrow', label: '明天上午' },
                      ] as const
                    ).map((opt) => {
                      const active = (settings.reminderSnooze ?? '1h') === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onUpdateSettings({ reminderSnooze: opt.value })}
                          className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                            active
                              ? 'text-white'
                              : darkMode
                              ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                              : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                          }`}
                          style={active ? { backgroundColor: '#2564cf' } : undefined}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {toggleRow('关联任务（子任务折叠到主任务）', '开启：子任务缩进在主任务下并自动排序；关闭：恢复原先的步骤清单', settings.relatedTasksEnabled !== false, (v) =>
                  onUpdateSettings({ relatedTasksEnabled: v })
                )}
                {toggleRow('显示任务进度条', '在任务列表、详情与右键菜单中显示四档进度（0/25/50/75/100）', settings.showProgress !== false, (v) =>
                  onUpdateSettings({ showProgress: v })
                )}
                {toggleRow('完成提示音', '完成任务时播放微软 To Do 清脆铃声', settings.completionSound, (v) =>
                  onUpdateSettings({ completionSound: v })
                )}
                {toggleRow('到点桌面弹窗提醒', '设置了提醒时间的任务到点后弹出通知并响铃', settings.notificationsEnabled ?? true, (v) =>
                  onUpdateSettings({ notificationsEnabled: v })
                )}
                {toggleRow('关闭窗口最小化到托盘', '桌面版关闭窗口后常驻系统托盘（保留提醒与本地 API）', settings.minimizeToTray ?? true, (v) =>
                  onUpdateSettings({ minimizeToTray: v })
                )}
                {toggleRow('智能日期识别', '添加任务时自动识别“明天 / 下周五 / 12月5日”设为截止日期', settings.smartDateRecognition ?? true, (v) =>
                  onUpdateSettings({ smartDateRecognition: v })
                )}
                {toggleRow('在顶部添加新任务', '新创建的任务显示在列表最上方', settings.addNewTasksOnTop, (v) =>
                  onUpdateSettings({ addNewTasksOnTop: v })
                )}
                {toggleRow('将带有星标的任务移至顶部', '自动优先显示重要任务', settings.moveStarredToTop, (v) =>
                  onUpdateSettings({ moveStarredToTop: v })
                )}
                <div className="flex items-center justify-between py-2.5 gap-4">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium">删除前确认</div>
                    <div className="text-[11.5px] text-[#8a8886]">
                      始终开启：删除任务或列表都会弹出确认框（防误删）
                    </div>
                  </div>
                  <span className="text-[11.5px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                    始终开启
                  </span>
                </div>
                {toggleRow('紧凑列表视图', '减小任务卡片内边距以显示更多任务', settings.compactMode, (v) =>
                  onUpdateSettings({ compactMode: v })
                )}
                {toggleRow(
                  '界面动画与微动效',
                  '菜单弹出、任务位移、勾选反馈等过渡效果；关闭后所有动效立即完成，更省资源',
                  settings.animationsEnabled !== false,
                  (v) => onUpdateSettings({ animationsEnabled: v })
                )}
                <div className="flex items-center justify-between py-2.5 gap-4">
                  <div>
                    <div className="text-[14px] font-medium">回收站自动清空期限</div>
                    <div className="text-[12px] text-[#8a8886]">
                      删除的任务及附件先移入回收站，超过设定天数后自动彻底清除
                    </div>
                  </div>
                  <select
                    value={
                      typeof settings.trashRetentionDays === 'number'
                        ? settings.trashRetentionDays
                        : 30
                    }
                    onChange={(e) =>
                      onUpdateSettings({ trashRetentionDays: Number(e.target.value) })
                    }
                    className={`px-2.5 py-1.5 rounded border text-[13px] outline-none shrink-0 cursor-pointer ${
                      darkMode
                        ? 'bg-[#1b1a19] border-[#3b3a39] text-white'
                        : 'bg-white border-[#c8c6c4] text-[#323130]'
                    }`}
                  >
                    <option value={7}>7 天</option>
                    <option value={14}>14 天</option>
                    <option value={30}>30 天（默认）</option>
                    <option value={60}>60 天</option>
                    <option value={90}>90 天</option>
                    <option value={0}>0 天（不入回收站，立即彻底删除）</option>
                  </select>
                </div>
              </div>

              <div className="pt-3">
                <div className="text-[12px] font-semibold text-[#2564cf] uppercase mb-1">智能列表</div>
                {toggleRow('显示“全部”智能列表', '在左侧栏汇总所有未完成任务', settings.showAllSmartList, (v) =>
                  onUpdateSettings({ showAllSmartList: v })
                )}
                {toggleRow('显示“已完成”智能列表', '在左侧栏汇总所有已完成任务', settings.showCompletedSmartList, (v) =>
                  onUpdateSettings({ showCompletedSmartList: v })
                )}
              </div>

              <div className="pt-3">
                <div className="text-[12px] font-semibold text-[#2564cf] uppercase mb-1">
                  触摸板手势
                </div>
                <div className="text-[11.5px] text-[#8a8886] mb-2">
                  在任务上双指左右滑动时执行的动作（横向滚动鼠标滚轮同样生效）
                </div>
                {(
                  [
                    { key: 'swipeLeftAction' as const, label: '左滑' },
                    { key: 'swipeRightAction' as const, label: '右滑' },
                  ] as const
                ).map(({ key, label }) => {                  const fallback: SwipeAction = key === 'swipeLeftAction' ? 'myDay' : 'delete';
                  const current = settings[key] ?? fallback;
                  return (
                    <div key={key} className="flex items-center justify-between gap-3 py-2">
                      <div className="text-[13px] font-medium">{label}</div>
                      <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                        {SWIPE_OPTIONS.map((opt) => {
                          const active = current === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => onUpdateSettings({ [key]: opt.value })}
                              className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                                active
                                  ? 'text-white'
                                  : darkMode
                                  ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                                  : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                              }`}
                              style={active ? { backgroundColor: '#2564cf' } : undefined}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {toggleRow(
                  '反转滑动方向',
                  '若左右滑时任务移动方向与手指相反，打开此项',
                  settings.swipeInvert === true,
                  (v) => onUpdateSettings({ swipeInvert: v })
                )}
              </div>

              <div className="pt-3">
                <div className="text-[12px] font-semibold text-[#2564cf] uppercase mb-1">
                  备注快照
                </div>
                <div className="text-[11.5px] text-[#8a8886] mb-2">
                  放大编辑备注时按此频率保存快照，每个任务保留最近 5 份，关闭弹窗后仍可恢复
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <div className="text-[13px] font-medium">保存频率</div>
                  <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                    {(
                      [
                        { value: 'onClose', label: '关闭时' },
                        { value: '1m', label: '每 1 分钟' },
                        { value: '5m', label: '每 5 分钟' },
                        { value: '15m', label: '每 15 分钟' },
                        { value: 'off', label: '关闭功能' },
                      ] as const
                    ).map((opt) => {
                      const active = (settings.noteSnapshotMode ?? 'onClose') === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onUpdateSettings({ noteSnapshotMode: opt.value })}
                          className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                            active
                              ? 'text-white'
                              : darkMode
                              ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                              : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                          }`}
                          style={active ? { backgroundColor: '#2564cf' } : undefined}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <div className="text-[13px] font-medium">保留天数</div>
                  <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                    {[
                      { days: 7, label: '7 天' },
                      { days: 14, label: '14 天' },
                      { days: 30, label: '30 天' },
                      { days: 90, label: '90 天' },
                      { days: 0, label: '一直保存' },
                    ].map((opt) => {
                      const active = (settings.noteSnapshotRetentionDays ?? 30) === opt.days;
                      return (
                        <button
                          key={opt.days}
                          type="button"
                          onClick={() => onUpdateSettings({ noteSnapshotRetentionDays: opt.days })}
                          className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                            active
                              ? 'text-white'
                              : darkMode
                              ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                              : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                          }`}
                          style={active ? { backgroundColor: '#2564cf' } : undefined}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <div className="text-[13px] font-medium">存储上限</div>
                  <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                    {[
                      { mb: 0, label: '不限' },
                      { mb: 10, label: '10 MB' },
                      { mb: 50, label: '50 MB' },
                      { mb: 200, label: '200 MB' },
                    ].map((opt) => {
                      const active = (settings.snapshotSizeLimitMb ?? 0) === opt.mb;
                      return (
                        <button
                          key={opt.mb}
                          type="button"
                          onClick={() => onUpdateSettings({ snapshotSizeLimitMb: opt.mb })}
                          className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                            active
                              ? 'text-white'
                              : darkMode
                              ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                              : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                          }`}
                          style={active ? { backgroundColor: '#2564cf' } : undefined}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-3">
                <div className="text-[12px] font-semibold text-[#2564cf] uppercase mb-1">
                  任务快照（整条任务）
                </div>
                <div className="text-[11.5px] text-[#8a8886] mb-2">
                  关闭任务详情或切换任务时，若内容有变化自动保存一份；详情面板里点「历史」查看与恢复
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <div className="text-[13px] font-medium">保存时机</div>
                  <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                    {[
                      { value: 'onClose' as const, label: '关闭详情时' },
                      { value: 'off' as const, label: '关闭功能' },
                    ].map((opt) => {
                      const active = (settings.taskSnapshotMode ?? 'onClose') === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onUpdateSettings({ taskSnapshotMode: opt.value })}
                          className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                            active
                              ? 'text-white'
                              : darkMode
                              ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                              : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                          }`}
                          style={active ? { backgroundColor: '#2564cf' } : undefined}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <div className="text-[13px] font-medium">保留天数</div>
                  <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                    {[
                      { days: 30, label: '30 天' },
                      { days: 90, label: '90 天' },
                      { days: 180, label: '180 天' },
                      { days: 0, label: '一直保存' },
                    ].map((opt) => {
                      const active = (settings.taskSnapshotRetentionDays ?? 90) === opt.days;
                      return (
                        <button
                          key={opt.days}
                          type="button"
                          onClick={() => onUpdateSettings({ taskSnapshotRetentionDays: opt.days })}
                          className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
                            active
                              ? 'text-white'
                              : darkMode
                              ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                              : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                          }`}
                          style={active ? { backgroundColor: '#2564cf' } : undefined}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-3">
                <div className="flex items-center justify-between gap-3 mb-1">
                  <div className="text-[12px] font-semibold text-[#2564cf] uppercase">
                    键盘快捷键
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ shortcuts: {} })}
                    className={`text-[11.5px] px-2 py-1 rounded cursor-pointer ${
                      darkMode
                        ? 'text-[#c8c6c4] hover:bg-[#3b3a39]'
                        : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                    }`}
                  >
                    恢复默认
                  </button>
                </div>
                <div className="text-[11.5px] text-[#8a8886] mb-2">
                  点右侧按钮后按下新的组合键即可修改，Esc 取消
                </div>
                {SHORTCUT_DEFS.map((def) => {
                  const combo = shortcutMap[def.id] || '';
                  const recording = recordingShortcut === def.id;
                  return (
                    <div
                      key={def.id}
                      className="flex items-center justify-between gap-3 py-1.5"
                    >
                      <div className="text-[13px]">{def.label}</div>
                      <button
                        type="button"
                        onClick={() => setRecordingShortcut(recording ? null : def.id)}
                        className={`min-w-[110px] px-2.5 py-1 rounded-md border text-[12px] cursor-pointer transition-colors ${
                          recording
                            ? 'border-[#2564cf] text-[#2564cf] animate-pulse'
                            : darkMode
                            ? 'border-[#3b3a39] text-[#c8c6c4] hover:bg-[#3b3a39]'
                            : 'border-[#edebe9] text-[#605e5c] hover:bg-[#f3f2f1]'
                        }`}
                      >
                        {recording ? '按下组合键…' : combo || '未设置'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'agent' && (() => {
            const aiEnabled = settings.aiEnabled !== false;
            const isApiMode = settings.agentEngine === 'openai-api';
            const cardCls = `rounded-lg border p-3.5 space-y-3 ${
              darkMode ? 'bg-[#1f1e1d] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#edebe9]'
            }`;
            const inputCls = `w-full px-2.5 py-1.5 rounded border text-[12.5px] outline-none ${
              darkMode
                ? 'bg-[#1b1a19] border-[#3b3a39] text-white'
                : 'bg-white border-[#c8c6c4] text-[#323130]'
            }`;
            const targetCliSpecs: Array<{ engine: AgentEngineType; label: string }> = [
              { engine: 'codex', label: 'Codex' },
              { engine: 'claude', label: 'Claude Code' },
              { engine: 'antigravity', label: 'Antigravity' },
              { engine: 'codebuddy', label: 'CodeBuddy' },
              { engine: 'dsh', label: 'DeepSeek Harness' },
            ];
            const detectedEngines = new Set(scannedClis.map((c) => c.engineType));
            const missingLabels = targetCliSpecs
              .filter((s) => !detectedEngines.has(s.engine))
              .map((s) => s.label);

            const cliOrder = normalizeCliOrder(settings.agentCliOrder) as AgentEngineType[];
            const orderedScannedClis = [...scannedClis].sort((a, b) => {
              const ia = cliOrder.indexOf(a.engineType);
              const ib = cliOrder.indexOf(b.engineType);
              return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
            });

            const reorderCliPriority = (fromEngine: AgentEngineType, toEngine: AgentEngineType) => {
              if (fromEngine === toEngine) return;
              const nextOrder = [...cliOrder];
              const fromIdx = nextOrder.indexOf(fromEngine);
              const toIdx = nextOrder.indexOf(toEngine);
              if (fromIdx === -1 || toIdx === -1) return;
              const [moved] = nextOrder.splice(fromIdx, 1);
              nextOrder.splice(toIdx, 0, moved);
              onUpdateSettings({ agentCliOrder: nextOrder });
            };

            const effCliEngine: AgentEngineType = (() => {
              const eng = settings.agentEngine || 'auto';
              if (eng !== 'auto' && eng !== 'openai-api') return eng;
              const firstReady = orderedScannedClis.find((c) => c.available);
              return firstReady?.engineType || 'codex';
            })();
            const activeCli =
              orderedScannedClis.find(
                (c) =>
                  c.engineType === effCliEngine &&
                  (!settings.agentCliPath || c.executable === settings.agentCliPath)
              ) || orderedScannedClis.find((c) => c.engineType === effCliEngine);
            const cliModelList = activeCli?.models || [];
            const currentModel = settings.agentModel || '';
            const isCustomCliModel =
              customModelMode || (Boolean(currentModel) && !cliModelList.includes(currentModel));

            return (
              <div className="space-y-3.5">
                {/* 1. Master Switch */}
                <div className={cardCls}>
                  {toggleRow(
                    '开启 AI 助手功能',
                    '关闭后将隐藏侧边栏 AI 助手、右键 AI 菜单与快捷键，历史对话安全保留',
                    aiEnabled,
                    (v) => onUpdateSettings({ aiEnabled: v })
                  )}
                </div>

                {!aiEnabled ? (
                  <div
                    className={`rounded-lg border px-4 py-6 text-center text-[12.5px] leading-relaxed ${
                      darkMode
                        ? 'bg-[#1f1e1d] border-[#3b3a39] text-[#a19f9d]'
                        : 'bg-[#faf9f8] border-[#edebe9] text-[#605e5c]'
                    }`}
                  >
                    AI 助手功能已关闭，当前界面仅保留纯待办管理。如需使用智能拆解步骤、附件分析或对话建任务，请开启上方总开关。
                  </div>
                ) : (
                  <>
                    {/* 2. Segmented Provider Mode Selector (CLI vs API Key) */}
                    <div
                      className={`p-1 rounded-lg border grid grid-cols-2 gap-1 text-[12.5px] font-medium ${
                        darkMode
                          ? 'bg-[#1b1a19] border-[#3b3a39]'
                          : 'bg-[#f3f2f1] border-[#edebe9]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const nextEng =
                            settings.agentEngine && settings.agentEngine !== 'openai-api'
                              ? settings.agentEngine
                              : lastCliEngine;
                          onUpdateSettings({ agentEngine: nextEng });
                        }}
                        className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md transition-all cursor-pointer ${
                          !isApiMode
                            ? darkMode
                              ? 'bg-[#292827] text-[#78a5f2] shadow-xs'
                              : 'bg-white text-[#2564cf] shadow-xs'
                            : 'text-[#8a8886] hover:text-current'
                        }`}
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        <span>本地 CLI 引擎</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (settings.agentEngine && settings.agentEngine !== 'openai-api') {
                            setLastCliEngine(settings.agentEngine);
                          }
                          onUpdateSettings({ agentEngine: 'openai-api' });
                        }}
                        className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md transition-all cursor-pointer ${
                          isApiMode
                            ? darkMode
                              ? 'bg-[#292827] text-[#78a5f2] shadow-xs'
                              : 'bg-white text-[#2564cf] shadow-xs'
                            : 'text-[#8a8886] hover:text-current'
                        }`}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>API Key 接口</span>
                      </button>
                    </div>

                    {!isApiMode ? (
                      /* Mode A: Strict 5-CLI Local Scanner & Selector */
                      <div className={cardCls}>
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[12.5px] font-semibold flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#2564cf]" />
                              <span>本机 CLI（免 API Key）</span>
                            </div>
                            <div className="text-[11px] text-[#8a8886] mt-0.5">
                              仅扫描 Codex、Claude Code、Antigravity、CodeBuddy、DeepSeek Harness
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={scanLocalClis}
                            disabled={scanningClis}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[12px] bg-[#2564cf]/10 text-[#2564cf] dark:text-[#78a5f2] hover:bg-[#2564cf]/20 cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${scanningClis ? 'animate-spin' : ''}`} />
                            <span>{scanningClis ? '扫描中…' : '重新扫描'}</span>
                          </button>
                          <button
                            type="button"
                            title="导出 AI 调用日志（发给开发者排查「调用后没有反应」这类问题）"
                            onClick={async () => {
                              setLogExport(null);
                              const api = (
                                window as unknown as {
                                  electronAPI?: {
                                    exportAgentLog?: () => Promise<{
                                      ok: boolean;
                                      path?: string;
                                      error?: string;
                                      canceled?: boolean;
                                    }>;
                                  };
                                }
                              ).electronAPI;
                              if (api?.exportAgentLog) {
                                const res = await api.exportAgentLog();
                                if (res?.ok) {
                                  setLogExport({
                                    ok: true,
                                    text: '已保存日志文件：',
                                    path: res.path,
                                  });
                                } else if (res?.canceled) {
                                  setLogExport({ ok: false, text: '已取消导出' });
                                } else {
                                  setLogExport({ ok: false, text: res?.error || '导出失败' });
                                }
                                return;
                              }
                              // Browser/dev fallback: plain download.
                              const a = document.createElement('a');
                              a.href = '/api/agent/log/download';
                              a.download = 'ai-agent.log';
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              setLogExport({ ok: true, text: '已开始下载（浏览器模式）' });
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[12px] border cursor-pointer shrink-0 ${
                              darkMode
                                ? 'border-[#3b3a39] text-[#c8c6c4] hover:bg-[#3b3a39]'
                                : 'border-[#edebe9] text-[#605e5c] hover:bg-[#f3f2f1]'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>导出日志</span>
                          </button>
                        </div>

                        {logExport && (
                          <div
                            className={`text-[11.5px] px-2.5 py-1.5 rounded flex items-center gap-1.5 ${
                              logExport.ok
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            <span className="shrink-0">{logExport.ok ? '✅' : '⚠️'}</span>
                            <span className="break-all">
                              {logExport.text}
                              {logExport.path ? <span className="font-mono">{logExport.path}</span> : null}
                            </span>
                          </div>
                        )}

                        {scanError && (
                          <div className="text-[12px] px-2.5 py-1.5 rounded bg-red-500/12 text-red-600 dark:text-red-400">
                            {scanError}
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setLastCliEngine('auto');
                              onUpdateSettings({
                                agentEngine: 'auto',
                                agentCliPath: '',
                                agentModel: '',
                              });
                            }}
                            className={`w-full text-left px-3 py-2 rounded-lg border transition-all cursor-pointer flex items-center justify-between ${
                              (settings.agentEngine || 'auto') === 'auto'
                                ? 'border-[#2564cf] bg-[#2564cf]/8'
                                : darkMode
                                ? 'border-[#3b3a39] bg-[#1b1a19] hover:border-[#605e5c]'
                                : 'border-[#edebe9] bg-white hover:border-[#c8c6c4]'
                            }`}
                          >
                            <div>
                              <div className="text-[12.5px] font-medium">自动选择可用 CLI</div>
                              <div className="text-[11px] text-[#8a8886]">
                                按下方拖拽顺序优先路由：
                                {(orderedScannedClis.filter((c) => c.available).length > 0
                                  ? orderedScannedClis.filter((c) => c.available).map((c) => c.name.replace(/\s*CLI$/i, ''))
                                  : cliOrder.map(
                                      (e) => targetCliSpecs.find((s) => s.engine === e)?.label || e
                                    )
                                ).join(' → ')}
                              </div>
                            </div>
                            {(settings.agentEngine || 'auto') === 'auto' && (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#2564cf] text-white shrink-0">
                                当前使用
                              </span>
                            )}
                          </button>

                          {orderedScannedClis.length > 1 && (
                            <div className="text-[11px] text-[#8a8886] px-1 pt-0.5">
                              按住左侧图标上下拖拽卡片即可调整「自动选择」的优先级顺序：
                            </div>
                          )}

                          {orderedScannedClis.map((cli, idx) => {
                            const activeEngine = settings.agentEngine || 'auto';
                            const isSelected =
                              activeEngine === cli.engineType &&
                              (!settings.agentCliPath || settings.agentCliPath === cli.executable);
                            const isDragTarget =
                              dragOverCliEngine === cli.engineType &&
                              draggedCliEngine !== cli.engineType;
                            return (
                              <div
                                key={cli.id}
                                draggable
                                onDragStart={(e) => {
                                  setDraggedCliEngine(cli.engineType);
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', cli.engineType);
                                }}
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'move';
                                  if (dragOverCliEngine !== cli.engineType) {
                                    setDragOverCliEngine(cli.engineType);
                                  }
                                }}
                                onDragLeave={() => {
                                  if (dragOverCliEngine === cli.engineType) {
                                    setDragOverCliEngine(null);
                                  }
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  const from =
                                    draggedCliEngine ||
                                    (e.dataTransfer.getData('text/plain') as AgentEngineType);
                                  if (from) {
                                    reorderCliPriority(from, cli.engineType);
                                  }
                                  setDraggedCliEngine(null);
                                  setDragOverCliEngine(null);
                                }}
                                onDragEnd={() => {
                                  setDraggedCliEngine(null);
                                  setDragOverCliEngine(null);
                                }}
                                onClick={() => {
                                  setLastCliEngine(cli.engineType);
                                  onUpdateSettings({
                                    agentEngine: cli.engineType,
                                    agentCliPath: cli.executable,
                                    agentModel: '',
                                  });
                                }}
                                className={`w-full text-left px-3 py-2 rounded-lg border transition-all cursor-pointer select-none flex items-start gap-2 ${
                                  isDragTarget
                                    ? 'border-[#2564cf] ring-2 ring-[#2564cf]/30 bg-[#2564cf]/10'
                                    : isSelected
                                    ? 'border-[#2564cf] bg-[#2564cf]/8'
                                    : darkMode
                                    ? 'border-[#3b3a39] bg-[#1b1a19] hover:border-[#605e5c]'
                                    : 'border-[#edebe9] bg-white hover:border-[#c8c6c4]'
                                } ${draggedCliEngine === cli.engineType ? 'opacity-55' : ''}`}
                              >
                                <span
                                  title="上下拖拽调整自动选择顺位"
                                  className="mt-1 text-[#8a8886] hover:text-current cursor-grab active:cursor-grabbing shrink-0 flex items-center gap-0.5"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                  <span className="text-[10.5px] font-mono w-3.5">{idx + 1}</span>
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="text-[12.5px] font-semibold truncate">{cli.name}</span>
                                      {cli.version && (
                                        <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[#8a8886] shrink-0">
                                          {cli.version}
                                        </span>
                                      )}
                                    </div>
                                    <span
                                      className={`text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
                                        isSelected
                                          ? 'bg-[#2564cf] text-white'
                                          : cli.available
                                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                      }`}
                                    >
                                      {isSelected ? '当前使用' : cli.available ? '已就绪' : '未就绪'}
                                    </span>
                                  </div>
                                  {cli.detail && (
                                    <div className="text-[11px] text-[#8a8886] mt-0.5">{cli.detail}</div>
                                  )}
                                  <div className="text-[10.5px] font-mono text-[#8a8886]/85 truncate mt-0.5">
                                    {cli.executable}
                                  </div>
                                </div>
                              </div>
                            );
                          })}

                          {missingLabels.length > 0 && !scanningClis && (
                            <div className="text-[11px] text-[#8a8886] pt-0.5">
                              未在本机检测到：{missingLabels.join('、')}
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                          <div>
                            <div className="text-[11.5px] text-[#8a8886] mb-1">CLI 模型（可选）</div>
                            {cliModelList.length > 0 && !isCustomCliModel ? (
                              <select
                                value={currentModel}
                                onChange={(e) => {
                                  if (e.target.value === '__custom__') {
                                    setCustomModelMode(true);
                                  } else {
                                    onUpdateSettings({ agentModel: e.target.value });
                                  }
                                }}
                                className={`${inputCls} cursor-pointer`}
                              >
                                <option value="">默认（{cliModelList[0]}）</option>
                                {cliModelList.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                                <option value="__custom__">手动输入模型名…</option>
                              </select>
                            ) : (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={currentModel}
                                  onChange={(e) => onUpdateSettings({ agentModel: e.target.value })}
                                  placeholder={
                                    cliModelList[0] ? `默认：${cliModelList[0]}` : '留空使用 CLI 默认'
                                  }
                                  className={inputCls}
                                />
                                {cliModelList.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCustomModelMode(false);
                                      onUpdateSettings({ agentModel: '' });
                                    }}
                                    className="px-2 py-1.5 rounded border text-[11px] border-[#c8c6c4] dark:border-[#3b3a39] hover:bg-black/5 cursor-pointer shrink-0"
                                  >
                                    列表
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <div>
                            <div className="text-[11.5px] text-[#8a8886] mb-1">CLI 路径覆盖（可选）</div>
                            <input
                              type="text"
                              value={settings.agentCliPath || ''}
                              onChange={(e) => onUpdateSettings({ agentCliPath: e.target.value })}
                              placeholder="自动使用上方扫描路径"
                              className={`${inputCls} font-mono`}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Mode B: Dedicated API Key Provider Card */
                      <div className={cardCls}>
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[12.5px] font-semibold flex items-center gap-1.5">
                              <KeyRound className="w-3.5 h-3.5 text-[#2564cf]" />
                              <span>OpenAI 兼容 API Key 配置</span>
                            </div>
                            <div className="text-[11px] text-[#8a8886] mt-0.5">
                              独立于本地 CLI，直连云端大模型或本地兼容网关
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleTestAiApi}
                            disabled={agentApiTesting}
                            className="px-2.5 py-1 rounded text-[12px] bg-[#2564cf] text-white hover:bg-[#1e53b0] cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            {agentApiTesting ? '检测中…' : '测试连接'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-[#8a8886]">快速填入：</span>
                          {[
                            {
                              label: 'OpenAI',
                              url: 'https://api.openai.com/v1',
                              model: 'gpt-4o-mini',
                            },
                            {
                              label: 'DeepSeek',
                              url: 'https://api.deepseek.com/v1',
                              model: 'deepseek-chat',
                            },
                            {
                              label: '本地 Ollama v1',
                              url: 'http://127.0.0.1:11434/v1',
                              model: 'qwen3.6:27b',
                            },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setAgentApiTestResult(null);
                                onUpdateSettings({
                                  agentEngine: 'openai-api',
                                  agentApiBaseUrl: preset.url,
                                  agentModel: preset.model,
                                });
                              }}
                              className={`px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                                darkMode
                                  ? 'border-[#3b3a39] bg-[#1b1a19] hover:bg-[#323130]'
                                  : 'border-[#edebe9] bg-white hover:bg-[#f3f2f1]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <div className="text-[11.5px] text-[#8a8886] mb-1">API Base URL</div>
                            <input
                              type="text"
                              value={settings.agentApiBaseUrl || ''}
                              onChange={(e) =>
                                onUpdateSettings({ agentApiBaseUrl: e.target.value })
                              }
                              placeholder="https://api.openai.com/v1"
                              className={`${inputCls} font-mono`}
                            />
                          </div>
                          <div>
                            <div className="text-[11.5px] text-[#8a8886] mb-1">模型名称</div>
                            <input
                              type="text"
                              value={settings.agentModel || ''}
                              onChange={(e) => onUpdateSettings({ agentModel: e.target.value })}
                              placeholder="gpt-4o-mini / deepseek-chat"
                              className={`${inputCls} font-mono`}
                            />
                          </div>
                        </div>

                        <div>
                          <div className="text-[11.5px] text-[#8a8886] mb-1">API Key</div>
                          <div
                            className={`flex items-center rounded border px-2.5 py-1.5 ${
                              darkMode
                                ? 'bg-[#1b1a19] border-[#3b3a39]'
                                : 'bg-white border-[#c8c6c4]'
                            }`}
                          >
                            <input
                              type={showAgentApiKey ? 'text' : 'password'}
                              value={settings.agentApiKey || ''}
                              onChange={(e) =>
                                onUpdateSettings({ agentApiKey: e.target.value })
                              }
                              placeholder="sk-..."
                              className="flex-1 bg-transparent text-[12.5px] font-mono outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowAgentApiKey((v) => !v)}
                              className="p-0.5 text-[#8a8886] hover:text-current cursor-pointer"
                            >
                              {showAgentApiKey ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {agentApiTestResult && (
                          <div
                            className={`text-[12px] px-2.5 py-1.5 rounded ${
                              agentApiTestResult.ok
                                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                                : 'bg-red-500/12 text-red-600 dark:text-red-400'
                            }`}
                          >
                            {agentApiTestResult.text}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 3. Shared Security & Prompt Preferences */}
                    <div className={cardCls}>
                      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                        <ShieldAlert className="w-3.5 h-3.5 text-[#2564cf]" />
                        <span>操作权限与附加提示词</span>
                      </div>

                      <div>
                        <div className="text-[11.5px] text-[#8a8886] mb-1">任务变更确认策略</div>
                        <select
                          value={settings.agentConfirmMode || 'high-risk'}
                          onChange={(e) =>
                            onUpdateSettings({
                              agentConfirmMode: e.target.value as AgentConfirmMode,
                            })
                          }
                          className={`${inputCls} cursor-pointer`}
                        >
                          <option value="high-risk">
                            普通操作直接执行，高危操作（删除/清空/批量修改）前确认（推荐）
                          </option>
                          <option value="always">每次写入或修改任务前都显示确认卡片</option>
                          <option value="never">全自动直接执行（删除仍先进入回收站）</option>
                        </select>
                      </div>

                      <div>
                        <div className="text-[11.5px] text-[#8a8886] mb-1">自定义附加指令（可选）</div>
                        <textarea
                          rows={2}
                          value={settings.agentSystemPrompt || ''}
                          onChange={(e) =>
                            onUpdateSettings({ agentSystemPrompt: e.target.value })
                          }
                          placeholder="例如：拆解步骤控制在 3~5 步，工作任务优先放入「日常工作」清单…"
                          className={`${inputCls} resize-y`}
                        />
                      </div>

                      <div>
                        <div className="text-[11.5px] text-[#8a8886] mb-1">
                          AI 标签建议预取时机
                        </div>
                        <div className="flex flex-col gap-2">
                          <label className="flex items-center gap-2 text-[12px] cursor-pointer">
                            <input
                              type="radio"
                              name="tag-prefetch-mode"
                              checked={(settings.tagPrefetchMode || 'daily') === 'daily'}
                              onChange={() => onUpdateSettings({ tagPrefetchMode: 'daily' })}
                            />
                            <span>每天定时</span>
                            <input
                              type="time"
                              value={settings.tagPrefetchTime || '08:00'}
                              disabled={(settings.tagPrefetchMode || 'daily') !== 'daily'}
                              onChange={(e) => onUpdateSettings({ tagPrefetchTime: e.target.value })}
                              className={`${inputCls} !w-auto disabled:opacity-40`}
                            />
                          </label>
                          <label className="flex items-center gap-2 text-[12px] cursor-pointer">
                            <input
                              type="radio"
                              name="tag-prefetch-mode"
                              checked={settings.tagPrefetchMode === 'afterOpen'}
                              onChange={() => onUpdateSettings({ tagPrefetchMode: 'afterOpen' })}
                            />
                            <span>打开应用后</span>
                            <input
                              type="number"
                              min={0}
                              max={1440}
                              value={settings.tagPrefetchAfterOpenMinutes ?? 5}
                              disabled={settings.tagPrefetchMode !== 'afterOpen'}
                              onChange={(e) =>
                                onUpdateSettings({
                                  tagPrefetchAfterOpenMinutes: Math.max(
                                    0,
                                    Math.min(1440, Number(e.target.value) || 0)
                                  ),
                                })
                              }
                              className={`${inputCls} !w-20 disabled:opacity-40`}
                            />
                            <span>分钟</span>
                          </label>
                        </div>
                        <div className="text-[11px] text-[#8a8886] mt-1 leading-snug">
                          到点后后台为全部未完成任务预先生成标签建议；内容没变的任务不会重复生成
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {tab === 'api' && (
            <div className="space-y-4">
              {/* External App Integration HTTP API */}
              <div className="pb-2 border-b border-[#edebe9] dark:border-[#3b3a39]">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#2564cf] uppercase mb-1">
                  <Webhook className="w-3.5 h-3.5" />
                  <span>应用外部接口（本地 REST API）</span>
                </div>
                <div className="text-[12px] text-[#8a8886] mb-1.5">
                  供外部脚本或第三方工具读写本应用待办（与 AI 助手的模型 API Key 无关）。
                </div>
                {toggleRow(
                  '启用本地 REST API',
                  '允许外部程序通过本地 HTTP 接口读取、增删改待办事项',
                  settings.apiEnabled ?? true,
                  (v) => onUpdateSettings({ apiEnabled: v })
                )}

                <div className="mt-2 space-y-2">
                  <div className="text-[12px] text-[#8a8886]">API 基地址（修改后界面实时自动同步）</div>
                  <div className="flex items-center gap-2">
                    <code
                      className={`flex-1 px-2.5 py-1.5 rounded text-[12px] font-mono border truncate ${
                        darkMode
                          ? 'bg-[#1b1a19] border-[#3b3a39] text-[#78a5f2]'
                          : 'bg-[#faf9f8] border-[#edebe9] text-[#2564cf]'
                      }`}
                    >
                      {apiBaseUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText('api-url', apiBaseUrl)}
                      className={`px-2.5 py-1.5 rounded text-[12px] border flex items-center gap-1 cursor-pointer ${
                        darkMode
                          ? 'border-[#3b3a39] hover:bg-[#323130]'
                          : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
                      }`}
                    >
                      {copiedId === 'api-url' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === 'api-url' ? '已复制' : '复制'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTestApi}
                      disabled={testing}
                      className="px-2.5 py-1.5 rounded text-[12px] bg-[#2564cf] text-white hover:bg-[#1e53b0] cursor-pointer shrink-0"
                    >
                      {testing ? '检测中...' : '测试连接'}
                    </button>
                  </div>

                  {testResult && (
                    <div
                      className={`text-[12px] px-2.5 py-1.5 rounded ${
                        testResult.ok
                          ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                          : 'bg-red-500/12 text-red-600 dark:text-red-400'
                      }`}
                    >
                      {testResult.text}
                    </div>
                  )}
                </div>
              </div>

              {/* Optional API Key */}
              <div className="pb-3 border-b border-[#edebe9] dark:border-[#3b3a39] space-y-2">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#2564cf] uppercase">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>API 访问密钥（可选）</span>
                </div>
                <div className="text-[12px] text-[#8a8886]">
                  留空表示本机免密访问；设置密钥后，调用 /api/v1/* 需携带请求头 X-API-Key 或 Bearer Token。
                </div>

                <div className="flex items-center gap-1.5">
                  <div
                    className={`flex-1 flex items-center rounded border px-2.5 py-1.5 ${
                      darkMode
                        ? 'bg-[#1b1a19] border-[#3b3a39]'
                        : 'bg-[#faf9f8] border-[#c8c6c4]'
                    }`}
                  >
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={settings.apiKey || ''}
                      onChange={(e) => onUpdateSettings({ apiKey: e.target.value })}
                      placeholder="未设置（本机免密）"
                      className="flex-1 bg-transparent text-[12px] font-mono outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="p-0.5 text-[#8a8886] hover:text-current cursor-pointer"
                    >
                      {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={generateRandomKey}
                    title="生成随机密钥"
                    className={`px-2.5 py-1.5 rounded text-[12px] border flex items-center gap-1 cursor-pointer ${
                      darkMode
                        ? 'border-[#3b3a39] hover:bg-[#323130]'
                        : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>生成</span>
                  </button>

                  {settings.apiKey && (
                    <>
                      <button
                        type="button"
                        onClick={() => copyText('api-key', settings.apiKey)}
                        className={`px-2 py-1.5 rounded text-[12px] border cursor-pointer ${
                          darkMode
                            ? 'border-[#3b3a39] hover:bg-[#323130]'
                            : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
                        }`}
                      >
                        {copiedId === 'api-key' ? '已复制' : '复制'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ apiKey: '' })}
                        className="px-2 py-1.5 rounded text-[12px] text-[#d13438] hover:bg-red-500/10 cursor-pointer"
                      >
                        清空
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* CLI Quick Reference */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#2564cf] uppercase">
                    <Terminal className="w-3.5 h-3.5" />
                    <span>todo CLI 命令行（类似 Obsidian CLI）</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText('agent-prompt', agentPromptText)}
                    className="px-2.5 py-1 rounded text-[12px] bg-[#2564cf]/10 text-[#2564cf] dark:text-[#78a5f2] hover:bg-[#2564cf]/20 font-medium cursor-pointer flex items-center gap-1"
                  >
                    {copiedId === 'agent-prompt' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'agent-prompt' ? '已复制接入说明' : '复制 AI Agent 接入说明'}</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {CLI_EXAMPLES.map((item) => (
                    <div
                      key={item.cmd}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-[12px] ${
                        darkMode
                          ? 'bg-[#1b1a19] border-[#3b3a39]'
                          : 'bg-[#faf9f8] border-[#edebe9]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-[#8a8886]">{item.label}</div>
                        <code className="font-mono text-[11.5px] block truncate">{item.cmd}</code>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(item.cmd, item.cmd)}
                        className="p-1.5 rounded hover:bg-black/10 text-[#8a8886] cursor-pointer shrink-0"
                        title="复制命令"
                      >
                        {copiedId === item.cmd ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'data' && (
            <div className="space-y-4">
              {/* Active Todo Folder Card */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-[12px] font-semibold text-[#2564cf] uppercase">
                    统一本地存储目录（Todo 文件夹）
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenTodoFolder}
                    className="flex items-center gap-1 px-2 py-1 rounded text-[12px] bg-[#2564cf]/10 text-[#2564cf] dark:text-[#78a5f2] hover:bg-[#2564cf]/20 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>打开文件夹</span>
                  </button>
                </div>

                <div
                  className={`p-3 rounded text-[12px] flex items-start gap-2.5 border ${
                    darkMode
                      ? 'bg-[#1b1a19] border-[#3b3a39]'
                      : 'bg-[#faf9f8] border-[#edebe9]'
                  }`}
                >
                  <HardDrive className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-1 break-all">
                    <div className="font-medium">
                      零云端 · 数据与附件统一存放在 Todo 文件夹
                      {storageInfo?.isCustom && (
                        <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] bg-[#2564cf]/15 text-[#2564cf] dark:text-[#78a5f2]">
                          已自定义
                        </span>
                      )}
                    </div>
                    <div className="text-[#8a8886]">
                      📁 根目录：<span className="font-mono">{storageInfo?.todoDir || dbPath}</span>
                    </div>
                    <div className="text-[#8a8886]">
                      📄 数据库：<span className="font-mono">{storageInfo?.dbFile || dbPath}</span>
                    </div>
                    <div className="text-[#8a8886]">
                      📎 附件目录：
                      <span className="font-mono">{storageInfo?.attachmentsDir || 'Todo\\attachments'}</span>
                      {storageInfo !== null && `（${storageInfo.attachmentCount} 个文件）`}
                    </div>
                  </div>
                </div>
              </div>

              {/* Custom Path Selector */}
              <div className="space-y-2 pt-2 border-t border-[#edebe9] dark:border-[#3b3a39]">
                <div className="text-[12px] font-semibold text-[#2564cf] uppercase">
                  自定义存储路径
                </div>
                <div className="text-[12px] text-[#8a8886]">
                  选择或输入任意本地目录（如 <code className="font-mono">D:\MyFiles</code>），系统会自动在该目录下创建统一的 <code className="font-mono">Todo</code> 文件夹来保存任务数据库与所有上传的附件。
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customPathInput}
                    onChange={(e) => setCustomPathInput(e.target.value)}
                    placeholder="例如 D:\Documents 或 D:\Documents\Todo"
                    className={`flex-1 px-2.5 py-1.5 rounded border text-[12px] font-mono outline-none ${
                      darkMode
                        ? 'bg-[#1b1a19] border-[#3b3a39] text-white'
                        : 'bg-white border-[#c8c6c4] text-[#323130]'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={storageBusy}
                    onClick={handlePickFolder}
                    className={`px-2.5 py-1.5 rounded text-[12px] border flex items-center gap-1 cursor-pointer shrink-0 ${
                      darkMode
                        ? 'border-[#3b3a39] hover:bg-[#323130]'
                        : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>浏览...</span>
                  </button>
                </div>

                {customPathInput.trim() && (
                  <div className="text-[11px] text-[#8a8886] break-all">
                    目标路径预览：<span className="font-mono text-[#2564cf] dark:text-[#78a5f2]">{computePreviewTodoDir(customPathInput)}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={storageBusy}
                    onClick={() => handleApplyCustomPath('migrate')}
                    className="px-3 py-1.5 rounded text-[12px] font-medium bg-[#2564cf] text-white hover:bg-[#1e53b0] cursor-pointer disabled:opacity-60"
                  >
                    {storageBusy ? '处理中...' : '保存路径并迁移当前数据与附件'}
                  </button>
                  <button
                    type="button"
                    disabled={storageBusy}
                    onClick={() => handleApplyCustomPath('use-existing')}
                    title="如果目标 Todo 文件夹已有旧数据，直接加载而不覆盖"
                    className={`px-2.5 py-1.5 rounded text-[12px] border cursor-pointer ${
                      darkMode
                        ? 'border-[#3b3a39] hover:bg-[#323130]'
                        : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
                    }`}
                  >
                    直接加载目标目录已有数据
                  </button>
                  {storageInfo?.isCustom && (
                    <button
                      type="button"
                      disabled={storageBusy}
                      onClick={handleResetStoragePath}
                      className="px-2.5 py-1.5 rounded text-[12px] text-[#d13438] hover:bg-red-500/10 cursor-pointer"
                    >
                      恢复默认路径
                    </button>
                  )}
                </div>

                {storageMsg && (
                  <div
                    className={`text-[12px] px-2.5 py-1.5 rounded break-all ${
                      storageMsg.ok
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/12 text-red-600 dark:text-red-400'
                    }`}
                  >
                    {storageMsg.text}
                  </div>
                )}
              </div>

              {/* Backup & Reset */}
              <div className="flex items-center gap-2 pt-3 border-t border-[#edebe9] dark:border-[#3b3a39]">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] bg-[#2564cf] text-white hover:bg-[#1e53b0] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  导出 JSON 备份
                </button>
                {confirmReset ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmReset(false);
                        onResetDemo();
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded text-[12px] bg-[#d13438] text-white hover:bg-[#b0262a] cursor-pointer"
                    >
                      确认覆盖重置
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className={`px-2.5 py-1.5 rounded text-[12px] border cursor-pointer ${
                        darkMode ? 'border-[#3b3a39] hover:bg-[#323130]' : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
                      }`}
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] border cursor-pointer ${
                      darkMode
                        ? 'border-[#3b3a39] hover:bg-[#323130]'
                        : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    重置示例数据
                  </button>
                )}
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface AttachmentPreviewModalProps {
  attachment: TaskAttachment | null;
  darkMode: boolean;
  onClose: () => void;
}

interface ExcelSheetPreview {
  name: string;
  rows: string[][];
  totalRows: number;
  truncated?: boolean;
}

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  attachment,
  darkMode,
  onClose,
}) => {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [excelSheets, setExcelSheets] = useState<ExcelSheetPreview[] | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [wordHtml, setWordHtml] = useState<string | null>(null);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [imgZoom, setImgZoom] = useState(1);
  const [imgRotate, setImgRotate] = useState(0);

  const lowerName = attachment?.name.toLowerCase() || '';
  const isImage = Boolean(
    attachment &&
      (attachment.mimeType?.startsWith('image/') ||
        /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i.test(lowerName))
  );
  const isPdf = Boolean(
    attachment && (attachment.mimeType === 'application/pdf' || lowerName.endsWith('.pdf'))
  );
  const isExcel = Boolean(
    attachment && /\.(xlsx|xls|xlsm|xlsb|ods|csv)$/i.test(lowerName)
  );
  const isWord = Boolean(attachment && /\.(docx|doc)$/i.test(lowerName));
  const isText = Boolean(
    attachment &&
      !isExcel &&
      !isWord &&
      (attachment.mimeType?.startsWith('text/') ||
        /\.(txt|md|markdown|json|log|js|ts|tsx|jsx|py|yaml|yml|xml|html|css|sql|ini|conf|sh|bat|ps1)$/i.test(
          lowerName
        ))
  );

  useEffect(() => {
    setTextContent(null);
    setExcelSheets(null);
    setActiveSheetIdx(0);
    setWordHtml(null);
    setPreviewNotice(null);
    setImgZoom(1);
    setImgRotate(0);
    if (!attachment || !attachment.storedName) return;

    if (isText) {
      setLoading(true);
      fetch(`/api/attachments-text?path=${encodeURIComponent(attachment.storedName)}`)
        .then((r) => r.json())
        .then((d) => {
          if (typeof d.content === 'string') setTextContent(d.content);
          else if (d.error) setPreviewNotice(d.error);
        })
        .catch(() => setPreviewNotice('读取文本文件失败'))
        .finally(() => setLoading(false));
      return;
    }

    if (isExcel || isWord) {
      setLoading(true);
      fetch(`/api/attachments-preview?path=${encodeURIComponent(attachment.storedName)}`)
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
          return d;
        })
        .then((d) => {
          if (d.kind === 'excel' && Array.isArray(d.sheets)) {
            setExcelSheets(d.sheets);
          } else if (d.kind === 'word' && typeof d.html === 'string') {
            setWordHtml(d.html);
          } else {
            setPreviewNotice(d.message || '该文件暂不支持直接预览');
          }
        })
        .catch((err) => {
          setPreviewNotice(err instanceof Error ? err.message : '解析文件预览失败');
        })
        .finally(() => setLoading(false));
    }
  }, [attachment, isText, isExcel, isWord]);

  if (!attachment) return null;

  const activeSheet = excelSheets?.[activeSheetIdx] || null;
  const wideModal = isExcel || isWord || isPdf || isImage;

  // Rebuild the file URL from storedName with proper encoding. Older stored
  // `url` values left characters like `#` (fragment) raw, which truncates the
  // query and makes the preview report "附件不存在".
  const fileUrl = attachment.storedName
    ? `/api/attachments-file?path=${encodeURIComponent(
        attachment.storedName.replace(/\\/g, '/')
      )}`
    : attachment.url || '';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${
          wideModal ? 'max-w-[960px]' : 'max-w-[760px]'
        } max-h-[88vh] rounded-[8px] shadow-2xl border flex flex-col overflow-hidden animate-modal-panel ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div
          className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-[14px] truncate flex items-center gap-2">
              {isExcel && <FileSpreadsheet className="w-4 h-4 text-[#107c41] shrink-0" />}
              {isWord && <FileText className="w-4 h-4 text-[#2564cf] shrink-0" />}
              <span className="truncate">{attachment.name}</span>
            </div>
            <div className="text-[11px] text-[#8a8886]">
              {attachment.mimeType} · {formatFileSize(attachment.size)}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isImage && (
              <div
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[11.5px] mr-1 ${
                  darkMode ? 'bg-[#1b1a19] border-[#3b3a39]' : 'bg-[#faf9f8] border-[#e1dfdd]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setImgZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
                  title="缩小"
                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImgZoom(1);
                    setImgRotate(0);
                  }}
                  title="重置缩放与旋转"
                  className="px-1.5 py-0.5 rounded hover:bg-black/10 cursor-pointer min-w-[44px] text-center"
                >
                  {Math.round(imgZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setImgZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  title="放大"
                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setImgRotate((r) => (r + 90) % 360)}
                  title="顺时针旋转 90°"
                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <a
              href={fileUrl}
              download={attachment.name}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-[12px] bg-[#2564cf] text-white hover:bg-[#1e53b0]"
            >
              <Download className="w-3.5 h-3.5" />
              下载
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:bg-black/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className={`flex-1 min-h-[300px] overflow-auto ${
            isExcel ? 'flex flex-col p-0' : 'p-4 flex items-center justify-center'
          } ${darkMode ? 'bg-[#1b1a19]/60' : 'bg-[#faf9f8]'}`}
        >
          {loading ? (
            <div className="m-auto text-[13px] text-[#8a8886]">正在解析文件内容...</div>
          ) : isImage ? (
            <div className="w-full h-[70vh] overflow-auto flex items-center justify-center">
              <img
                src={fileUrl}
                alt={attachment.name}
                style={{
                  transform: `scale(${imgZoom}) rotate(${imgRotate}deg)`,
                  transition: 'transform 160ms ease-out',
                }}
                className="max-w-full max-h-[68vh] object-contain rounded shadow-sm select-none"
              />
            </div>
          ) : isPdf ? (
            <iframe
              src={fileUrl}
              title={attachment.name}
              className="w-full h-[72vh] rounded border-0 bg-white"
            />
          ) : isExcel && excelSheets ? (
            <div className="flex-1 min-h-0 flex flex-col">
              {/* Sheet Tabs */}
              <div
                className={`px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0 ${
                  darkMode ? 'bg-[#201f1e] border-[#3b3a39]' : 'bg-white border-[#edebe9]'
                }`}
              >
                <div className="flex items-center gap-1 overflow-x-auto">
                  {excelSheets.map((sh, idx) => (
                    <button
                      key={sh.name}
                      type="button"
                      onClick={() => setActiveSheetIdx(idx)}
                      className={`px-2.5 py-1 rounded text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        idx === activeSheetIdx
                          ? 'bg-[#107c41] text-white'
                          : darkMode
                          ? 'text-[#d2d0ce] hover:bg-[#323130]'
                          : 'text-[#605e5c] hover:bg-[#f3f2f1]'
                      }`}
                    >
                      {sh.name}
                    </button>
                  ))}
                </div>
                {activeSheet && (
                  <span className="text-[11px] text-[#8a8886] shrink-0">
                    {activeSheet.truncated
                      ? `共 ${activeSheet.totalRows} 行（预览前 ${activeSheet.rows.length} 行）`
                      : `共 ${activeSheet.totalRows} 行`}
                  </span>
                )}
              </div>

              {/* Spreadsheet Grid */}
              <div className="flex-1 min-h-0 overflow-auto p-3">
                {!activeSheet || activeSheet.rows.length === 0 ? (
                  <div className="text-center py-14 text-[13px] text-[#8a8886]">该工作表为空</div>
                ) : (
                  <table
                    className={`border-collapse text-[12px] min-w-full ${
                      darkMode ? 'bg-[#252423] text-[#f3f2f1]' : 'bg-white text-[#323130]'
                    }`}
                  >
                    <tbody>
                      {activeSheet.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={
                            rIdx === 0
                              ? darkMode
                                ? 'bg-[#2f2e2d] font-semibold sticky top-0 z-10'
                                : 'bg-[#f3f2f1] font-semibold sticky top-0 z-10'
                              : rIdx % 2 === 1
                              ? darkMode
                                ? 'bg-[#252423]'
                                : 'bg-white'
                              : darkMode
                              ? 'bg-[#201f1e]'
                              : 'bg-[#faf9f8]'
                          }
                        >
                          <td
                            className={`px-2 py-1 border text-center text-[11px] text-[#8a8886] select-none w-10 ${
                              darkMode ? 'border-[#3b3a39]' : 'border-[#e1dfdd]'
                            }`}
                          >
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              title={cell}
                              className={`px-2.5 py-1.5 border max-w-[260px] truncate whitespace-nowrap ${
                                darkMode ? 'border-[#3b3a39]' : 'border-[#e1dfdd]'
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : isWord && wordHtml !== null ? (
            <div className="w-full h-[72vh] overflow-auto">
              <div
                className={`max-w-[780px] mx-auto px-8 py-6 rounded-md border shadow-xs text-[14px] leading-[1.7] [&_h1]:text-[20px] [&_h1]:font-bold [&_h1]:mt-4 [&_h1]:mb-2 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-[15px] [&_h3]:font-semibold [&_h3]:mt-3 [&_h3]:mb-1.5 [&_p]:mb-2.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-2.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-2.5 [&_li]:mb-1 [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:font-semibold [&_td]:border [&_td]:px-2.5 [&_td]:py-1.5 [&_blockquote]:border-l-4 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:my-2 [&_img]:max-w-full [&_img]:rounded ${
                  darkMode
                    ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1] [&_th]:border-[#484644] [&_td]:border-[#484644] [&_th]:bg-[#323130]'
                    : 'bg-white border-[#e1dfdd] text-[#201f1e] [&_th]:border-[#d2d0ce] [&_td]:border-[#d2d0ce] [&_th]:bg-[#f3f2f1]'
                }`}
                dangerouslySetInnerHTML={{
                  __html: wordHtml || '<p class="text-[#8a8886]">（文档内容为空）</p>',
                }}
              />
            </div>
          ) : isText ? (
            <pre
              className={`w-full h-full max-h-[72vh] overflow-auto p-4 rounded border text-[12.5px] whitespace-pre-wrap break-words font-mono ${
                darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-white border-[#e1dfdd]'
              }`}
            >
              {textContent ?? previewNotice ?? '无法在线预览此文本文件，请点击右上角下载查看。'}
            </pre>
          ) : (
            <div className="text-center space-y-2.5 text-[13px] text-[#8a8886] px-4">
              <div>{previewNotice || '该文件类型暂不支持直接内嵌预览'}</div>
              <a
                href={fileUrl}
                download={attachment.name}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2564cf] text-white"
              >
                <Download className="w-4 h-4" />
                点击下载到本地打开
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ListEmojiModalProps {
  list: TodoList | null;
  darkMode: boolean;
  onClose: () => void;
  onSelectEmoji: (listId: string, emoji: string | undefined) => void;
}

const EMOJI_PRESETS = [
  '📋', '☀️', '💼', '🏡', '🛒', '📚', '💡', '🎯',
  '✈️', '🏥', '💰', '🎉', '🏋️', '🍳', '🎵', '🛠️',
  '📌', '🧾', '🗂️', '🌱', '❤️', '⭐', '🔥', '🚀',
];

export const ListEmojiModal: React.FC<ListEmojiModalProps> = ({
  list,
  darkMode,
  onClose,
  onSelectEmoji,
}) => {
  if (!list) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[320px] rounded-[6px] shadow-2xl border p-4 animate-modal-panel ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className="flex items-center justify-between mb-3">
          <span className="font-semibold text-[14px]">选择“{list.displayName}”图标</span>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-6 gap-1.5">
          {EMOJI_PRESETS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                onSelectEmoji(list.id, em);
                onClose();
              }}
              className={`h-9 rounded text-[18px] flex items-center justify-center cursor-pointer transition-transform duration-150 hover:scale-120 active:scale-95 ${
                darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
              }`}
            >
              {em}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onSelectEmoji(list.id, undefined);
            onClose();
          }}
          className={`mt-3 w-full py-1.5 rounded text-[12px] border cursor-pointer ${
            darkMode ? 'border-[#3b3a39] hover:bg-[#323130]' : 'border-[#edebe9] hover:bg-[#f3f2f1]'
          }`}
        >
          恢复默认列表图标
        </button>
      </div>
    </div>
  );
};

interface RenameListModalProps {
  list: { id: string; displayName: string } | null;
  darkMode: boolean;
  modalTitle?: string;
  placeholder?: string;
  onClose: () => void;
  onConfirm: (id: string, newName: string) => void;
}

export const RenameListModal: React.FC<RenameListModalProps> = ({
  list,
  darkMode,
  modalTitle = '重命名列表',
  placeholder = '输入列表名称',
  onClose,
  onConfirm,
}) => {
  const [name, setName] = useState('');

  useEffect(() => {
    if (list) setName(list.displayName);
  }, [list]);

  if (!list) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onConfirm(list.id, name.trim());
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[360px] rounded-[6px] shadow-2xl border p-4 animate-modal-panel ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className="flex items-center justify-between mb-3">
          <span className="font-semibold text-[15px]">{modalTitle}</span>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={placeholder}
          className={`w-full px-3 py-2 rounded border text-[14px] outline-none ${
            darkMode
              ? 'bg-[#1b1a19] border-[#78a5f2] text-white'
              : 'bg-white border-[#2564cf] text-[#323130]'
          }`}
        />

        <div className="flex justify-end gap-2 mt-4">
          <button
            type="button"
            onClick={onClose}
            className={`px-3 py-1.5 rounded text-[13px] border cursor-pointer ${
              darkMode ? 'border-[#3b3a39] hover:bg-[#323130]' : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
            }`}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="px-3.5 py-1.5 rounded text-[13px] bg-[#2564cf] text-white hover:bg-[#1e53b0] cursor-pointer disabled:opacity-50"
          >
            保存
          </button>
        </div>
      </form>
    </div>
  );
};

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmText?: string;
  darkMode: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  confirmText = '删除',
  darkMode,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[360px] rounded-[6px] shadow-2xl border p-4 animate-modal-panel ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className="font-semibold text-[15px] mb-2">{title}</div>
        <div className="text-[13px] text-[#8a8886] mb-4 leading-relaxed">{message}</div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`px-3 py-1.5 rounded text-[13px] border cursor-pointer ${
              darkMode ? 'border-[#3b3a39] hover:bg-[#323130]' : 'border-[#c8c6c4] hover:bg-[#f3f2f1]'
            }`}
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3.5 py-1.5 rounded text-[13px] bg-[#d13438] text-white hover:bg-[#b0262a] cursor-pointer"
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

interface NoteEditorModalProps {
  task: TodoTask | null;
  darkMode: boolean;
  accentColor?: string;
  /** Bounding box of the button that opened the editor; used as the zoom origin. */
  originRect?: { x: number; y: number; width: number; height: number } | null;
  onClose: () => void;
  onUpdateBody: (body: string) => void;
  /** Needed to persist note snapshots; takes the task id so saving still works while closing. */
  onUpdateTaskFor?: (taskId: string, patch: Partial<TodoTask>) => void;
  /** When to auto-save a note version snapshot. */
  snapshotMode?: NoteSnapshotMode;
  /** Snapshot retention in days (Obsidian-style); 0 = forever. */
  snapshotRetentionDays?: number;
  /** Cap on snapshot storage in MB; 0 = unlimited. */
  snapshotSizeLimitMb?: number;
}

export const NoteEditorModal: React.FC<NoteEditorModalProps> = ({
  task,
  darkMode,
  accentColor = '#2564cf',
  originRect,
  onClose,
  onUpdateBody,
  onUpdateTaskFor,
  snapshotMode = 'onClose',
  snapshotRetentionDays = 30,
  snapshotSizeLimitMb = 0,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [panelOrigin, setPanelOrigin] = useState('50% 50%');
  const [closing, setClosing] = useState(false);
  const [initialBody, setInitialBody] = useState('');
  const [copied, setCopied] = useState(false);
  const [polishing, setPolishing] = useState(false);
  // Undo snapshots are kept per task: the modal instance is reused when another task
  // is opened, and a single shared slot both leaked across tasks and lost the undo.
  const polishUndo = useSyncExternalStore(subscribePolishUndo, getPolishUndoSnapshot);
  const currentPolishUndo = task ? polishUndo[task.id]?.note : undefined;
  const bodyUndo = useFieldUndo(task?.body ?? '', (next) => onUpdateBody(next));

  // Note snapshots live on the task itself (max 5), so they survive closing the editor
  // and even restarting the app.
  /** 备注格式工具条：对选区套用 Markdown 风格格式。 */
  const applyFormat = (
    kind:
      | 'bold' | 'italic' | 'strike' | 'code' | 'h1' | 'h2' | 'quote'
      | 'list' | 'num' | 'todo' | 'hr' | 'link' | 'date' | 'time' | 'clear'
  ) => {
    const el = textareaRef.current;
    const body = task?.body || '';
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const selected = body.slice(start, end);
    const atLineStart = start === 0 || body[start - 1] === '\n';
    const wrap = (mark: string, placeholder: string) => {
      const text = selected || placeholder;
      onUpdateBody(`${body.slice(0, start)}${mark}${text}${mark}${body.slice(end)}`);
      return start + mark.length + text.length + mark.length;
    };
    const prefix = (pre: string) => {
      const lead = atLineStart ? pre : '\n' + pre;
      onUpdateBody(`${body.slice(0, start)}${lead}${selected}${body.slice(end)}`);
      return start + lead.length + selected.length;
    };
    let caret = end;
    if (kind === 'bold') caret = wrap('**', '文本');
    else if (kind === 'italic') caret = wrap('*', '文本');
    else if (kind === 'strike') caret = wrap('~~', '文本');
    else if (kind === 'code') caret = wrap('`', '代码');
    else if (kind === 'h1') caret = prefix('# ');
    else if (kind === 'h2') caret = prefix('## ');
    else if (kind === 'quote') caret = prefix('> ');
    else if (kind === 'list') caret = prefix('- ');
    else if (kind === 'num') caret = prefix('1. ');
    else if (kind === 'todo') caret = prefix('- [ ] ');
    else if (kind === 'hr') {
      const lead = atLineStart ? '---\n' : '\n---\n';
      onUpdateBody(`${body.slice(0, start)}${lead}${body.slice(end)}`);
      caret = start + lead.length;
    } else if (kind === 'link') {
      const text = selected || '链接文字';
      onUpdateBody(`${body.slice(0, start)}[${text}](url)${body.slice(end)}`);
      caret = start + text.length + 3;
    } else if (kind === 'time') {
      const now = new Date();
      const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      onUpdateBody(`${body.slice(0, start)}${stamp}${body.slice(end)}`);
      caret = start + stamp.length;
    } else if (kind === 'date') {
      const now = new Date();
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      onUpdateBody(`${body.slice(0, start)}${stamp}${body.slice(end)}`);
      caret = start + stamp.length;
    } else {
      const next = body
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/~~(.+?)~~/g, '$1')
        .replace(/(^|\n)#{1,6}\s/g, '$1')
        .replace(/(^|\n)>\s/g, '$1')
        .replace(/(^|\n)(- \[ \] |- |\d+\. )/g, '$1')
        .replace(/`(.+?)`/g, '$1');
      onUpdateBody(next);
      caret = next.length;
    }
    window.requestAnimationFrame(() => {
      const input = textareaRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  };

  const [historyOpen, setHistoryOpen] = useState(false);
  const bodyRef = useRef('');
  bodyRef.current = task?.body || '';
  const taskRef = useRef(task);
  taskRef.current = task;
  const lastBodyRef = useRef<{ taskId: string; body: string } | null>(null);
  if (task && (task.body || '').trim()) lastBodyRef.current = { taskId: task.id, body: task.body };
  // Keep the newest known snapshot list: after closing, `task` is null and we must not
  // overwrite the existing history with a single-item list.
  const lastSnapshotsRef = useRef<NoteSnapshot[]>([]);
  if (task) lastSnapshotsRef.current = task.bodySnapshots || [];
  const noteSnapshots = task?.bodySnapshots || [];

  const saveSnapshotFor = (taskId: string, text: string) => {
    if (!onUpdateTaskFor || !taskId) return;
    const value = (text || '').trim();
    if (!value) return;
    const currentTask = taskRef.current;
    const list =
      currentTask && currentTask.id === taskId
        ? currentTask.bodySnapshots || []
        : lastSnapshotsRef.current;
    if (list[0]?.text === value) return;
    // Retention: 0 天 = 一直保存；超过天数或超过存储上限时从最旧的开始丢弃。
    const cutoff =
      snapshotRetentionDays > 0
        ? Date.now() - snapshotRetentionDays * 24 * 60 * 60 * 1000
        : 0;
    const kept = list.filter((s) => {
      const at = Date.parse(s.at);
      return Number.isNaN(at) || at >= cutoff;
    });
    let next = [{ at: new Date().toISOString(), text: value }, ...kept];
    if (snapshotSizeLimitMb > 0) {
      const limitBytes = snapshotSizeLimitMb * 1024 * 1024;
      let size = 0;
      const trimmed: typeof next = [];
      for (const snap of next) {
        size += JSON.stringify(snap).length;
        if (size > limitBytes) break;
        trimmed.push(snap);
      }
      next = trimmed;
    }
    lastSnapshotsRef.current = next;
    onUpdateTaskFor(taskId, { bodySnapshots: next });
  };
  const saveSnapshot = (text: string) => {
    if (task) saveSnapshotFor(task.id, text);
  };

  // The editor stays mounted with `task=null` when closed, so watch the id transition
  // and persist the last version of the task that was open.
  const prevTaskIdRef = useRef<string | null>(null);
  useEffect(() => {
    const currentId = task?.id ?? null;
    const prevId = prevTaskIdRef.current;
    if (prevId && prevId !== currentId && snapshotMode !== 'off') {
      const last = lastBodyRef.current;
      if (last && last.taskId === prevId) saveSnapshotFor(prevId, last.body);
    }
    prevTaskIdRef.current = currentId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);

  useEffect(() => {
    if (snapshotMode === 'off' || snapshotMode === 'onClose') return;
    const minutes = snapshotMode === '1m' ? 1 : snapshotMode === '5m' ? 5 : 15;
    const timer = window.setInterval(() => saveSnapshot(bodyRef.current), minutes * 60 * 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, snapshotMode]);

  // Reset the closing flag whenever a different task opens the editor,
  // otherwise a previously-closed modal keeps the exit animation (opacity 0).
  useEffect(() => {
    if (!task) {
      setClosing(false);
      return;
    }
    setClosing(false);
    setPolishing(false);
    const panel = panelRef.current;
    if (!panel || !originRect) return;
    const rect = panel.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((originRect.x + originRect.width / 2 - rect.left) / rect.width) * 100;
    const y = ((originRect.y + originRect.height / 2 - rect.top) / rect.height) * 100;
    setPanelOrigin(`${Math.max(-20, Math.min(120, x))}% ${Math.max(-20, Math.min(120, y))}%`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);

  const requestClose = () => {
    if (closing) return;
    // Snapshots are written by the task-id effect below, so closing saves exactly once.
    setClosing(true);
    window.setTimeout(() => onClose(), 190);
  };

  useEffect(() => {
    if (!task) return;
    setInitialBody(task.body);
    setCopied(false);
    const timer = window.setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    }, 30);
    return () => window.clearTimeout(timer);
    // Only reset initial snapshot when opening for a task ID
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);

  if (!task) return null;

  const noteLinks = extractUrls(task.body);
  const lineCount = task.body ? task.body.split(/\r\n|\r|\n/).length : 0;
  const isDirty = task.body !== initialBody;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(task.body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePolish = async () => {
    if (polishing || !task.body.trim()) return;
    const original = task.body;
    const ownerId = task.id;
    setPolishing(true);
    const polished = await polishText(original, 'note');
    setPolishing(false);
    if (!polished || polished === original) return;
    rememberPolishUndo(ownerId, 'note', original);
    onUpdateBody(polished);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 sm:p-6 animate-modal-backdrop"
      onClick={requestClose}
    >
      <div
        ref={panelRef}
        style={{ transformOrigin: panelOrigin }}
        className={`w-full max-w-[780px] h-[76vh] max-h-[680px] rounded-xl shadow-2xl border flex flex-col overflow-hidden ${
          closing ? 'animate-note-zoom-out' : 'animate-note-zoom-in'
        } ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-3 px-5 py-3.5 border-b shrink-0 ${
            darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${accentColor}1f`, color: accentColor }}
            >
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold leading-tight">任务备注</div>
              <div className="text-[12px] text-[#8a8886] truncate mt-0.5">
                {task.title || '无标题任务'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isDirty && (
              <button
                type="button"
                onClick={() => onUpdateBody(initialBody)}
                title="恢复到打开前的内容"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] transition-colors cursor-pointer ${
                  darkMode ? 'hover:bg-[#323130] text-[#c8c6c4]' : 'hover:bg-[#f3f2f1] text-[#605e5c]'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>恢复</span>
              </button>
            )}
            <button
              type="button"
              onClick={handlePolish}
              disabled={polishing || !task.body.trim()}
              title="AI 润色备注"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                darkMode ? 'hover:bg-[#323130] text-[#c8c6c4]' : 'hover:bg-[#f3f2f1] text-[#605e5c]'
              }`}
            >
              {polishing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>润色</span>
            </button>
            {currentPolishUndo !== undefined && (
              <button
                type="button"
                onClick={() => {
                  onUpdateBody(currentPolishUndo);
                  forgetPolishUndo(task.id, 'note');
                }}
                title="撤销润色，恢复原文"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] transition-colors cursor-pointer ${
                  darkMode ? 'hover:bg-[#323130] text-[#c8c6c4]' : 'hover:bg-[#f3f2f1] text-[#605e5c]'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>撤销润色</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              title="备注快照（历史版本）"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] transition-colors cursor-pointer ${
                darkMode ? 'hover:bg-[#323130] text-[#c8c6c4]' : 'hover:bg-[#f3f2f1] text-[#605e5c]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>快照{noteSnapshots.length ? `(${noteSnapshots.length})` : ''}</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!task.body}
              title="复制全部备注"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                darkMode ? 'hover:bg-[#323130] text-[#c8c6c4]' : 'hover:bg-[#f3f2f1] text-[#605e5c]'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#107c10]" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>复制</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={requestClose}
              title="关闭 (Esc)"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Editor body */}
        <div className="flex-1 min-h-0 flex flex-col px-5 py-4">
          {/* 格式工具条（仅放大编辑时显示） */}
          <div className="flex flex-wrap items-center gap-0.5 mb-2 text-[#8a8886]">
            <button type="button" onClick={() => applyFormat('h1')} title="标题1" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">H1</button>
            <button type="button" onClick={() => applyFormat('h2')} title="标题2" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">H2</button>
            <button type="button" onClick={() => applyFormat('bold')} title="加粗" className="px-1.5 py-0.5 rounded text-[11px] font-bold hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">B</button>
            <button type="button" onClick={() => applyFormat('italic')} title="斜体" className="px-1.5 py-0.5 rounded text-[11px] italic hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">I</button>
            <button type="button" onClick={() => applyFormat('strike')} title="删除线" className="px-1.5 py-0.5 rounded text-[11px] line-through hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">S</button>
            <button type="button" onClick={() => applyFormat('code')} title="行内代码" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">{'</>'}</button>
            <button type="button" onClick={() => applyFormat('quote')} title="引用" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">❝</button>
            <button type="button" onClick={() => applyFormat('list')} title="项目符号" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">•</button>
            <button type="button" onClick={() => applyFormat('num')} title="编号" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">1.</button>
            <button type="button" onClick={() => applyFormat('todo')} title="待办" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">☐</button>
            <button type="button" onClick={() => applyFormat('hr')} title="分隔线" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">—</button>
            <button type="button" onClick={() => applyFormat('link')} title="插入链接" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">🔗</button>
            <button type="button" onClick={() => applyFormat('clear')} title="清除格式" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">清除</button>
            <button type="button" onClick={() => applyFormat('date')} title="插入日期" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">📅</button>
            <button type="button" onClick={() => applyFormat('time')} title="插入时间" className="px-1.5 py-0.5 rounded text-[11px]  hover:bg-[#edebe9] dark:hover:bg-[#3b3a39] cursor-pointer">⏰</button>
          </div>
          <RichNoteTextarea
            textareaRef={textareaRef}
            autoFocus
            value={task.body}
            onChange={(next) => bodyUndo.apply(next)}
            onClick={(e) => {
              // Click a link in the note to open it; Alt/Ctrl+click edits its text.
              if (e.altKey || e.ctrlKey || e.metaKey) return;
              const url = urlAtTextareaCaret(e.currentTarget);
              if (url) openExternalUrl(url);
            }}
            onKeyDown={(e) => {
              if (bodyUndo.onKeyDown(e)) return;
              if (e.key === 'Escape') {
                e.stopPropagation();
                requestClose();
              } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                requestClose();
              }
            }}
            placeholder="在这里输入详细备注、会议记录、清单或链接…"
            wrapperClassName="flex-1 min-h-0 flex"
            className="flex-1 w-full resize-none leading-[1.7] outline-none"
          />

          {noteLinks.length > 0 && (
            <div
              className={`mt-3 pt-2.5 border-t shrink-0 ${
                darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
              }`}
            >
              <div className="text-[11px] text-[#8a8886] mb-1.5">备注中的链接：</div>
              <div className="flex flex-wrap gap-1.5 max-h-[76px] overflow-y-auto">
                {noteLinks.map((url) => (
                  <a
                    key={url}
                    href={url}
                    onClick={(e) => {
                      e.preventDefault();
                      openExternalUrl(url);
                    }}
                    className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-md text-[12px] bg-[#2564cf]/10 text-[#2564cf] dark:text-[#78a5f2] hover:underline truncate"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{url}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={`flex items-center justify-between gap-3 px-5 py-3 border-t text-[12px] shrink-0 ${
            darkMode ? 'border-[#3b3a39] bg-[#201f1e]/60' : 'border-[#edebe9] bg-[#faf9f8]'
          }`}
        >
          <div className="flex items-center gap-3 text-[#8a8886] min-w-0 truncate">
            <span>
              {task.body.length} 字 · {lineCount} 行
            </span>
            {task.bodyLastModifiedDateTime && (
              <span className="truncate">
                更新于 {formatRelativeDateTime(task.bodyLastModifiedDateTime)}
              </span>
            )}
            <span className="hidden sm:inline opacity-75">· Ctrl+Enter / Esc 完成</span>
          </div>

          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-1.5 rounded-md text-[13px] font-medium text-white hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            完成
          </button>
        </div>
      </div>
      {historyOpen && (
        <NoteHistoryModal
          task={task}
          darkMode={darkMode}
          retentionDays={snapshotRetentionDays}
          snapshotMode={snapshotMode}
          onClose={() => setHistoryOpen(false)}
          onCreate={(text) => saveSnapshotFor(task.id, text)}
          onDelete={(at) =>
            onUpdateTaskFor?.(task.id, {
              bodySnapshots: (task.bodySnapshots || []).filter((s) => s.at !== at),
            })
          }
          onRestore={(text) => {
            saveSnapshot(task.body);
            onUpdateBody(text);
          }}
        />
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Obsidian-style note history: snapshot list + preview + restore
 * ------------------------------------------------------------------ */

interface NoteHistoryModalProps {
  task: TodoTask;
  darkMode: boolean;
  onClose: () => void;
  onRestore: (text: string) => void;
  onDelete: (at: string) => void;
  onCreate: (text: string) => void;
  retentionDays?: number;
  snapshotMode?: NoteSnapshotMode;
}

export const NoteHistoryModal: React.FC<NoteHistoryModalProps> = ({
  task,
  darkMode,
  onClose,
  onRestore,
  onDelete,
  onCreate,
  retentionDays = 30,
  snapshotMode = 'onClose',
}) => {
  const snapshots = task.bodySnapshots || [];
  const [selectedAt, setSelectedAt] = useState<string>(snapshots[0]?.at || '');
  const selected = snapshots.find((s) => s.at === selectedAt) || snapshots[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const sizeLabel = (text: string) =>
    text.length >= 1000 ? `${(text.length / 1000).toFixed(1)} 千字` : `${text.length} 字`;

  const modeLabel =
    snapshotMode === 'off'
      ? '已关闭自动快照'
      : snapshotMode === 'onClose'
      ? '关闭编辑窗口时自动保存'
      : `每 ${snapshotMode.replace('m', '')} 分钟自动保存`;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[820px] h-[72vh] max-h-[640px] rounded-xl shadow-2xl border flex flex-col overflow-hidden ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div
          className={`flex items-center justify-between px-4 py-2.5 border-b ${
            darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[#2564cf] shrink-0" />
            <span className="text-[14px] font-semibold shrink-0">备注快照</span>
            <span className="text-[11.5px] text-[#8a8886] truncate">
              {snapshots.length} 份 · 保留 {retentionDays} 天 · {modeLabel}
            </span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 flex min-h-0">
          <div
            className={`w-[190px] shrink-0 border-r overflow-y-auto ${
              darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
            }`}
          >
            {snapshots.length === 0 ? (
              <div className="p-3 text-[12px] text-[#8a8886]">
                还没有快照。点下方「立即创建快照」，或按设置后的频率自动生成。
              </div>
            ) : (
              snapshots.map((snap) => {
                const active = selected?.at === snap.at;
                return (
                  <button
                    key={snap.at}
                    type="button"
                    onClick={() => setSelectedAt(snap.at)}
                    className={`w-full text-left px-3 py-2 border-b cursor-pointer ${
                      darkMode ? 'border-[#3b3a39]' : 'border-[#f3f2f1]'
                    } ${active ? (darkMode ? 'bg-[#3b3a39]' : 'bg-[#f3f2f1]') : ''}`}
                  >
                    <div className="text-[12px] font-medium">{formatRelativeDateTime(snap.at)}</div>
                    <div className="text-[11px] text-[#8a8886]">{sizeLabel(snap.text)}</div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex-1 min-w-0 flex flex-col">
            <div className="flex-1 overflow-y-auto p-4">
              {selected ? (
                <pre className="whitespace-pre-wrap break-words text-[13px] leading-relaxed font-sans">
                  {selected.text || '(空)'}
                </pre>
              ) : (
                <div className="text-[12px] text-[#8a8886]">左侧选择一个版本查看内容。</div>
              )}
            </div>
            <div
              className={`flex items-center justify-between gap-2 px-4 py-2.5 border-t ${
                darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
              }`}
            >
              <button
                type="button"
                onClick={() => onCreate(task.body)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] cursor-pointer ${
                  darkMode ? 'hover:bg-[#3b3a39] text-[#c8c6c4]' : 'hover:bg-[#f3f2f1] text-[#605e5c]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>立即创建快照</span>
              </button>
              <div className="flex items-center gap-2">
                {selected && (
                  <>
                    <button
                      type="button"
                      onClick={() => onDelete(selected.at)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] text-[#d13438] hover:bg-[#d13438]/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>删除此版本</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRestore(selected.text);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[12px] text-white cursor-pointer"
                      style={{ backgroundColor: '#2564cf' }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>恢复此版本</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
