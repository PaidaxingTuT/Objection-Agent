import React, { useState } from 'react';
import { Briefcase, Gavel, Shield } from 'lucide-react';
import { START_SCREEN_ASSETS } from '../engine/assetMap';
import type { EvidenceItem, Lang } from '../types/protocol';
import type { LangSettings } from '../i18n';
import type { LocaleDict } from '../i18n/locales/zh';
import { LangPopoverButton } from './LangSelectorPanel';

interface StartScreenProps {
  dict: LocaleDict;
  langSettings: LangSettings;
  onSetUiLang: (lang: Lang) => void;
  onSetVoiceLang: (lang: Lang) => void;
  task: string;
  onTaskChange: (value: string) => void;
  presetEvidence: EvidenceItem[];
  onOpenEvidence: () => void;
  onStartTrial: (task: string) => Promise<void>;
  starting: boolean;
  errorMsg: string | null;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  dict,
  langSettings,
  onSetUiLang,
  onSetVoiceLang,
  task,
  onTaskChange,
  presetEvidence,
  onOpenEvidence,
  onStartTrial,
  starting,
  errorMsg,
}) => {
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [badgeFailed, setBadgeFailed] = useState(false);

  const userEvidenceCount = presetEvidence.filter((e) => e.kind !== 'badge').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (starting) return;
    await onStartTrial(task);
  };

  return (
    <div className="font-modern relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#1b120b] px-3 py-6">
      {/* 整屏清晰法庭全景底景 + 轻度边缘暗角 */}
      {!backdropFailed && (
        <img
          src={START_SCREEN_ASSETS.courtBg}
          alt=""
          onError={() => setBackdropFailed(true)}
          className="pixelated pointer-events-none fixed inset-0 h-full w-full object-cover opacity-90 select-none"
          draggable={false}
        />
      )}
      <div className="court-spotlight-vignette pointer-events-none fixed inset-0" />

      {/* 页面右上角悬浮语言切换按钮（不撑大中央开庭框） */}
      <div className="fixed top-3 right-3 z-30 sm:top-4 sm:right-4">
        <LangPopoverButton
          dict={dict}
          langSettings={langSettings}
          onSetUiLang={onSetUiLang}
          onSetVoiceLang={onSetVoiceLang}
        />
      </div>

      {/* 居中紧凑型悬浮开庭受理框 */}
      <div className="court-panel-frame relative z-10 w-full max-w-[430px] rounded-sm bg-[#081329]/88 p-4 backdrop-blur-[2px]">
        {/* 顶部小巧徽章与像素标题条 */}
        <div className="mb-3 flex items-center gap-2.5 border-b-2 border-amber-400/50 pb-2.5">
          {!badgeFailed ? (
            <img
              src={START_SCREEN_ASSETS.badge}
              alt={dict.evidence.badgeName}
              onError={() => setBadgeFailed(true)}
              className="pixelated h-8 w-8 flex-shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
              draggable={false}
            />
          ) : (
            <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border-2 border-amber-300 bg-amber-900/90 text-amber-200">
              <Shield className="h-4 w-4" />
            </div>
          )}
          <h1 className="font-pixel truncate text-base font-bold tracking-wider text-amber-200 sm:text-lg">
            {dict.appTitle}
          </h1>
        </div>

        {/* 紧凑任务表单 */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold tracking-wide text-blue-200">
              {dict.start.taskLabel}
            </label>
            <textarea
              rows={2}
              value={task}
              onChange={(e) => onTaskChange(e.target.value)}
              placeholder={dict.start.taskPlaceholder}
              className="w-full resize-none rounded-sm border-2 border-blue-400/60 bg-[#050d1e]/95 p-2.5 text-sm text-white placeholder-slate-500 shadow-[inset_0_2px_6px_rgba(0,0,0,0.75)] focus:border-amber-400 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-sm border border-rose-500/70 bg-rose-950/85 px-2.5 py-1.5 text-xs text-rose-100">
              {errorMsg}
            </div>
          )}

          {/* 底部 NDS 立体触控键：预置证物 + 开庭！ */}
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={onOpenEvidence}
              className="court-nds-btn inline-flex items-center justify-center gap-1.5 rounded-sm border-blue-300/80 border-b-blue-900 bg-gradient-to-b from-[#1e3a8a] to-[#172554] px-3 py-2 text-xs font-bold text-amber-100 sm:text-sm"
            >
              <Briefcase className="h-4 w-4 text-amber-300" />
              <span>
                {userEvidenceCount > 0
                  ? dict.start.presetCount(userEvidenceCount)
                  : dict.start.presetEvidence}
              </span>
            </button>

            <button
              type="submit"
              disabled={starting}
              className="court-nds-btn font-pixel inline-flex flex-1 items-center justify-center gap-2 rounded-sm border-amber-200 border-b-red-950 bg-gradient-to-b from-amber-500 via-orange-600 to-red-700 px-4 py-2 text-sm font-bold tracking-wider text-white disabled:cursor-not-allowed disabled:opacity-55 sm:text-base"
            >
              <Gavel className="h-4 w-4 text-amber-100" />
              <span>{dict.start.openCourtBtn}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
