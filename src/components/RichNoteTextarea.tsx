import React, { useRef } from 'react';

const URL_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

function renderSegments(text: string) {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  const re = new RegExp(URL_RE.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<span key={`t${lastIndex}`}>{text.slice(lastIndex, match.index)}</span>);
    }
    nodes.push(
      <span key={`u${match.index}`} className="text-[#2564cf] dark:text-[#78a5f2] underline decoration-1 underline-offset-2">
        {match[0]}
      </span>
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    nodes.push(<span key={`t${lastIndex}`}>{text.slice(lastIndex)}</span>);
  }
  return nodes;
}

interface RichNoteTextareaProps {
  value: string;
  onChange: (next: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onClick?: (e: React.MouseEvent<HTMLTextAreaElement>) => void;
  onBlur?: () => void;
  onSelect?: () => void;
  placeholder?: string;
  /** Textarea classes; typography/padding must match the overlay (see below). */
  className?: string;
  rows?: number;
  autoFocus?: boolean;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** Extra wrapper classes. */
  wrapperClassName?: string;
}

/**
 * Note editor that renders URLs inline as blue underlined links (like Microsoft To Do)
 * while remaining a real textarea for editing.
 *
 * The textarea's own text is transparent; an overlay with identical typography draws
 * the coloured links underneath, and the caret stays visible via `caret-current`.
 */
export const RichNoteTextarea: React.FC<RichNoteTextareaProps> = ({
  value,
  onChange,
  onKeyDown,
  onClick,
  onBlur,
  onSelect,
  placeholder,
  className = '',
  rows,
  autoFocus,
  textareaRef,
  wrapperClassName = '',
}) => {
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const syncScroll = () => {
    const el = textareaRef?.current ?? localRef.current;
    if (el && overlayRef.current) {
      overlayRef.current.scrollTop = el.scrollTop;
      overlayRef.current.scrollLeft = el.scrollLeft;
    }
  };

  return (
    <div className={`relative ${wrapperClassName}`}>
      <div
        ref={overlayRef}
        aria-hidden
        className={`absolute inset-0 overflow-hidden pointer-events-none whitespace-pre-wrap break-words ${className}`}
      >
        {renderSegments(value)}
        {'\n'}
      </div>
      <textarea
        ref={(el) => {
          localRef.current = el;
          if (textareaRef) textareaRef.current = el;
        }}
        rows={rows}
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onClick={onClick}
        onSelect={onSelect}
        onBlur={onBlur}
        onScroll={syncScroll}
        style={{ caretColor: "#2564cf" }}
        className={`relative bg-transparent text-transparent selection:bg-[#2564cf]/25 placeholder:text-[#8a8886] ${className}`}
      />
    </div>
  );
};
