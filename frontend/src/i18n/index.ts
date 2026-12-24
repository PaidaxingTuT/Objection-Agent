import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_LANG, LANG_STORAGE_KEY } from '../config/constants';
import type { Lang } from '../types/protocol';
import { zh, type LocaleDict } from './locales/zh';
import { ja } from './locales/ja';
import { en } from './locales/en';

export interface LangSettings {
  uiLang: Lang;
  bannerLang: Lang;
  voiceLang: Lang;
}

const DICTIONARIES: Record<Lang, LocaleDict> = { zh, ja, en };

export const LANG_LABELS: Record<Lang, string> = {
  zh: '中文',
  ja: '日本語',
  en: 'English',
};

export const LANG_SHORT_LABELS: Record<Lang, string> = {
  zh: '中',
  ja: '日',
  en: 'EN',
};

/** 格式化当前语言配置摘要（界面与配音一致时显示单个语种名，混搭时显示简写组合如「中 / 日」） */
export function formatLangSummary(settings: LangSettings): string {
  const { uiLang, voiceLang } = settings;
  if (uiLang === voiceLang) {
    return LANG_LABELS[uiLang];
  }
  return `${LANG_SHORT_LABELS[uiLang]} / ${LANG_SHORT_LABELS[voiceLang]}`;
}

function isValidLang(v: unknown): v is Lang {
  return v === 'zh' || v === 'ja' || v === 'en';
}

export function loadLangSettings(): LangSettings {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LangSettings>;
      const uiLang = isValidLang(parsed.uiLang) ? parsed.uiLang : DEFAULT_LANG;
      const voiceLang = isValidLang(parsed.voiceLang) ? parsed.voiceLang : DEFAULT_LANG;
      return {
        uiLang,
        bannerLang: voiceLang,
        voiceLang,
      };
    }
  } catch {
    // 忽略本地存储读取异常
  }
  return {
    uiLang: DEFAULT_LANG,
    bannerLang: DEFAULT_LANG,
    voiceLang: DEFAULT_LANG,
  };
}

export function getDict(lang: Lang): LocaleDict {
  return DICTIONARIES[lang] ?? zh;
}

export function useLangSettings() {
  const [settings, setSettings] = useState<LangSettings>(loadLangSettings);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // 忽略本地存储写入异常
    }
  }, [settings]);

  const setUiLang = useCallback((lang: Lang) => {
    setSettings((prev) => ({ ...prev, uiLang: lang }));
  }, []);

  /** 切换角色配音语种，并同步绑定喊话弹字语种 */
  const setVoiceLang = useCallback((lang: Lang) => {
    setSettings((prev) => ({ ...prev, voiceLang: lang, bannerLang: lang }));
  }, []);

  return {
    settings,
    dict: getDict(settings.uiLang),
    setUiLang,
    setVoiceLang,
  };
}
