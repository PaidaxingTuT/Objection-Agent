import type { CameraId, SpeakerId } from './protocol';

export interface CameraAssetConfig {
  id: CameraId;
  bg: string;
  fg: string | null;
  isTrackCamera: boolean;
  trackIndex: number;
}

export interface CharacterTheme {
  id: SpeakerId;
  bgColor: string;
  accentColor: string;
  borderColor: string;
  gender: 'male' | 'female';
}

export interface SpritePair {
  talk: string;
  idle: string;
  singleState?: boolean;
}
