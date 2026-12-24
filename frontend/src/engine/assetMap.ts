import { ASSET_PATHS, ASSETS_BASE } from '../config/constants';
import type { BannerType, CameraId, Lang, SpeakerId } from '../types/protocol';
import type { CameraAssetConfig, CharacterTheme, SpritePair } from '../types/assets';

export { ASSETS_BASE };

export const CHARACTER_THEMES: Record<SpeakerId, CharacterTheme> = {
  phoenix: {
    id: 'phoenix',
    bgColor: '#1e40af',
    accentColor: '#60a5fa',
    borderColor: '#93c5fd',
    gender: 'male',
  },
  edgeworth: {
    id: 'edgeworth',
    bgColor: '#881337',
    accentColor: '#fb7185',
    borderColor: '#fda4af',
    gender: 'male',
  },
  judge: {
    id: 'judge',
    bgColor: '#78350f',
    accentColor: '#fbbf24',
    borderColor: '#fcd34d',
    gender: 'male',
  },
  ema: {
    id: 'ema',
    bgColor: '#065f46',
    accentColor: '#34d399',
    borderColor: '#6ee7b7',
    gender: 'female',
  },
  system: {
    id: 'system',
    bgColor: '#1e293b',
    accentColor: '#94a3b8',
    borderColor: '#cbd5e1',
    gender: 'male',
  },
};

export const CAMERA_CONFIGS: Record<CameraId, CameraAssetConfig> = {
  defense: {
    id: 'defense',
    bg: `${ASSET_PATHS.bg}/bg_counsel.png`,
    fg: `${ASSET_PATHS.fg}/aj_bench_left.png`,
    isTrackCamera: true,
    trackIndex: 0,
  },
  witness: {
    id: 'witness',
    bg: `${ASSET_PATHS.bg}/bg_main.png`,
    fg: `${ASSET_PATHS.fg}/witness_stand.png`,
    isTrackCamera: true,
    trackIndex: 1,
  },
  prosecution: {
    id: 'prosecution',
    bg: `${ASSET_PATHS.bg}/bg_court.png`,
    fg: `${ASSET_PATHS.fg}/pr_bench.png`,
    isTrackCamera: true,
    trackIndex: 2,
  },
  judge: {
    id: 'judge',
    bg: `${ASSET_PATHS.bg}/bg_judge.png`,
    fg: null,
    isTrackCamera: false,
    trackIndex: -1,
  },
  overview: {
    id: 'overview',
    bg: `${ASSET_PATHS.bg}/bg_court.png`,
    fg: null,
    isTrackCamera: false,
    trackIndex: -1,
  },
};

export const ACTION_BG = `${ASSET_PATHS.bg}/bg_action.png`;
export const BADGE_IMG = `${ASSET_PATHS.banners}/badge.png`;
export const POINTER_IMG = `${ASSET_PATHS.ui}/pointer.png`;
export const TEXTBOX_BG = `${ASSET_PATHS.uiTextbox}/mainbox.png`;
export const TEXTBOX_ARROW = `${ASSET_PATHS.uiTextbox}/arrow.gif`;
export const EVIDENCE_BG = `${ASSET_PATHS.uiEvidence}/evidence-bg.png`;

export const GAVEL_ASSETS = {
  bg: `${ASSET_PATHS.uiGavel}/gavel_slam_bg.png`,
  block: `${ASSET_PATHS.uiGavel}/gavel_slam_block.png`,
  gavel1: `${ASSET_PATHS.uiGavel}/gavel_slam_gavel_1.png`,
  gavel2: `${ASSET_PATHS.uiGavel}/gavel_slam_gavel_2.png`,
  gavel3: `${ASSET_PATHS.uiGavel}/gavel_slam_gavel_3.png`,
  impact: `${ASSET_PATHS.uiGavel}/gavel_slam_additive_impact.png`,
};

/** 开庭首屏与法庭全景外围底景素材路径 */
export const START_SCREEN_ASSETS = {
  courtBg: `${ASSET_PATHS.bg}/bg_court.png`,
  badge: BADGE_IMG,
} as const;

export function getSpritePair(speaker: SpeakerId, pose: string): SpritePair | null {
  if (speaker === 'system') return null;

  const p = (pose || 'normal').toLowerCase();
  const dir = `${ASSET_PATHS.sprites}/${speaker}`;

  if (speaker === 'phoenix') {
    switch (p) {
      case 'confident':
        return { talk: `${dir}/phoenix-confident-talk.gif`, idle: `${dir}/phoenix-confident-idle.gif` };
      case 'pointing':
        return { talk: `${dir}/phoenix-pointing-talk.gif`, idle: `${dir}/phoenix-pointing-idle.gif` };
      case 'desk_slam':
      case 'deskslam':
        return {
          talk: `${dir}/phoenix-deskslam.gif`,
          idle: `${dir}/phoenix-handsondesk-idle.gif`,
          singleState: true,
        };
      case 'sweat':
      case 'sweating':
        return { talk: `${dir}/phoenix-sweating-talk.gif`, idle: `${dir}/phoenix-sweating-idle.gif` };
      case 'damage':
      case 'surprised':
      case 'ohshit':
        return { talk: `${dir}/phoenix-ohshit.gif`, idle: `${dir}/phoenix-ohshit.gif`, singleState: true };
      case 'thinking':
        return { talk: `${dir}/phoenix-thinking-talk.gif`, idle: `${dir}/phoenix-thinking-idle.gif` };
      case 'document':
        return { talk: `${dir}/phoenix-document-talk.gif`, idle: `${dir}/phoenix-document-idle.gif` };
      case 'sheepish':
        return { talk: `${dir}/phoenix-sheepish-talk.gif`, idle: `${dir}/phoenix-sheepish-idle.gif` };
      case 'objecting':
        return { talk: `${dir}/phoenix-objecting.gif`, idle: `${dir}/phoenix-pointing-idle.gif`, singleState: true };
      case 'nodding':
        return { talk: `${dir}/phoenix-nodding.gif`, idle: `${dir}/phoenix-normal-idle.gif`, singleState: true };
      case 'headshake':
        return { talk: `${dir}/phoenix-headshake.gif`, idle: `${dir}/phoenix-normal-idle.gif`, singleState: true };
      case 'zoom':
        return { talk: `${dir}/phoenix-zoom-talk.gif`, idle: `${dir}/phoenix-zoom-idle.gif` };
      default:
        return { talk: `${dir}/phoenix-normal-talk.gif`, idle: `${dir}/phoenix-normal-idle.gif` };
    }
  }

  if (speaker === 'edgeworth') {
    switch (p) {
      case 'confident':
        return { talk: `${dir}/edgeworth-confident-talk.gif`, idle: `${dir}/edgeworth-confident-idle.gif` };
      case 'pointing':
        return { talk: `${dir}/edgeworth-pointing-talk.gif`, idle: `${dir}/edgeworth-pointing-idle.gif` };
      case 'desk_slam':
      case 'deskslam':
        return {
          talk: `${dir}/edgeworth-deskslam.gif`,
          idle: `${dir}/edgeworth-handondesk-idle.gif`,
          singleState: true,
        };
      case 'damage':
      case 'surprised':
        return { talk: `${dir}/edgeworth-damage.gif`, idle: `${dir}/edgeworth-damage.gif`, singleState: true };
      case 'sweat':
      case 'strained':
        return { talk: `${dir}/edgeworth-strained-talk.gif`, idle: `${dir}/edgeworth-strained-idle.gif` };
      case 'thinking':
        return { talk: `${dir}/edgeworth-thinking-talk.gif`, idle: `${dir}/edgeworth-thinking-idle.gif` };
      case 'shrug':
        return { talk: `${dir}/edgeworth-shrug.gif`, idle: `${dir}/edgeworth-shrug.gif`, singleState: true };
      case 'document':
        return { talk: `${dir}/edgeworth-document-talk.gif`, idle: `${dir}/edgeworth-document-idle.gif` };
      case 'bow':
        return { talk: `${dir}/edgeworth-bow.gif`, idle: `${dir}/edgeworth-normal-idle.gif`, singleState: true };
      case 'zoom':
        return { talk: `${dir}/edgeworth-zoom-talk.gif`, idle: `${dir}/edgeworth-zoom-idle.gif` };
      default:
        return { talk: `${dir}/edgeworth-normal-talk.gif`, idle: `${dir}/edgeworth-normal-idle.gif` };
    }
  }

  if (speaker === 'judge') {
    switch (p) {
      case 'surprised':
      case 'damage':
        return { talk: `${dir}/judge-surprised-talk.gif`, idle: `${dir}/judge-surprised-idle.gif` };
      case 'warning':
      case 'desk_slam':
        return { talk: `${dir}/judge-warning-talk.gif`, idle: `${dir}/judge-warning-idle.gif` };
      case 'thinking':
        return { talk: `${dir}/judge-thinking.gif`, idle: `${dir}/judge-thinking.gif`, singleState: true };
      case 'nodding':
        return { talk: `${dir}/judge-nodding.gif`, idle: `${dir}/judge-normal-idle.gif`, singleState: true };
      case 'headshake':
        return { talk: `${dir}/judge-headshake.gif`, idle: `${dir}/judge-normal-idle.gif`, singleState: true };
      default:
        return { talk: `${dir}/judge-normal-talk.gif`, idle: `${dir}/judge-normal-idle.gif` };
    }
  }

  // 宝月茜立绘映射
  switch (p) {
    case 'confident':
      return { talk: `${dir}/ema-confident-talk.gif`, idle: `${dir}/ema-confident-idle.gif` };
    case 'pumped':
    case 'pointing':
      return { talk: `${dir}/ema-pumped-talk.gif`, idle: `${dir}/ema-pumped-idle.gif` };
    case 'notes':
    case 'document':
      return { talk: `${dir}/ema-notes-talk.gif`, idle: `${dir}/ema-notes-idle.gif` };
    case 'thinking':
      return { talk: `${dir}/ema-thinking-talk.gif`, idle: `${dir}/ema-thinking-idle.gif` };
    case 'surprised':
    case 'sweat':
      return { talk: `${dir}/ema-surprised-talk.gif`, idle: `${dir}/ema-surprised-idle.gif` };
    case 'cheerful':
      return { talk: `${dir}/ema-cheerful-talk.gif`, idle: `${dir}/ema-cheerful-idle.gif` };
    case 'serious':
    case 'warning':
      return { talk: `${dir}/ema-serious-talk.gif`, idle: `${dir}/ema-serious-idle.gif` };
    default:
      return { talk: `${dir}/ema-normal-talk.gif`, idle: `${dir}/ema-normal-idle.gif` };
  }
}

export function getBannerImagePath(banner: BannerType, lang: Lang): string | null {
  const table: Partial<Record<BannerType, Record<Lang, string>>> = {
    OBJECTION: {
      zh: 'yiyi.png',
      ja: 'igiari.png',
      en: 'objection.png',
    },
    HOLD_IT: {
      zh: 'dengdeng.png',
      ja: 'matta.png',
      en: 'holdit.png',
    },
    TAKE_THAT: {
      zh: 'kanzhao.png',
      ja: 'kurae.png',
      en: 'takethat.png',
    },
  };
  const file = table[banner]?.[lang];
  return file ? `${ASSET_PATHS.banners}/${file}` : null;
}

export function getVoiceAudioPath(
  speaker: SpeakerId,
  banner: BannerType,
  lang: Lang
): string | null {
  const isEdgeworth = speaker === 'edgeworth';
  const charFolder = isEdgeworth ? 'yuj' : 'cbt';

  const cbtMap: Partial<Record<BannerType, Record<Lang, string>>> = {
    OBJECTION: { zh: 'yiyi.mp3', ja: 'igiari.mp3', en: 'objection.mp3' },
    HOLD_IT: { zh: 'dengdeng.mp3', ja: 'matta.mp3', en: 'holdit.mp3' },
    TAKE_THAT: { zh: 'kanzhao.mp3', ja: 'kurae.mp3', en: 'takethat.mp3' },
  };

  const yujMap: Partial<Record<BannerType, Record<Lang, string>>> = {
    OBJECTION: { zh: 'yiyi.mp3', ja: 'igiari.mp3', en: 'objection.mp3' },
    HOLD_IT: { zh: 'fandui.mp3', ja: 'matta.mp3', en: 'holdit.mp3' },
    TAKE_THAT: { zh: 'yiyi.mp3', ja: 'kurae.mp3', en: 'takethat.mp3' },
  };

  const file = (isEdgeworth ? yujMap : cbtMap)[banner]?.[lang];
  return file ? `${ASSET_PATHS.voice}/${charFolder}/${file}` : null;
}

export function getBgmPath(bgm: string | null | undefined): string | null {
  if (!bgm || bgm === 'keep' || bgm === 'silence') return null;
  const map: Record<string, string> = {
    trial: 'trial.mp3',
    cross_exam: 'cross-moderato.mp3',
    objection: 'objection.mp3',
    press: 'press.mp3',
    pursuit: 'pursuit.mp3',
    victory: 'pursuit.mp3',
  };
  const file = map[bgm] ?? 'trial.mp3';
  return `${ASSET_PATHS.bgm}/${file}`;
}

export function getSfxPath(sfx: string | null | undefined): string | null {
  if (!sfx) return null;
  const map: Record<string, string> = {
    objection: 'sfx-objection.wav',
    hold_it: 'sfx-objection.wav',
    take_that: 'sfx-objection.wav',
    desk_slam: 'sfx-deskslam.wav',
    gavel: 'sfx-gavel.wav',
    damage: 'sfx-damage1.wav',
    shock: 'sfx-shock.wav',
    supershock: 'sfx-supershock.wav',
    realization: 'sfx-realization.wav',
    lightbulb: 'sfx-lightbulb.wav',
    evidence_shoop: 'sfx-evidenceshoop.wav',
    gallery_cheer: 'sfx-gallerycheer.wav',
    guilty: 'sfx-guilty.wav',
    badum: 'sfx-badum.wav',
    dramapound: 'sfx-dramapound.wav',
    blip_male: 'sfx-blipmale.wav',
    blip_female: 'sfx-blipfemale.wav',
    select: 'sfx-selectblip.wav',
  };
  const file = map[sfx];
  return file ? `${ASSET_PATHS.sfx}/${file}` : null;
}

export function isShoutBanner(banner: BannerType | null | undefined): banner is 'OBJECTION' | 'HOLD_IT' | 'TAKE_THAT' {
  return banner === 'OBJECTION' || banner === 'HOLD_IT' || banner === 'TAKE_THAT';
}

export function isVerdictBanner(banner: BannerType | null | undefined): banner is 'GUILTY' | 'NOT_GUILTY' {
  return banner === 'GUILTY' || banner === 'NOT_GUILTY';
}

/**
 * 前端兜底清洗：当本事件已弹出喊话大字时，剥离对话框正文开头可能残留的重复喊话前缀。
 */
const SHOUT_PREFIX_REGEX =
  /^\s*[「『"“']?\s*(?:异议|異議あり|異議|反对|反對|等等|待った|看招|くらえ|看这个|Objection|Hold\s+it|Take\s+that)\s*[!！。,.，:：]*\s*[」』"”']?\s*/i;

export function stripShoutPrefix(text: string, hasShoutBanner: boolean): string {
  if (!text) return '';
  if (!hasShoutBanner) return text;
  const cleaned = text.replace(SHOUT_PREFIX_REGEX, '').trim();
  return cleaned.length > 0 ? cleaned : text;
}
