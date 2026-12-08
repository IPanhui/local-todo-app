import React, { useEffect } from 'react';
import {
  Check,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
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
  onExportBackup?: () => void;
  onImportBackup?: (file: File) => void;
  saveStatus: SaveStatus;
  accentColor: string;
  /** Compact layout for the 400px mini window: hides the logo so search keeps its width. */
  miniMode?: boolean;
  /** Mini window only: whether the search box is expanded (collapsed = magnifier icon). */
  miniSearchOpen?: boolean;
  onToggleMiniSearch?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  searchQuery,
  onSearchChange,
  searchInputRef,
  darkMode,
  onToggleDarkMode,
  onToggleSidebar,
  onOpenSettings,
  saveStatus,
  accentColor,
  miniMode = false,
  miniSearchOpen = false,
  onToggleMiniSearch,
}) => {
  const isDesktop = Boolean(
    (window as unknown as { electronAPI?: { isDesktop?: boolean } }).electronAPI?.isDesktop
  );

  const iconBtnCls = `app-no-drag p-1.5 rounded-[4px] transition-all duration-150 ease-out active:scale-92 cursor-pointer ${
    darkMode
      ? 'text-[#d2d0ce] hover:bg-[#323130] hover:text-white'
      : 'text-[#605e5c] hover:bg-[#e1dfdd]/70 hover:text-[#323130]'
  }`;

  // In the mini window the search stays collapsed behind a magnifier icon; expanding it
  // hides the logo and the right-side buttons so the input can sit dead center.
  const miniExpanded = miniMode && miniSearchOpen;
  const showLogo = !miniMode || !miniSearchOpen;
  const showSearch = !miniMode || miniSearchOpen;

  useEffect(() => {
    if (miniMode && miniSearchOpen) {
      searchInputRef.current?.focus();
    }
  }, [miniMode, miniSearchOpen, searchInputRef]);

  return (
    <header
      className={`app-drag h-[44px] flex items-center ${
        miniExpanded ? 'justify-center' : 'justify-between'
      } ${
        miniMode ? 'pl-1.5' : 'pl-2.5'
      } ${
        isDesktop ? 'pr-[142px]' : 'pr-3'
      } border-b shrink-0 z-30 transition-colors ${
        darkMode
          ? 'bg-[#201f1e] border-[#323130] text-[#f3f2f1]'
          : 'bg-[#f3f2f1] border-[#e1dfdd] text-[#323130]'
      }`}
    >
      {/* Left: Hamburger + Native To Do Title (hidden while searching in the mini window) */}
      <div
        className={`flex items-center gap-2 ${
          miniExpanded ? 'hidden' : miniMode ? 'min-w-0' : 'min-w-[160px]'
        }`}
      >
        <button
          onClick={onToggleSidebar}
          title="展开或收起侧边栏"
          className={iconBtnCls}
        >
          <Menu className="w-[18px] h-[18px]" />
        </button>

        {showLogo && (
          <div className="flex items-center gap-2">
          <div
            className="w-5 h-5 rounded-[4px] flex items-center justify-center shadow-xs shrink-0"
            style={{ background: 'linear-gradient(135deg, #2564cf 0%, #479ef5 100%)' }}
          >
            <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
          </div>
          <span className="font-semibold text-[13.5px] tracking-tight">To Do</span>
        </div>
        )}
      </div>

      {/* Center: Windows 11 Style Search Input */}
      {showSearch && (
      <div
        className={`app-no-drag ${
          miniExpanded
            ? 'mx-2 w-full max-w-[230px]'
            : `flex-1 max-w-[380px] ${miniMode ? 'mx-1 min-w-[92px]' : 'mx-3'}`
        }`}
      >
        <div
          className={`relative flex items-center rounded-[5px] border transition-all duration-200 ${
            darkMode
              ? 'bg-[#292827] border-[#3b3a39] focus-within:border-[#78a5f2] focus-within:bg-[#323130]'
              : 'bg-white border-[#e1dfdd] focus-within:border-[#2564cf]'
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
            onKeyDown={(e) => {
              if (e.key === 'Escape' && miniMode && onToggleMiniSearch) {
                e.preventDefault();
                onToggleMiniSearch();
                e.currentTarget.blur();
              }
            }}
            placeholder="搜索 (Ctrl+F)"
            onBlur={() => {
              // Clicking elsewhere restores the default mini header (icon + logo).
              if (!miniExpanded) return;
              window.setTimeout(() => {
                if (document.activeElement !== searchInputRef.current) {
                  onToggleMiniSearch?.();
                }
              }, 120);
            }}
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
      )}

      {/* Right: Clean Minimal Controls (Theme + Settings) — hidden while searching */}
      <div className={`flex items-center gap-0.5 ${miniExpanded ? 'hidden' : ''}`}>
        {miniMode && !miniSearchOpen && (
          <button
            onClick={onToggleMiniSearch}
            title="搜索"
            className={iconBtnCls}
            style={searchQuery ? { color: accentColor } : undefined}
          >
            <Search className="w-4 h-4" />
          </button>
        )}
        {saveStatus === 'saving' && (
          <span
            title="正在保存到本地…"
            className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse mr-1.5"
          />
        )}

        <button
          onClick={onToggleDarkMode}
          title={darkMode ? '切换到浅色模式' : '切换到深色模式'}
          className={iconBtnCls}
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button onClick={onOpenSettings} title="设置（含备份导出与导入）" className={iconBtnCls}>
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
