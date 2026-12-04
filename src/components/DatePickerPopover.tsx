import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronUp, Clock, X } from 'lucide-react';
import { getTodayStr } from '../utils/helpers';

interface DatePickerPopoverProps {
  anchor: { x: number; y: number };
  initialDate: string | null;
  initialTime?: string | null;
  withTime?: boolean;
  accentColor: string;
  darkMode: boolean;
  onCancel: () => void;
  onSave: (date: string | null, time?: string) => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const HOURS = Array.from({ length: 24 }, (_v, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_v, i) => String(i).padStart(2, '0'));
const TIME_COLUMN_HEIGHT = 232;
const TIME_ITEM_HEIGHT = 32;

/** A scrollable number column that loops endlessly and snaps to the center row. */
const SCROLL_REPEATS = 3;

const ScrollColumn: React.FC<{
  values: string[];
  value: string;
  onChange: (value: string) => void;
  darkMode: boolean;
  label: string;
}> = ({ values, value, onChange, darkMode, label }) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const ignoreScroll = useRef(false);
  const emitted = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const period = values.length * TIME_ITEM_HEIGHT;
  const [spacer, setSpacer] = useState((TIME_COLUMN_HEIGHT - TIME_ITEM_HEIGHT) / 2);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      setSpacer(Math.max(0, (el.clientHeight - TIME_ITEM_HEIGHT) / 2));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Center the middle copy on the current value (skip when the user scrolled it there).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (emitted.current === value) {
      emitted.current = null;
      return;
    }
    const index = Math.max(0, values.indexOf(value));
    const target = period + index * TIME_ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - target) > 1) {
      ignoreScroll.current = true;
      el.scrollTop = target;
      const timer = window.setTimeout(() => {
        ignoreScroll.current = false;
      }, 160);
      return () => window.clearTimeout(timer);
    }
  }, [value, values, period, spacer]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    // Keep the scroll inside the middle copy so the list feels endless.
    if (el.scrollTop < period * 0.5 || el.scrollTop > period * 1.5) {
      ignoreScroll.current = true;
      el.scrollTop = period + (((el.scrollTop % period) + period) % period);
      window.setTimeout(() => {
        ignoreScroll.current = false;
      }, 120);
    }
    if (ignoreScroll.current) return;
    const offset = (((el.scrollTop % period) + period) % period);
    const index = Math.round(offset / TIME_ITEM_HEIGHT) % values.length;
    const next = values[index];
    if (next && next !== value) {
      emitted.current = next;
      onChangeRef.current(next);
    }
  };

  const items: React.ReactNode[] = [];
  for (let copy = 0; copy < SCROLL_REPEATS; copy++) {
    values.forEach((item) => {
      items.push(
        <div
          key={`${copy}-${item}`}
          onClick={() => {
            const el = scrollRef.current;
            const index = values.indexOf(item);
            if (el) {
              ignoreScroll.current = true;
              el.scrollTop = period + index * TIME_ITEM_HEIGHT;
              window.setTimeout(() => {
                ignoreScroll.current = false;
              }, 160);
            }
            emitted.current = item;
            onChangeRef.current(item);
          }}
          className={`flex items-center justify-center text-[15px] cursor-pointer snap-center transition-colors ${
            item === value
              ? darkMode
                ? 'text-white font-semibold'
                : 'text-[#323130] font-semibold'
              : 'text-[#8a8886]'
          }`}
          style={{ height: TIME_ITEM_HEIGHT, scrollSnapAlign: 'center' }}
        >
          {item}
        </div>
      );
    });
  }

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      aria-label={label}
      className="flex-1 h-full overflow-y-auto snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div style={{ height: spacer }} />
      {items}
      <div style={{ height: spacer }} />
    </div>
  );
};
const PANEL_WIDTH = 296;

function toKey(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Clamp a typed time segment (hour / minute) into 2 digits within range. */
function normalizeTimePart(raw: string, max: number, fallback: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits === '') return fallback;
  const value = Math.min(max, Number(digits));
  return String(value).padStart(2, '0').slice(0, 2);
}

function parseKey(value: string | null): { y: number; m: number; d: number } | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]) - 1, d: Number(match[3]) };
}

export const DatePickerPopover: React.FC<DatePickerPopoverProps> = ({
  anchor,
  initialDate,
  initialTime,
  withTime = false,
  accentColor,
  darkMode,
  onCancel,
  onSave,
}) => {
  const today = parseKey(getTodayStr())!;
  const initial = parseKey(initialDate);
  const [viewYear, setViewYear] = useState(initial?.y ?? today.y);
  const [viewMonth, setViewMonth] = useState(initial?.m ?? today.m);
  const [selected, setSelected] = useState<{ y: number; m: number; d: number } | null>(initial);
  const initialTimeValue = (initialTime || '09:00').trim();
  const [hour, setHour] = useState<string>(
    (initialTimeValue.split(':')[0] || '09').padStart(2, '0').slice(0, 2)
  );
  const [timeOpen, setTimeOpen] = useState(false);
  const [minute, setMinute] = useState<string>(
    (initialTimeValue.split(':')[1] || '00').padStart(2, '0').slice(0, 2)
  );
  const [timeText, setTimeText] = useState(hour + ':' + minute);
  const typingRef = useRef(false);
  const [draftHour, setDraftHour] = useState(hour);
  const [draftMinute, setDraftMinute] = useState(
    (initialTimeValue.split(':')[1] || '00').padStart(2, '0').slice(0, 2)
  );

  // Keep the typed text in sync with the columns (unless the change came from typing).
  useEffect(() => {
    if (typingRef.current) {
      typingRef.current = false;
      return;
    }
    setTimeText(draftHour + ':' + draftMinute);
  }, [draftHour, draftMinute]);

  // Inline hour/minute fields on the collapsed "时间" row (independent of each other).
  const [rowHourText, setRowHourText] = useState(hour);
  const [rowMinuteText, setRowMinuteText] = useState(minute);
  const rowTypingRef = useRef(false);

  useEffect(() => {
    if (rowTypingRef.current) {
      rowTypingRef.current = false;
      return;
    }
    setRowHourText(hour);
    setRowMinuteText(minute);
  }, [hour, minute]);

  const handleRowTimePart = (part: 'hour' | 'minute', raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    rowTypingRef.current = true;
    if (part === 'hour') {
      setRowHourText(digits);
      if (digits !== '') setHour(String(Math.min(23, Number(digits))).padStart(2, '0'));
    } else {
      setRowMinuteText(digits);
      if (digits !== '') setMinute(String(Math.min(59, Number(digits))).padStart(2, '0'));
    }
  };

  const handleTimeTextChange = (raw: string) => {    const cleaned = raw
      .replace(/[：]/g, ':')
      .replace(/[^\d:]/g, '')
      .slice(0, 5);
    setTimeText(cleaned);
    const match = /^(\d{1,2})(?::(\d{0,2}))?$/.exec(cleaned);
    if (!match) return;
    typingRef.current = true;
    setDraftHour(String(Math.min(23, Number(match[1] || '0'))).padStart(2, '0'));
    if (match[2] !== undefined && match[2] !== '') {
      typingRef.current = true;
      setDraftMinute(String(Math.min(59, Number(match[2]))).padStart(2, '0'));
    }
  };

  const left = Math.min(Math.max(anchor.x - PANEL_WIDTH / 2, 8), window.innerWidth - PANEL_WIDTH - 8);  const top = Math.min(Math.max(anchor.y - 40, 8), window.innerHeight - 390);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const offset = (first.getDay() + 6) % 7; // Monday-first
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();
    const out: { y: number; m: number; d: number; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const dayIndex = i - offset + 1;
      if (dayIndex < 1) {
        out.push({
          y: viewMonth === 0 ? viewYear - 1 : viewYear,
          m: (viewMonth + 11) % 12,
          d: daysInPrev + dayIndex,
          inMonth: false,
        });
      } else if (dayIndex > daysInMonth) {
        out.push({
          y: viewMonth === 11 ? viewYear + 1 : viewYear,
          m: (viewMonth + 1) % 12,
          d: dayIndex - daysInMonth,
          inMonth: false,
        });
      } else {
        out.push({ y: viewYear, m: viewMonth, d: dayIndex, inMonth: true });
      }
    }
    return out;
  }, [viewYear, viewMonth]);

  const isSelected = (c: { y: number; m: number; d: number }) =>
    selected !== null && selected.y === c.y && selected.m === c.m && selected.d === c.d;
  const isToday = (c: { y: number; m: number; d: number }) =>
    c.y === today.y && c.m === today.m && c.d === today.d;

  const shiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setViewMonth(m);
    setViewYear(y);
  };

  // Portal to <body>: ancestors of the task detail panel use `transform`, which would otherwise
  // turn `position: fixed` into a panel-relative box and clip it.
  return createPortal(
    <div className="fixed inset-0 z-[80]" onClick={onCancel}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute rounded-lg shadow-2xl border p-3 animate-menu-in ${
          darkMode
            ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]'
            : 'bg-white border-[#e1dfdd] text-[#323130]'
        }`}
        style={{ left, top, width: PANEL_WIDTH }}
      >
        <div className="flex items-center justify-between px-1 mb-2">
          <div className="text-[14px] font-semibold">
            {viewYear}年{viewMonth + 1}月
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              title="上个月"
              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer transition-colors active:scale-90"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              title="下个月"
              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer transition-colors active:scale-90"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 text-[11px] text-[#8a8886] mb-1">
          {WEEKDAYS.map((w) => (
            <div key={w} className="text-center py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-0.5">
          {cells.map((c, i) => {
            const chosen = isSelected(c);
            return (
              <button
                key={i}
                type="button"
                onClick={() => setSelected(c)}
                className={`h-8 rounded text-[13px] flex items-center justify-center cursor-pointer transition-[background-color,color,transform] active:scale-90 ${
                  c.inMonth ? '' : 'text-[#8a8886]'
                } ${chosen ? 'font-semibold' : 'hover:bg-black/8 dark:hover:bg-white/10'}`}
                style={
                  chosen
                    ? { border: `1.5px solid ${accentColor}`, color: accentColor }
                    : isToday(c)
                    ? { color: accentColor }
                    : undefined
                }
              >
                {c.d}
              </button>
            );
          })}
        </div>

        {withTime && (
          <div
            className={`mt-2 w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg ${
              darkMode ? 'bg-[#3b3a39]' : 'bg-[#f3f2f1]'
            }`}
          >
            <span className={`text-[12.5px] ${darkMode ? 'text-[#c8c6c4]' : 'text-[#605e5c]'}`}>
              时间
            </span>
            <div className="flex items-center gap-0.5">
              <input
                value={rowHourText}
                onChange={(e) => handleRowTimePart('hour', e.target.value)}
                onBlur={() => setRowHourText(hour)}
                aria-label="输入小时"
                inputMode="numeric"
                placeholder="09"
                className={`w-[24px] bg-transparent text-right text-[13.5px] font-medium outline-none ${
                  darkMode ? 'text-white' : 'text-[#323130]'
                }`}
              />
              <span className={`text-[13.5px] font-medium ${darkMode ? 'text-[#c8c6c4]' : 'text-[#605e5c]'}`}>
                :
              </span>
              <input
                value={rowMinuteText}
                onChange={(e) => handleRowTimePart('minute', e.target.value)}
                onBlur={() => setRowMinuteText(minute)}
                aria-label="输入分钟"
                inputMode="numeric"
                placeholder="00"
                className={`w-[24px] bg-transparent text-[13.5px] font-medium outline-none ${
                  darkMode ? 'text-white' : 'text-[#323130]'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  setDraftHour(hour);
                  setDraftMinute(minute);
                  setTimeText(hour + ':' + minute);
                  setTimeOpen(true);
                }}
                title="滚动选择时间"
                className={`ml-0.5 p-1 rounded-full cursor-pointer transition-colors ${
                  darkMode ? 'hover:bg-white/10' : 'hover:bg-black/10'
                }`}
              >
                <Clock className="w-4 h-4 opacity-70" />
              </button>
            </div>
          </div>
        )}

        {withTime && timeOpen && (
          <div
            className={`absolute inset-0 z-20 rounded-lg flex flex-col p-3 animate-fade-scale ${
              darkMode ? 'bg-[#252423]' : 'bg-white'
            }`}
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[13px] font-semibold">时间</span>
              <input
                value={timeText}
                onChange={(e) => handleTimeTextChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setHour(draftHour);
                    setMinute(draftMinute);
                    setTimeText(draftHour + ':' + draftMinute);
                    setTimeOpen(false);
                  }
                }}
                placeholder="09:00"
                inputMode="numeric"
                aria-label="输入时间"
                className={`ml-auto w-[74px] px-2 py-1 rounded border text-[13px] text-center outline-none ${
                  darkMode
                    ? 'bg-[#201f1e] border-[#484644] text-white'
                    : 'bg-white border-[#c8c6c4] text-[#323130]'
                }`}
              />
              <button
                type="button"
                onClick={() => setTimeOpen(false)}
                title="关闭"
                className={`p-1 rounded cursor-pointer transition-colors ${
                  darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className={`relative flex-1 min-h-[180px] rounded-lg border overflow-hidden ${
                darkMode ? 'border-[#484644]' : 'border-[#c8c6c4]'
              }`}
            >
              <div
                className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-8 z-0 ${
                  darkMode ? 'bg-white/10' : 'bg-black/[0.06]'
                }`}
              />
              <div className="relative z-10 flex h-full">
                <ScrollColumn
                  values={HOURS}
                  value={draftHour}
                  onChange={setDraftHour}
                  darkMode={darkMode}
                  label="小时"
                />
                <div className={`w-px shrink-0 ${darkMode ? 'bg-[#484644]' : 'bg-[#e1dfdd]'}`} />
                <ScrollColumn
                  values={MINUTES}
                  value={draftMinute}
                  onChange={setDraftMinute}
                  darkMode={darkMode}
                  label="分钟"
                />
              </div>
            </div>
            <div
              className={`flex items-center mt-2 border-t ${
                darkMode ? 'border-[#484644]' : 'border-[#e1dfdd]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setHour(draftHour);
                  setMinute(draftMinute);
                  setTimeText(draftHour + ':' + draftMinute);
                  setTimeOpen(false);
                }}
                title="确定"
                className={`flex-1 flex items-center justify-center py-2.5 cursor-pointer transition-colors ${
                  darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                }`}
              >
                <Check className="w-5 h-5" />
              </button>
              <div className={`w-px h-5 ${darkMode ? 'bg-[#484644]' : 'bg-[#e1dfdd]'}`} />
              <button
                type="button"
                onClick={() => setTimeOpen(false)}
                title="取消"
                className={`flex-1 flex items-center justify-center py-2.5 cursor-pointer transition-colors ${
                  darkMode ? 'hover:bg-[#3b3a39]' : 'hover:bg-[#f3f2f1]'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 mt-3">
          <button
            type="button"
            onClick={onCancel}
            className={`px-4 py-1.5 rounded text-[12px] cursor-pointer transition-all duration-150 ease-out active:scale-95 ${
              darkMode ? 'bg-[#3b3a39] hover:bg-[#484644]' : 'bg-[#f3f2f1] hover:bg-[#e1dfdd]'
            }`}
          >
            取消
          </button>
          <button
            type="button"
            onClick={() =>
              onSave(
                selected ? toKey(selected.y, selected.m, selected.d) : null,
                withTime ? `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}` : undefined
              )
            }
            className="px-4 py-1.5 rounded text-[12px] font-medium text-white cursor-pointer transition-all duration-150 ease-out hover:brightness-110 active:scale-95"
            style={{ backgroundColor: accentColor }}
          >
            保存
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
