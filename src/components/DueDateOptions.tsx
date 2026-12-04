import React from 'react';
import { Calendar, CalendarDays, CalendarPlus, CalendarRange } from 'lucide-react';
import { getNextWeekMondayStr, getTodayStr, getTomorrowStr } from '../utils/helpers';

interface DueDateOptionsProps {
  darkMode: boolean;
  onPick: (date: string) => void;
  onOpenCalendar: (e: React.MouseEvent) => void;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function weekdayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return WEEKDAYS[new Date(y, m - 1, d).getDay()];
}

/** Quick due-date rows (今天 / 明天 / 下周 + 选择日期) matching Microsoft To Do's picker. */
export const DueDateOptions: React.FC<DueDateOptionsProps> = ({
  darkMode,
  onPick,
  onOpenCalendar,
}) => {
  const rowCls = `w-full flex items-center justify-between gap-3 px-3 py-2 rounded text-[13px] text-left cursor-pointer transition-colors ${
    darkMode ? 'hover:bg-[#3b3a39] text-[#f3f2f1]' : 'hover:bg-[#f3f2f1] text-[#323130]'
  }`;
  const iconCls = `w-4 h-4 shrink-0 ${darkMode ? 'text-[#a19f9d]' : 'text-[#8a8886]'}`;
  const hintCls = `text-[12px] ${darkMode ? 'text-[#a19f9d]' : 'text-[#8a8886]'}`;

  const options = [
    { label: '今天', date: getTodayStr(), Icon: Calendar },
    { label: '明天', date: getTomorrowStr(), Icon: CalendarPlus },
    { label: '下周', date: getNextWeekMondayStr(), Icon: CalendarRange },
  ];

  return (
    <div className="space-y-0.5">
      {options.map(({ label, date, Icon }) => (
        <button key={label} type="button" onClick={() => onPick(date)} className={rowCls}>
          <span className="flex items-center gap-2.5 min-w-0">
            <Icon className={iconCls} />
            <span className="truncate">{label}</span>
          </span>
          <span className={hintCls}>{weekdayLabel(date)}</span>
        </button>
      ))}
      <div className={`my-1 border-t ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`} />
      <button type="button" onClick={(e) => onOpenCalendar(e)} className={rowCls}>
        <span className="flex items-center gap-2.5 min-w-0">
          <CalendarDays className={iconCls} />
          <span className="truncate">选择日期</span>
        </span>
      </button>
    </div>
  );
};
