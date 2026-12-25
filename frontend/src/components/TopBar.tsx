import React from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Lang } from '../types/protocol';
import type { LangSettings } from '../i18n';
import type { LocaleDict } from '../i18n/locales/zh';
import { HealthBar } from './HealthBar';
import { LangPopoverButton } from './LangSelectorPanel';

interface TopBarProps {
  dict: LocaleDict;
  langSettings: LangSettings;
  onSetUiLang: (lang: Lang) => void;
  onSetVoiceLang: (lang: Lang) => void;
  hp: number;
  hpDamagedKey: number;
  volume: number;
  muted: boolean;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  autoPlay: boolean;
  onToggleAutoPlay: () => void;
  onRestart: () => void;
}

const HUD_BTN_BASE =
  'inline-flex items-center gap-1 rounded-sm border-2 border-amber-400/65 bg-[#081329]/92 px-2.5 py-1.5 text-xs font-bold text-amber-100 shadow-[0_4px_12px_rgba(0,0,0,0.7)] transition hover:border-amber-300 hover:bg-[#102244]';

export const TopBar: React.FC<TopBarProps> = ({
  dict,
  langSettings,
  onSetUiLang,
  onSetVoiceLang,
  hp,
  hpDamagedKey,
  volume,
  muted,
  onVolumeChange,
  onToggleMute,
  autoPlay,
  onToggleAutoPlay,
  onRestart,
}) => {
  return (
    <header className="pointer-events-none fixed inset-x-3 top-3 z-40 flex items-start justify-between gap-2 sm:inset-x-4 sm:top-3.5">
      {/* 左上角：紧凑像素风法庭控制 HUD */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
        {/* 自动播放开关 */}
        <button
          type="button"
          onClick={onToggleAutoPlay}
          className={`${HUD_BTN_BASE} ${
            autoPlay ? 'border-emerald-300 bg-emerald-900/85 text-emerald-100' : ''
          }`}
          title={dict.topBar.autoPlay}
        >
          {autoPlay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span className="hidden md:inline">
            {autoPlay ? dict.topBar.autoPlayOn : dict.topBar.autoPlayOff}
          </span>
        </button>

        {/* 音量滑块与静音切换 */}
        <div className="flex items-center gap-1.5 rounded-sm border-2 border-amber-400/65 bg-[#081329]/92 px-2 py-1.5 shadow-[0_4px_12px_rgba(0,0,0,0.7)]">
          <button
            type="button"
            onClick={onToggleMute}
            className="text-amber-100 hover:text-amber-300"
            title={muted ? dict.topBar.unmute : dict.topBar.mute}
          >
            {muted || volume === 0 ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-amber-300" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            aria-label={dict.topBar.volume}
            className="hidden h-1.5 w-14 cursor-pointer accent-amber-400 sm:block"
          />
        </div>

        {/* 语言悬浮面板（左上角向左对齐展开，防溢出屏幕左边缘） */}
        <LangPopoverButton
          dict={dict}
          langSettings={langSettings}
          onSetUiLang={onSetUiLang}
          onSetVoiceLang={onSetVoiceLang}
          buttonClassName={HUD_BTN_BASE}
          align="left"
        />

        {/* 重开庭审 */}
        <button
          type="button"
          onClick={onRestart}
          className={`${HUD_BTN_BASE} hover:border-rose-400 hover:text-rose-200`}
          title={dict.topBar.restart}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{dict.topBar.restart}</span>
        </button>
      </div>

      {/* 右上角：原著实机位置经典斜纹分段血条 */}
      <div className="pointer-events-auto pt-0.5">
        <HealthBar
          hp={hp}
          damagedKey={hpDamagedKey}
          label={dict.topBar.hpLabel}
        />
      </div>
    </header>
  );
};
