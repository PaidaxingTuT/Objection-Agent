import type { Lang, PointerCoord } from '../types/protocol';

/** 静态素材与后端 API 基础路径 */
export const ASSETS_BASE = '/assets';
export const API_BASE = '/api';

/** 静态素材子目录路径 */
export const ASSET_PATHS = {
  bg: `${ASSETS_BASE}/bg`,
  fg: `${ASSETS_BASE}/bg/fg`,
  sprites: `${ASSETS_BASE}/sprites`,
  banners: `${ASSETS_BASE}/banners`,
  ui: `${ASSETS_BASE}/ui`,
  uiTextbox: `${ASSETS_BASE}/ui/textbox`,
  uiEvidence: `${ASSETS_BASE}/ui/evidence`,
  uiGavel: `${ASSETS_BASE}/ui/gavel_slam`,
  bgm: `${ASSETS_BASE}/audio/bgm`,
  sfx: `${ASSETS_BASE}/audio/sfx`,
  voice: `${ASSETS_BASE}/audio/voice`,
} as const;

/** SSE 演出协议事件名 */
export const SSE_EVENT_COURT = 'court_event';

/** 后端 REST / SSE 路由构造器 */
export const API_ENDPOINTS = {
  trialStart: () => `${API_BASE}/trial/start`,
  trialStream: (threadId: string, afterSeq: number) =>
    `${API_BASE}/trial/${encodeURIComponent(threadId)}/stream?after_seq=${afterSeq}`,
  trialRespond: (threadId: string) =>
    `${API_BASE}/trial/${encodeURIComponent(threadId)}/respond`,
} as const;

/** 支持的三语配置（界面 / 弹字 / 语音） */
export const SUPPORTED_LANGS: readonly Lang[] = ['zh', 'ja', 'en'] as const;
export const DEFAULT_LANG: Lang = 'zh';
export const LANG_STORAGE_KEY = 'objection-agent-lang-settings-v1';

/** 庭审基础规则常量 */
export const INITIAL_HP = 5;
export const MAX_HP = 5;
export const BADGE_EVIDENCE_ID = 'badge';

/** 演出节拍与动画时长（毫秒） */
export const BANNER_DURATION_MS = 860;
export const VERDICT_LEFT_TO_RIGHT_MS = 450;
export const VERDICT_HOLD_MS = 1050;
export const VERDICT_BURST_MS = 360;
export const VERDICT_CONFETTI_DURATION_MS = 2400;
export const VERDICT_CONFETTI_COUNT = 84;
export const CAMERA_PAN_DURATION_MS = 390;
export const GAVEL_FRAME_1_MS = 160;
export const GAVEL_FRAME_2_MS = 320;
export const GAVEL_DURATION_MS = 720;
export const EVIDENCE_HIGHLIGHT_DELAY_MS = 320;
export const TYPEWRITER_START_DELAY_MS = 28;
export const TYPEWRITER_INTERVAL_MS = 52;
export const TYPEWRITER_PUNCTUATION_MS = 220;
export const AUTO_CONTINUE_BEAT_MS = 350;
export const AUTOPLAY_DELAY_MS = 1200;

/** 音频引擎增益与节流参数 */
export const AUDIO_DEFAULT_VOLUME = 0.7;
export const AUDIO_BGM_GAIN = 0.42;
export const AUDIO_SFX_GAIN = 0.85;
export const AUDIO_BLIP_GAIN = 0.45;
export const AUDIO_BGM_FADE_MS = 400;
export const AUDIO_BGM_STOP_FADE_MS = 300;
export const AUDIO_BLIP_THROTTLE_MS = 65;

/** 网络重连与请求超时参数 */
export const SSE_RECONNECT_DELAYS_MS: readonly number[] = [
  1000, 2000, 4000, 8000, 16000,
] as const;
export const RESPOND_TIMEOUT_MS = 30000;

/** 证物上传校验限制 */
export const MAX_TEXT_FILE_BYTES = 50 * 1024;
export const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_TEXT_EXTENSIONS: readonly string[] = [
  '.txt',
  '.md',
  '.json',
  '.csv',
  '.py',
  '.ts',
  '.js',
  '.html',
  '.yaml',
  '.yml',
] as const;
export const ALLOWED_IMAGE_MIMES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;
export const TEXT_PREVIEW_SLICE_LEN = 260;
export const LIST_SNIPPET_SLICE_LEN = 40;

/** 镜头轨道与证物特写默认布局 */
export const TRACK_SLOT_COUNT = 3;
export const FALLBACK_POINTER_COORD: PointerCoord = {
  x: 50,
  y: 50,
};
export const POINTER_MAX_PERCENT = 92;
