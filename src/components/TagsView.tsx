import React, { useMemo, useState } from 'react';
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
                  onClick={() => onTagClick(tag)}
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
    </div>
  );
};
