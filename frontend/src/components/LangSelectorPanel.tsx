import React, { useState } from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { SUPPORTED_LANGS } from '../config/constants';
import { formatLangSummary, LANG_LABELS, type LangSettings } from '../i18n';
import type { LocaleDict } from '../i18n/locales/zh';
import type { Lang } from '../types/protocol';

interface LangSelectorPanelProps {
  dict: LocaleDict;
  langSettings: LangSettings;
  onSetUiLang: (lang: Lang) => void;
  onSetVoiceLang: (lang: Lang) => void;
}

/** 双行语言设置面板：展示「界面与台词」与「角色配音」（配音自动同步绑定喊话弹字） */
export const LangSelectorPanel: React.FC<LangSelectorPanelProps> = ({
  dict,
  langSettings,
  onSetUiLang,
  onSetVoiceLang,
}) => {
  const rows: Array<{
    label: string;
    value: Lang;
    onChange: (lang: Lang) => void;
    activeClass: string;
  }> = [
    {
      label: dict.topBar.uiLang,
      value: langSettings.uiLang,
      onChange: onSetUiLang,
      activeClass: 'border-sky-300 bg-blue-600 text-white shadow',
    },
    {
      label: dict.topBar.voiceLang,
      value: langSettings.voiceLang,
      onChange: onSetVoiceLang,
      activeClass: 'border-rose-300 bg-rose-600 text-white shadow',
    },
  ];

  return (
    <div className="font-modern text-xs">
      {/* 界面与台词 / 角色配音（绑定弹字） */}
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.label}>
            <div className="mb-1 text-[11px] font-semibold text-blue-200">{row.label}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {SUPPORTED_LANGS.map((l) => {
                const selected = row.value === l;
                return (
                  <button
                    key={l}
                    type="button"
                    onClick={() => row.onChange(l)}
                    className={`rounded-sm border py-1 text-center font-semibold transition ${
                      selected
                        ? row.activeClass
                        : 'border-slate-700 bg-[#0d1c38] text-slate-300 hover:border-blue-400/60 hover:text-white'
                    }`}
                  >
                    {LANG_LABELS[l]}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface LangPopoverButtonProps extends LangSelectorPanelProps {
  buttonClassName?: string;
  align?: 'left' | 'right';
}

/** 统一语言切换按钮与悬浮弹出层（点击外部或再点按钮关闭，不挤压下方布局） */
export const LangPopoverButton: React.FC<LangPopoverButtonProps> = ({
  dict,
  langSettings,
  onSetUiLang,
  onSetVoiceLang,
  buttonClassName,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const summary = formatLangSummary(langSettings);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={dict.topBar.langSettings}
        className={
          buttonClassName ||
          'inline-flex items-center gap-1.5 rounded-sm border-2 border-amber-400/65 bg-[#0b1830]/95 px-2.5 py-1 text-xs font-bold text-amber-100 shadow transition hover:border-amber-300 hover:bg-[#102244]'
        }
      >
        <Globe className="h-3.5 w-3.5 text-amber-300" />
        <span>{summary}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-blue-300 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className={`absolute z-50 mt-2 w-64 rounded-sm border-2 border-amber-400/75 bg-[#081329]/98 p-3.5 shadow-[0_14px_38px_rgba(0,0,0,0.85)] ${
              align === 'left' ? 'left-0' : 'right-0'
            }`}
          >
            <LangSelectorPanel
              dict={dict}
              langSettings={langSettings}
              onSetUiLang={onSetUiLang}
              onSetVoiceLang={onSetVoiceLang}
            />
          </div>
        </>
      )}
    </div>
  );
};
