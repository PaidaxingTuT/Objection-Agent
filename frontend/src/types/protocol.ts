export type Lang = 'zh' | 'ja' | 'en';

export type EvidenceKind = 'text' | 'image' | 'badge';

export interface EvidenceItem {
  id: string;
  name: string;
  kind: EvidenceKind;
  content: string;
  image_base64?: string;
  mime_type?: string;
}

export interface StartTrialRequest {
  task: string;
  ui_lang: Lang;
  evidence: EvidenceItem[];
}

export interface StartTrialResponse {
  thread_id: string;
  hp: number;
  evidence: EvidenceItem[];
}

export type TrialAction = 'rebut' | 'hold_it' | 'present';

export interface RespondRequest {
  action: TrialAction;
  message: string;
  evidence_id?: string | null;
  new_evidence?: EvidenceItem | null;
}

export interface RespondResponse {
  status: string;
  thread_id: string;
}

export type EventType = 'dialogue' | 'evidence_closeup' | 'verdict' | 'error';

export type SpeakerId = 'phoenix' | 'edgeworth' | 'judge' | 'ema' | 'system';

export type CameraId = 'defense' | 'prosecution' | 'judge' | 'witness' | 'overview';

export type BannerType = 'OBJECTION' | 'HOLD_IT' | 'TAKE_THAT' | 'GUILTY' | 'NOT_GUILTY';

export type SfxType =
  | 'objection'
  | 'hold_it'
  | 'take_that'
  | 'desk_slam'
  | 'gavel'
  | 'damage'
  | 'shock'
  | 'realization'
  | 'evidence_shoop'
  | 'gallery_cheer'
  | 'guilty'
  | 'badum'
  | 'lightbulb'
  | 'supershock'
  | 'dramapound';

export type BgmType =
  | 'keep'
  | 'silence'
  | 'trial'
  | 'cross_exam'
  | 'objection'
  | 'press'
  | 'pursuit'
  | 'victory';

export interface HighlightBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PointerCoord {
  x: number;
  y: number;
}

export interface EvidenceCloseupData {
  evidence_id: string;
  title: string;
  image_url: string;
  highlight_box?: HighlightBox | null;
  pointer?: PointerCoord | null;
  callout?: string | null;
}

/** 指向下一条正式事件的预览快照。空文本表示撤回。 */
export interface CourtPreview {
  for_seq: number;
  speaker: SpeakerId;
  text: string;
}

export interface CourtEvent {
  seq: number;
  type: EventType;
  speaker: SpeakerId;
  camera: CameraId;
  pose: string;
  banner: BannerType | null;
  sfx: SfxType | string | null;
  bgm: BgmType | string | null;
  shake: boolean;
  flash: boolean;
  hp: number;
  text: string;
  evidence_closeup?: EvidenceCloseupData | null;
  await_user: boolean;
  trial_finished: boolean;
}
