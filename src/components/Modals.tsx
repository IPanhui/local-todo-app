import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  HardDrive,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Settings,
  Terminal,
  Webhook,
  X,
} from 'lucide-react';
import { AppSettings, TaskAttachment, TodoList, TodoTask } from '../types/todo';
import { extractUrls, formatFileSize, formatRelativeDateTime } from '../utils/helpers';

interface SettingsModalProps {
  open: boolean;
  darkMode: boolean;
  settings: AppSettings;
  dbPath: string;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportBackup: () => void;
  onResetDemo: () => void;
}

type SettingsTab = 'general' | 'api' | 'data';

const CLI_EXAMPLES = [
  { label: '查看今日概览', cmd: 'todo summary --json' },
  { label: '查询未完成任务', cmd: 'todo tasks --status notStarted --json' },
  { label: '添加待办事项', cmd: 'todo add "提交周报" --due today --important --my-day --json' },
  { label: '完成指定任务', cmd: 'todo complete <taskId>' },
  { label: '查看完整命令帮助', cmd: 'todo help' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  darkMode,
  settings,
  dbPath,
  onClose,
  onUpdateSettings,
  onExportBackup,
  onResetDemo,
}) => {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [showKey, setShowKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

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

  useEffect(() => {
    if (open) {
      loadStorageInfo();
      setStorageMsg(null);
    }
  }, [open]);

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
        className={`w-full max-w-[540px] rounded-[6px] shadow-2xl border overflow-hidden animate-modal-panel ${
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
          <div className="flex items-center gap-2 font-semibold text-[16px]">
            <Settings className="w-4 h-4 text-[#2564cf]" />
            <span>To Do 设置（纯本地模式）</span>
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
          className={`px-5 border-b flex items-center gap-2 ${
            darkMode ? 'border-[#3b3a39] bg-[#201f1e]' : 'border-[#edebe9] bg-[#faf9f8]'
          }`}
        >
          {tabBtn('general', '常规与列表', <Settings className="w-3.5 h-3.5" />)}
          {tabBtn('api', 'API 与 CLI', <Terminal className="w-3.5 h-3.5" />)}
          {tabBtn('data', '本地数据', <HardDrive className="w-3.5 h-3.5" />)}
        </div>

        <div className="p-5 max-h-[72vh] overflow-y-auto">
          <div key={tab} className="animate-tab-enter">
          {tab === 'general' && (
            <div className="divide-y divide-[#edebe9] dark:divide-[#3b3a39]">
              <div className="pb-2">
                <div className="text-[12px] font-semibold text-[#2564cf] uppercase mb-1">常规设置</div>
                {toggleRow('深色模式', '切换深色护眼主题', settings.darkMode, (v) =>
                  onUpdateSettings({ darkMode: v })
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
                {toggleRow('删除前确认', '删除任务或列表前弹出确认框', settings.confirmBeforeDelete, (v) =>
                  onUpdateSettings({ confirmBeforeDelete: v })
                )}
                {toggleRow('紧凑列表视图', '减小任务卡片内边距以显示更多任务', settings.compactMode, (v) =>
                  onUpdateSettings({ compactMode: v })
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
            </div>
          )}

          {tab === 'api' && (
            <div className="space-y-4">
              {/* Enable HTTP API */}
              <div className="pb-2 border-b border-[#edebe9] dark:border-[#3b3a39]">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#2564cf] uppercase mb-1">
                  <Webhook className="w-3.5 h-3.5" />
                  <span>AI Agent HTTP API</span>
                </div>
                {toggleRow(
                  '启用本地 REST API',
                  '允许 AI Agent 或外部脚本通过 HTTP 接口读取、增删改待办事项',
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

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  attachment,
  darkMode,
  onClose,
}) => {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isImage = attachment?.mimeType.startsWith('image/');
  const isPdf = attachment?.mimeType === 'application/pdf' || attachment?.name.toLowerCase().endsWith('.pdf');
  const isText =
    attachment &&
    (attachment.mimeType.startsWith('text/') ||
      /\.(txt|md|json|csv|log|js|ts|tsx|py|yaml|yml|xml|html|css)$/i.test(attachment.name));

  useEffect(() => {
    setTextContent(null);
    if (!attachment || !isText || !attachment.storedName) return;
    setLoading(true);
    fetch(`/api/attachments-text?path=${encodeURIComponent(attachment.storedName)}`)
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.content === 'string') setTextContent(d.content);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [attachment, isText]);

  if (!attachment) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[760px] max-h-[86vh] rounded-[6px] shadow-2xl border flex flex-col overflow-hidden animate-modal-panel ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div
          className={`px-4 py-3 border-b flex items-center justify-between ${
            darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'
          }`}
        >
          <div>
            <div className="font-semibold text-[14px]">{attachment.name}</div>
            <div className="text-[11px] text-[#8a8886]">
              {attachment.mimeType} · {formatFileSize(attachment.size)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={attachment.url}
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

        <div className="flex-1 overflow-auto p-4 flex items-center justify-center min-h-[260px]">
          {isImage ? (
            <img
              src={attachment.url}
              alt={attachment.name}
              className="max-w-full max-h-[68vh] object-contain rounded"
            />
          ) : isPdf ? (
            <iframe
              src={attachment.url}
              title={attachment.name}
              className="w-full h-[68vh] rounded border-0"
            />
          ) : isText ? (
            loading ? (
              <div className="text-[13px] text-[#8a8886]">正在读取本地文件内容...</div>
            ) : (
              <pre
                className={`w-full h-full max-h-[68vh] overflow-auto p-3 rounded text-[12px] whitespace-pre-wrap break-words font-mono ${
                  darkMode ? 'bg-[#1b1a19]' : 'bg-[#faf9f8]'
                }`}
              >
                {textContent ?? '无法在线预览此文本文件，请点击右上角下载查看。'}
              </pre>
            )
          ) : (
            <div className="text-center space-y-2 text-[13px] text-[#8a8886]">
              <div>该文件类型暂不支持直接内嵌预览</div>
              <a
                href={attachment.url}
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
  list: TodoList | null;
  darkMode: boolean;
  onClose: () => void;
  onConfirm: (listId: string, newName: string) => void;
}

export const RenameListModal: React.FC<RenameListModalProps> = ({
  list,
  darkMode,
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
          <span className="font-semibold text-[15px]">重命名列表</span>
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
          placeholder="输入列表名称"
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
  onClose: () => void;
  onUpdateBody: (body: string) => void;
}

export const NoteEditorModal: React.FC<NoteEditorModalProps> = ({
  task,
  darkMode,
  accentColor = '#2564cf',
  onClose,
  onUpdateBody,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [initialBody, setInitialBody] = useState('');
  const [copied, setCopied] = useState(false);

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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-[780px] h-[76vh] max-h-[680px] rounded-xl shadow-2xl border flex flex-col overflow-hidden animate-modal-panel ${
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
              onClick={onClose}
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
          <textarea
            ref={textareaRef}
            value={task.body}
            onChange={(e) => onUpdateBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
              } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="在这里输入详细备注、会议记录、清单或链接…"
            className="flex-1 w-full resize-none bg-transparent text-[14px] leading-[1.7] outline-none placeholder:text-[#8a8886]"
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
                    target="_blank"
                    rel="noreferrer"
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
            onClick={onClose}
            className="px-4 py-1.5 rounded-md text-[13px] font-medium text-white hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
