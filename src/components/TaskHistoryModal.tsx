import React, { useState } from 'react';
import { Check, History, RotateCcw, Save, X } from 'lucide-react';
import { TaskSnapshot, TodoTask } from '../types/todo';
import { formatRelativeDateTime } from '../utils/helpers';

interface TaskHistoryModalProps {
  open: boolean;
  darkMode: boolean;
  task?: TodoTask;
  onClose: () => void;
  onRestore: (snapshot: TaskSnapshot) => void;
  onSaveNow: () => void;
}

/** 「任务历史」：任务级快照列表 + 预览 + 恢复。 */
export const TaskHistoryModal: React.FC<TaskHistoryModalProps> = ({
  open,
  darkMode,
  task,
  onClose,
  onRestore,
  onSaveNow,
}) => {
  const snapshots = task?.taskSnapshots || [];
  const [selectedAt, setSelectedAt] = useState<string>(snapshots[0]?.at || '');
  const [savedFlash, setSavedFlash] = useState(false);

  if (!open || !task) return null;

  const selected = snapshots.find((s) => s.at === selectedAt) || snapshots[0];

  return (
    <div className="fixed inset-0 z-[76] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[820px] h-[70vh] max-h-[620px] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${
          darkMode ? 'bg-[#252423] border-[#3b3a39] text-[#f3f2f1]' : 'bg-white border-[#edebe9] text-[#323130]'
        }`}
      >
        <div className={`flex items-center justify-between px-4 py-2.5 border-b ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[#2564cf] shrink-0" />
            <span className="text-[14px] font-semibold shrink-0">任务历史</span>
            <span className="text-[11.5px] text-[#8a8886] truncate">
              {snapshots.length} 个版本 · {task.title.slice(0, 24)}
            </span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 flex min-h-0">
          <div className={`w-[190px] shrink-0 border-r overflow-y-auto ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
            {snapshots.length === 0 ? (
              <div className="p-3 text-[12px] text-[#8a8886]">
                还没有快照。编辑后关闭详情面板会自动保存一份，也可点下方「立即保存快照」。
              </div>
            ) : (
              snapshots.map((snap) => {
                const active = selected?.at === snap.at;
                return (
                  <button
                    key={snap.at}
                    type="button"
                    onClick={() => setSelectedAt(snap.at)}
                    className={`w-full text-left px-3 py-2 border-b cursor-pointer ${
                      darkMode ? 'border-[#3b3a39]' : 'border-[#f3f2f1]'
                    } ${active ? (darkMode ? 'bg-[#3b3a39]' : 'bg-[#f3f2f1]') : ''}`}
                  >
                    <div className="text-[12px] font-medium">{formatRelativeDateTime(snap.at)}</div>
                    <div className="text-[11px] text-[#8a8886] truncate">{snap.title || '(无标题)'}</div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex-1 min-w-0 flex flex-col">
            <div className="flex-1 overflow-y-auto p-4 space-y-2 text-[13px]">
              {selected ? (
                <>
                  <div className="font-semibold text-[14px] whitespace-pre-wrap break-words">
                    {selected.title || '(无标题)'}
                  </div>
                  <div className="text-[11.5px] text-[#8a8886] flex flex-wrap gap-x-3 gap-y-1">
                    {selected.dueDate && <span>截止 {selected.dueDate}</span>}
                    {selected.reminderDateTime && (
                      <span>提醒 {selected.reminderDateTime.replace('T', ' ')}</span>
                    )}
                    {selected.importance === 'high' && <span>重要</span>}
                    <span>进度 {selected.progress}%</span>
                    <span>{selected.status === 'completed' ? '已完成' : '未完成'}</span>
                  </div>
                  {selected.body.trim() ? (
                    <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed">
                      {selected.body}
                    </pre>
                  ) : (
                    <div className="text-[12px] text-[#8a8886]">（无备注）</div>
                  )}
                  {(selected.checklistItems || []).length > 0 && (
                    <ul className="space-y-1 pt-1">
                      {selected.checklistItems.map((step) => (
                        <li key={step.id} className="flex items-center gap-2 text-[12.5px]">
                          <span
                            className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center ${
                              step.isChecked ? 'bg-[#2564cf] border-[#2564cf]' : 'border-[#a19f9d]'
                            }`}
                          >
                            {step.isChecked && <Check className="w-2.5 h-2.5 text-white" />}
                          </span>
                          <span className={step.isChecked ? 'line-through text-[#8a8886]' : ''}>
                            {step.displayName}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <div className="text-[12px] text-[#8a8886]">左侧选择一个版本查看。</div>
              )}
            </div>
            <div className={`flex items-center justify-between gap-2 px-4 py-2.5 border-t ${darkMode ? 'border-[#3b3a39]' : 'border-[#edebe9]'}`}>
              <button
                type="button"
                onClick={() => {
                  onSaveNow();
                  setSavedFlash(true);
                  window.setTimeout(() => setSavedFlash(false), 1800);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] cursor-pointer ${
                  darkMode ? 'hover:bg-[#3b3a39] text-[#c8c6c4]' : 'hover:bg-[#f3f2f1] text-[#605e5c]'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savedFlash ? '已保存' : '立即保存快照'}</span>
              </button>
              {selected && (
                <button
                  type="button"
                  onClick={() => {
                    onRestore(selected);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[12px] text-white cursor-pointer"
                  style={{ backgroundColor: '#2564cf' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>恢复此版本</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
