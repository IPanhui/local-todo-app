import React from 'react';
import { Sparkles, Tag } from 'lucide-react';
import { TagSummary } from '../utils/tags';

interface TagSuggestListProps {
  items: TagSummary[];
  activeIndex: number;
  darkMode: boolean;
  accentColor: string;
  onPick: (tag: string) => void;
  placement?: 'below' | 'above';
}

/** Dropdown of matching tags while typing `#` in a title input. */
export const TagSuggestList: React.FC<TagSuggestListProps> = ({
  items,
  activeIndex,
  darkMode,
  accentColor,
  onPick,
  placement = 'below',
}) => {
  if (items.length === 0) return null;
  return (
    <div
      className={`absolute left-0 right-0 z-50 rounded-lg border shadow-xl py-1 animate-fade-scale ${
        placement === 'above' ? 'bottom-full mb-1' : 'top-full mt-1'
      } ${darkMode ? 'bg-[#292827] border-[#3b3a39]' : 'bg-white border-[#e1dfdd]'}`}
    >
      {items.map((item, index) => (
        <button
          key={item.tag}
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(item.tag);
          }}
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] text-left cursor-pointer transition-colors ${
            index === activeIndex
              ? darkMode
                ? 'bg-[#3b3a39]'
                : 'bg-[#f3f2f1]'
              : darkMode
              ? 'hover:bg-[#323130]'
              : 'hover:bg-[#faf9f8]'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <Tag className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
            <span className="truncate">{item.tag}</span>
          </span>
          <span className="text-[11px] text-[#8a8886] shrink-0">{item.count}</span>
        </button>
      ))}
    </div>
  );
};

interface TagCorrectionBubbleProps {
  original: string;
  suggestion: string;
  darkMode: boolean;
  accentColor: string;
  onApply: () => void;
  onDismiss: () => void;
  className?: string;
}

/** Suggested fix for a mistyped hashtag. */
export const TagCorrectionBubble: React.FC<TagCorrectionBubbleProps> = ({
  original,
  suggestion,
  darkMode,
  accentColor,
  onApply,
  onDismiss,
  className = '',
}) => (
  <div
    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[12px] animate-fade-scale ${
      darkMode ? 'bg-[#292827] border-[#3b3a39] text-[#e1dfdd]' : 'bg-white border-[#e1dfdd] text-[#323130]'
    } ${className}`}
  >
    <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
    <span className="flex-1 min-w-0 truncate">
      检测到 <span className="font-medium">{original}</span>，是不是想用{' '}
      <span className="font-medium" style={{ color: accentColor }}>
        {suggestion}
      </span>
      ？
    </span>
    <button
      type="button"
      onClick={onApply}
      className="px-2 py-0.5 rounded text-[11.5px] text-white shrink-0 cursor-pointer"
      style={{ backgroundColor: accentColor }}
    >
      改成 {suggestion}
    </button>
    <button
      type="button"
      onClick={onDismiss}
      className={`px-1.5 py-0.5 rounded text-[11.5px] shrink-0 cursor-pointer ${
        darkMode ? 'text-[#a19f9d] hover:bg-[#3b3a39]' : 'text-[#605e5c] hover:bg-[#f3f2f1]'
      }`}
    >
      忽略
    </button>
  </div>
);
