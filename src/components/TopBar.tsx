import React from 'react';
import {
  Check,
  Download,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { SaveStatus } from '../hooks/useLocalTodoStore';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onToggleSidebar: () => void;
  onOpenSettings: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  saveStatus: SaveStatus;
  accentColor: string;
}

export const TopBar: React.FC<TopBarProps> = ({
  searchQuery,
  onSearchChange,
  searchInputRef,
  darkMode,
  onToggleDarkMode,
  onToggleSidebar,
  onOpenSettings,
  onExportBackup,
  onImportBackup,
  saveStatus,
  accentColor,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const isDesktop = Boolean(
    (window as unknown as { electronAPI?: { isDesktop?: boolean } }).electronAPI?.isDesktop
  );

  const statusLabel =
    saveStatus === 'saving'
      ? '保存中...'
      : saveStatus === 'saved'
      ? '已保存'
      : saveStatus === 'offline-browser'
      ? '浏览器缓存'
      : '加载中...';

  const iconBtnCls = `app-no-drag p-1.5 rounded-[4px] transition-all duration-150 ease-out active:scale-92 cursor-pointer ${
    darkMode
      ? 'text-[#d2d0ce] hover:bg-[#323130] hover:text-white'
      : 'text-[#605e5c] hover:bg-[#e1dfdd]/70 hover:text-[#323130]'
  }`;

  return (
    <header
      className={`app-drag h-[44px] flex items-center justify-between pl-2.5 ${
        isDesktop ? 'pr-[142px]' : 'pr-3'
      } border-b shrink-0 z-30 transition-colors ${
        darkMode
          ? 'bg-[#201f1e] border-[#323130] text-[#f3f2f1]'
          : 'bg-[#f3f2f1] border-[#e1dfdd] text-[#323130]'
      }`}
    >
      {/* Left: Hamburger + Native To Do Title */}
      <div className="flex items-center gap-2 min-w-[190px]">
        <button
          onClick={onToggleSidebar}
          title="展开或收起侧边栏"
          className={iconBtnCls}
        >
          <Menu className="w-[18px] h-[18px]" />
        </button>

        <div className="flex items-center gap-2">
          <div
            className="w-5 h-5 rounded-[4px] flex items-center justify-center shadow-xs shrink-0"
            style={{ background: 'linear-gradient(135deg, #2564cf 0%, #479ef5 100%)' }}
          >
            <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
          </div>
          <span className="font-semibold text-[13.5px] tracking-tight">Microsoft To Do</span>
          <span
            className={`hidden sm:inline text-[11px] ${
              darkMode ? 'text-[#8a8886]' : 'text-[#605e5c]'
            }`}
          >
            本地版
          </span>
        </div>
      </div>

      {/* Center: Windows 11 Style Search Input */}
      <div className="flex-1 max-w-[400px] mx-3 app-no-drag">
        <div
          className={`relative flex items-center rounded-[5px] border transition-all duration-200 ${
            darkMode
              ? 'bg-[#292827] border-[#3b3a39] focus-within:border-[#78a5f2] focus-within:bg-[#323130] focus-within:shadow-[0_0_0_1px_rgba(120,165,242,0.3)]'
              : 'bg-white border-[#e1dfdd] focus-within:border-[#2564cf] focus-within:shadow-[0_1px_6px_rgba(37,100,207,0.14)] shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
          }`}
        >
          <Search
            className="w-3.5 h-3.5 ml-2.5 shrink-0"
            style={{ color: searchQuery ? accentColor : darkMode ? '#a19f9d' : '#605e5c' }}
          />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="搜索任务、备注、步骤 (Ctrl+F)"
            className={`w-full bg-transparent px-2 py-1 text-[12.5px] outline-none ${
              darkMode
                ? 'text-white placeholder:text-[#8a8886]'
                : 'text-[#323130] placeholder:text-[#8a8886]'
            }`}
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              title="清除搜索"
              className="p-1 mr-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Right: Subtle Save Status + Quick Tools */}
      <div className="flex items-center gap-0.5">
        <div
          title="所有数据仅存于本地自定义 Todo 目录，无需登录账号"
          className={`hidden md:flex items-center gap-1.5 px-2 py-1 rounded text-[11.5px] mr-1 ${
            darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              saveStatus === 'saving'
                ? 'bg-amber-500 animate-pulse'
                : saveStatus === 'saved'
                ? 'bg-emerald-500'
                : 'bg-sky-500'
            }`}
          />
          <span>{statusLabel}</span>
        </div>

        <button onClick={onExportBackup} title="导出本地 JSON 备份" className={iconBtnCls}>
          <Download className="w-4 h-4" />
        </button>

        <button
          onClick={() => fileInputRef.current?.click()}
          title="从 JSON 备份导入"
          className={iconBtnCls}
        >
          <Upload className="w-4 h-4" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportBackup(f);
            e.target.value = '';
          }}
        />

        <button
          onClick={onToggleDarkMode}
          title={darkMode ? '切换到浅色模式' : '切换到深色模式'}
          className={iconBtnCls}
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button onClick={onOpenSettings} title="设置与本地数据管理" className={iconBtnCls}>
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
