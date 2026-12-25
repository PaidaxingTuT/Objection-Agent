import React, { useState } from 'react';
import { Briefcase, Hand, Send } from 'lucide-react';
import type { LocaleDict } from '../i18n/locales/zh';

interface ActionBarProps {
  dict: LocaleDict;
  unlocked: boolean;
  submitting: boolean;
  evidenceCount: number;
  onRebut: (message: string) => Promise<void>;
  onHoldIt: (message: string) => Promise<void>;
  onOpenEvidence: () => void;
}

export const ActionBar: React.FC<ActionBarProps> = ({
  dict,
  unlocked,
  submitting,
  evidenceCount,
  onRebut,
  onHoldIt,
  onOpenEvidence,
}) => {
  const [input, setInput] = useState('');

  const handleRebutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    setInput('');
    await onRebut(trimmed);
  };

  const handleHoldItClick = async () => {
    const trimmed = input.trim();
    if (trimmed) setInput('');
    await onHoldIt(trimmed);
  };

  return (
    <section
      className="font-modern pointer-events-auto w-full max-w-5xl"
      inert={!unlocked || submitting}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="court-panel-frame w-full rounded-sm bg-[#081329]/95 p-3 backdrop-blur-xs [@media(max-height:450px)]:p-1.5">
        <div className="mb-2 flex items-center justify-between text-xs [@media(max-height:450px)]:sr-only">
          <span className="font-pixel tracking-wide text-amber-200">
            {dict.actionBar.awaitingPrompt}
          </span>
        </div>

        <form
          onSubmit={handleRebutSubmit}
          className="flex flex-col gap-2 sm:flex-row [@media(min-width:520px)_and_(max-height:450px)]:flex-row"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={dict.actionBar.rebutPlaceholder}
            className="min-w-0 flex-1 rounded-sm border-2 border-blue-400/60 bg-[#050d1e] px-3 py-2 text-sm text-white placeholder-slate-500 shadow-[inset_0_2px_6px_rgba(0,0,0,0.75)] focus:border-amber-400 focus:outline-none"
          />

          <div className="flex items-center gap-1.5 max-[380px]:[&>button]:px-1.5">
            {/* 反驳陈述 */}
            <button
              type="submit"
              disabled={!input.trim()}
              className="court-nds-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm border-blue-300/80 border-b-blue-950 bg-gradient-to-b from-blue-600 to-blue-800 px-3.5 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none sm:text-sm"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{dict.actionBar.rebutBtn}</span>
            </button>

            {/* 一键威慑「等等！」 */}
            <button
              type="button"
              onClick={handleHoldItClick}
              title={dict.actionBar.holdItTitle}
              className="court-nds-btn font-pixel inline-flex items-center justify-center gap-1 rounded-sm border-sky-200 border-b-blue-950 bg-gradient-to-b from-sky-500 to-blue-700 px-3.5 py-2 text-xs font-bold text-white"
            >
              <Hand className="h-3.5 w-3.5" />
              <span>{dict.actionBar.holdItBtn}</span>
            </button>

            {/* 打开证物袋 */}
            <button
              type="button"
              onClick={onOpenEvidence}
              className="court-nds-btn inline-flex items-center justify-center gap-1.5 rounded-sm border-amber-200 border-b-red-950 bg-gradient-to-b from-amber-500 via-orange-600 to-red-700 px-3.5 py-2 text-xs font-bold text-white sm:text-sm"
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>{dict.actionBar.evidenceBtn}</span>
              <span className="rounded-xs bg-black/35 px-1.5 py-0.2 text-[10px]">
                {evidenceCount}
              </span>
            </button>
          </div>
        </form>
      </div>
    </section>
  );
};
