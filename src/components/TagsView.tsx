import React, { useRef, useMemo, useState } from 'react';
import { Search, Tag } from 'lucide-react';
import { TodoList, TodoTask } from '../types/todo';
import { extractTags, TagSummary } from '../utils/tags';
import { formatDueDateLabel } from '../utils/helpers';

interface TagsViewProps {
  tags: TagSummary[];
  tasks: TodoTask[];
  lists: TodoList[];
  darkMode: boolean;
  accentColor: string;
  onTagClick: (tag: string) => void;
}

const PREVIEW_LIMIT = 20;

/** Incomplete tasks first, then by due date. */
function sortForPreview(list: TodoTask[]): TodoTask[] {
  return [...list].sort((a, b) => {
    const aDone = a.status === 'completed' ? 1 : 0;
    const bDone = b.status === 'completed' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const aDue = a.dueDate || '9999-12-31';
    const bDue = b.dueDate || '9999-12-31';
    if (aDue !== bDue) return aDue < bDue ? -1 : 1;
    return 0;
  });
}

/** Full page listing every hashtag tag with counts and a few task previews. */
export const TagsView: React.FC<TagsViewProps> = ({
  tags,
  tasks,
  lists,
  darkMode,
  accentColor,
  onTagClick,
}) => {
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<{
    tag: string;
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const hideTimer = useRef<number | null>(null);

  const clearHideTimer = () => {
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  // Small delay so the mouse can travel from the card onto the preview panel.
  const scheduleHide = () => {
    clearHideTimer();
    hideTimer.current = window.setTimeout(() => setPreview(null), 260);
  };

  const listMap = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);

  const tasksByTag = useMemo(() => {
    const map = new Map<string, TodoTask[]>();
    for (const task of tasks) {
      for (const tag of extractTags(task.title)) {
        const key = tag.toLowerCase();
        const bucket = map.get(key);
        if (bucket) bucket.push(task);
        else map.set(key, [task]);
      }
    }
    for (const [key, list] of map) map.set(key, sortForPreview(list));
    return map;
  }, [tasks]);

  const filteredTags = tags.filter(
    ({ tag }) => !query.trim() || tag.toLowerCase().includes(query.trim().toLowerCase())
  );

  const cardCls = `text-left rounded-lg border p-3 transition-colors cursor-pointer ${
    darkMode
      ? 'bg-[#252423] border-[#3b3a39] hover:border-[#605e5c]'
      : 'bg-white border-[#edebe9] hover:border-[#c8c6c4]'
  }`;

  const showPreview = (tag: string, el: HTMLElement) => {
    clearHideTimer();
    const rect = el.getBoundingClientRect();
    const width = 400;
    const panelHeight = 440;
    const left =
      rect.right + 12 + width <= window.innerWidth
        ? rect.right + 12
        : Math.max(12, rect.left - width - 12);
    const top = Math.min(Math.max(12, rect.top), window.innerHeight - panelHeight - 12);
    setPreview({ tag, left, top, width });
  };

  const previewTasks = preview
    ? (tasksByTag.get(preview.tag.toLowerCase()) || []).slice(0, PREVIEW_LIMIT)
    : [];

  return (
    <div className="flex-1 min-w-0 flex flex-col">
      <div
        className={`px-6 py-4 border-b shrink-0 ${
          darkMode ? 'bg-[#201f1e] border-[#323130]' : 'bg-white border-[#edebe9]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-sm shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            <Tag className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[16px] font-semibold leading-tight tracking-tight">标签</h1>
            <div className="text-[11.5px] text-[#8a8886] mt-0.5">
              共 {tags.length} 个标签 · 在任务标题里输入 #标签 即可添加
            </div>
          </div>
        </div>

        <div className="mt-3 max-w-[360px]">
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${
              darkMode
                ? 'bg-[#252423] border-[#3b3a39] focus-within:border-[#78a5f2]'
                : 'bg-[#faf9f8] border-[#e1dfdd] focus-within:border-[#2564cf]'
            }`}
          >
            <Search className="w-3.5 h-3.5 text-[#8a8886] shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标签"
              className="flex-1 min-w-0 bg-transparent text-[12.5px] outline-none placeholder:text-[#8a8886]"
            />
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-6">
        {filteredTags.length === 0 ? (
          <div className="text-center py-16 text-[13px] text-[#8a8886]">
            {tags.length === 0
              ? '还没有标签。在任务标题里输入 #标签，比如「#退休 办理手续」，就会自动归类到这里。'
              : '没有匹配的标签'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredTags.map(({ tag, count }) => {
              const items = (tasksByTag.get(tag.toLowerCase()) || []).slice(0, 4);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    onTagClick(tag);
                  }}
                  onMouseEnter={(e) => showPreview(tag, e.currentTarget)}
                  onMouseLeave={scheduleHide}
                  onFocus={(e) => showPreview(tag, e.currentTarget)}
                  onBlur={() => setPreview(null)}
                  title={`查看 ${tag} 下的所有任务`}
                  className={cardCls}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[12.5px] font-semibold"
                      style={{ color: accentColor, backgroundColor: `${accentColor}18` }}
                    >
                      {tag}
                    </span>
                    <span className="text-[11.5px] text-[#8a8886] shrink-0">{count} 项</span>
                  </div>
                  <div className="mt-2 space-y-1">
                    {items.map((task) => {
                      const due = formatDueDateLabel(task.dueDate);
                      const list = listMap.get(task.listId);
                      return (
                        <div key={task.id} className="flex items-center gap-2 text-[12px] min-w-0">
                          <span
                            className={`flex-1 truncate ${
                              task.status === 'completed'
                                ? 'line-through text-[#8a8886]'
                                : darkMode
                                ? 'text-[#e1dfdd]'
                                : 'text-[#323130]'
                            }`}
                          >
                            {task.title.split(tag).join('').trim() || task.title}
                          </span>
                          <span className="text-[11px] text-[#8a8886] shrink-0">
                            {due.label || list?.displayName || ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {count > items.length && (
                    <div className="mt-2 text-[11px] text-[#8a8886]">
                      还有 {count - items.length} 项…
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Hover preview: more tasks for the hovered tag */}
      {preview && (
        <div
          className={`fixed z-[70] rounded-lg border shadow-2xl p-2.5 animate-preview-in ${
            darkMode ? 'bg-[#252423] border-[#3b3a39]' : 'bg-white border-[#e1dfdd]'
          }`}
          style={{ left: preview.left, top: preview.top, width: preview.width }}
          onMouseEnter={clearHideTimer}
          onMouseLeave={scheduleHide}
        >
          <div className="flex items-center justify-between gap-2 px-1 pb-1.5">
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[12.5px] font-semibold"
              style={{ color: accentColor, backgroundColor: `${accentColor}18` }}
            >
              {preview.tag}
            </span>
            <span className="flex items-center gap-1.5 text-[11px] text-[#8a8886]">
              预览 {previewTasks.length} 条 ·
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  onTagClick(preview.tag);
                }}
                className="cursor-pointer hover:underline"
                style={{ color: accentColor }}
              >
                查看全部
              </button>
            </span>
          </div>
          <div className="max-h-[380px] overflow-y-auto space-y-0.5">
            {previewTasks.map((task) => {
              const due = formatDueDateLabel(task.dueDate);
              const list = listMap.get(task.listId);
              return (
                <div
                  key={task.id}
                  className={`flex items-center gap-2 px-1.5 py-1 rounded text-[12px] ${
                    darkMode ? 'hover:bg-[#323130]' : 'hover:bg-[#f3f2f1]'
                  }`}
                >
                  <span
                    className={`flex-1 min-w-0 truncate ${
                      task.status === 'completed'
                        ? 'line-through text-[#8a8886]'
                        : darkMode
                        ? 'text-[#e1dfdd]'
                        : 'text-[#323130]'
                    }`}
                  >
                    {task.title.split(preview.tag).join('').trim() || task.title}
                  </span>
                  <span className="text-[10.5px] text-[#8a8886] shrink-0 max-w-[80px] truncate">
                    {list?.displayName || ''}
                  </span>
                  <span className="text-[10.5px] text-[#8a8886] shrink-0 w-[64px] text-right">
                    {due.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
