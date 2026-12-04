import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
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
const TIME_INPUT_CLASS = (darkMode: boolean) =>
  `flex-1 h-11 rounded-lg border text-center text-[20px] font-semibold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
    darkMode ? 'bg-[#201f1e] border-[#484644] text-white' : 'bg-white border-[#c8c6c4] text-[#323130]'
  }`;

/** Large hour/minute field; typing or mouse wheel adjusts the value. */
const TimeNumberInput: React.FC<{
  value: string;
  max: number;
  label: string;
  onChange: (value: string) => void;
  className: string;
}> = ({ value, max, label, onChange, className }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const handler = (event: WheelEvent) => {
      event.preventDefault();
      const current = Number(el.value) || 0;
      const next = Math.min(max, Math.max(0, current + (event.deltaY < 0 ? 1 : -1)));
      onChangeRef.current(String(next).padStart(2, '0'));
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [max]);

  return (
    <input
      ref={inputRef}
      type="number"
      min={0}
      max={max}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className={className}
    />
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
  const [minute, setMinute] = useState<string>(
    (initialTimeValue.split(':')[1] || '00').padStart(2, '0').slice(0, 2)
  );

  const left = Math.min(Math.max(anchor.x - PANEL_WIDTH / 2, 8), window.innerWidth - PANEL_WIDTH - 8);
  const top = Math.min(Math.max(anchor.y - 40, 8), window.innerHeight - 390);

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
        className={`absolute rounded-lg shadow-2xl border p-3 ${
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
          <div className="mt-2">
            <div className={`text-[11.5px] mb-1 px-1 ${darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'}`}>
              时间
            </div>
            <div className="flex items-stretch gap-2 px-1">
              <TimeNumberInput
                value={hour}
                max={23}
                label="小时"
                onChange={(v) => setHour(normalizeTimePart(v, 23, '09'))}
                className={TIME_INPUT_CLASS(darkMode)}
              />
              <span
                className={`flex items-center text-[20px] font-semibold ${
                  darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
                }`}
              >
                :
              </span>
              <TimeNumberInput
                value={minute}
                max={59}
                label="分钟"
                onChange={(v) => setMinute(normalizeTimePart(v, 59, '00'))}
                className={TIME_INPUT_CLASS(darkMode)}
              />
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
