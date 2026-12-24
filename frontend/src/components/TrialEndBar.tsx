import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { LocaleDict } from '../i18n/locales/zh';

interface TrialEndBarProps {
  verdict: 'not_guilty' | 'guilty' | null;
  dict: LocaleDict;
  onRestart: () => void;
}

export const TrialEndBar: React.FC<TrialEndBarProps> = ({ verdict, dict, onRestart }) => (
  <section
    className="court-panel-frame font-modern pointer-events-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 rounded-sm bg-[#081329]/95 p-3"
    onClick={(e) => e.stopPropagation()}
  >
    {verdict && (
      <span role="status" className="font-pixel flex items-center gap-2 text-xs text-amber-200 sm:text-sm">
        <span
          className={`h-2.5 w-2.5 rounded-full ${verdict === 'guilty' ? 'bg-rose-500' : 'bg-emerald-400'}`}
        />
        {verdict === 'guilty' ? dict.trialEnd.trialFinishedGuilty : dict.trialEnd.trialFinishedNotGuilty}
      </span>
    )}
    <button
      type="button"
      onClick={onRestart}
      className="court-nds-btn ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-sm border-slate-400/70 border-b-slate-950 bg-gradient-to-b from-slate-700 to-slate-900 px-3 py-1.5 text-xs font-bold text-slate-100"
    >
      <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
      {dict.trialEnd.newTrial}
    </button>
  </section>
);
