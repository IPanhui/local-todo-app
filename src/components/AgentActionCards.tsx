import React from 'react';
import { AlertTriangle, Ban, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { AgentProposedAction } from '../types/todo';

interface AgentActionCardsProps {
  actions?: AgentProposedAction[];
  conversationId: string;
  messageId: string;
  darkMode: boolean;
  onConfirm: (
    conversationId: string,
    messageId: string,
    decision: 'confirm' | 'cancel',
    actionIds?: string[]
  ) => void;
}

export const AgentActionCards: React.FC<AgentActionCardsProps> = ({
  actions,
  conversationId,
  messageId,
  darkMode,
  onConfirm,
}) => {
  if (!actions || actions.length === 0) return null;

  const pendingActions = actions.filter((a) => a.status === 'pending');
  const settledActions = actions.filter((a) => a.status !== 'pending');

  return (
    <div className="mt-2 space-y-1.5">
      {settledActions.length > 0 && (
        <div className="space-y-1">
          {settledActions.map((act) => (
            <div
              key={act.id}
              className={`flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] border ${
                act.status === 'executed'
                  ? darkMode
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : act.status === 'failed'
                  ? darkMode
                    ? 'bg-red-500/10 border-red-500/25 text-red-300'
                    : 'bg-red-50 border-red-200 text-red-700'
                  : darkMode
                  ? 'bg-[#2b2a29] border-[#3b3a39] text-[#a19f9d]'
                  : 'bg-[#f3f2f1] border-[#edebe9] text-[#605e5c]'
              }`}
            >
              {act.status === 'executed' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              ) : act.status === 'failed' ? (
                <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              ) : (
                <Ban className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-medium leading-snug">{act.resultText || act.summary}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {pendingActions.length > 0 && (
        <div
          className={`p-2.5 rounded-lg border space-y-2 ${
            darkMode
              ? 'bg-amber-500/10 border-amber-500/35 text-[#f3f2f1]'
              : 'bg-amber-50 border-amber-300 text-[#323130]'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {pendingActions.some((a) => a.highRisk)
                ? '高危操作确认（确认后才会写入数据库）'
                : '操作确认'}
            </span>
          </div>

          <ul className="space-y-1 text-[12px]">
            {pendingActions.map((act) => (
              <li key={act.id} className="flex items-start gap-1.5">
                <span className="text-amber-500 mt-0.5">•</span>
                <span className="leading-snug">{act.summary}</span>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() =>
                onConfirm(
                  conversationId,
                  messageId,
                  'cancel',
                  pendingActions.map((a) => a.id)
                )
              }
              className={`px-2.5 py-1 rounded text-[11.5px] border transition-colors cursor-pointer ${
                darkMode
                  ? 'border-[#3b3a39] hover:bg-[#323130] text-[#c8c6c4]'
                  : 'border-[#c8c6c4] bg-white hover:bg-[#f3f2f1] text-[#323130]'
              }`}
            >
              取消
            </button>
            <button
              type="button"
              onClick={() =>
                onConfirm(
                  conversationId,
                  messageId,
                  'confirm',
                  pendingActions.map((a) => a.id)
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11.5px] font-medium bg-[#d13438] text-white hover:bg-[#b0262a] active:scale-[0.98] transition-all cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>确认执行</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
