import React, { useEffect, useState } from 'react';
import { TRACK_SLOT_COUNT } from '../config/constants';
import type { CameraId, SpeakerId } from '../types/protocol';
import type { LocaleDict } from '../i18n/locales/zh';
import {
  ACTION_BG,
  CAMERA_CONFIGS,
  CHARACTER_THEMES,
  getSpritePair,
} from '../engine/assetMap';

interface CharacterSpriteProps {
  speaker: SpeakerId;
  pose: string;
  isTalking: boolean;
  dict: LocaleDict;
}

const CharacterSprite: React.FC<CharacterSpriteProps> = ({
  speaker,
  pose,
  isTalking,
  dict,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const pair = getSpritePair(speaker, pose);
  const src = pair ? (isTalking ? pair.talk : pair.idle) : null;

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  if (speaker === 'system') return null;

  const theme = CHARACTER_THEMES[speaker];
  const speakerName = dict.speakers[speaker] || speaker;
  const poseLabel = dict.poses[pose] || pose;

  if (!src || imgFailed) {
    return (
      <div className="pointer-events-none absolute inset-0 z-10 flex items-end justify-center pb-[12%]">
        <div
          className={`flex h-[68%] w-[46%] flex-col items-center justify-center rounded-t-2xl border-2 px-4 text-center shadow-2xl transition-transform ${
            isTalking ? 'scale-[1.02]' : 'scale-100'
          }`}
          style={{
            backgroundColor: theme.bgColor,
            borderColor: theme.borderColor,
          }}
        >
          <div
            className="mb-2 h-16 w-16 rounded-full border-2 flex items-center justify-center text-2xl font-bold text-white shadow-md"
            style={{ borderColor: theme.accentColor, backgroundColor: 'rgba(0,0,0,0.28)' }}
          >
            {speakerName.slice(0, 1)}
          </div>
          <div className="font-pixel text-base text-white sm:text-lg">{speakerName}</div>
          <div
            className="mt-1.5 rounded-full px-3 py-0.5 text-xs font-semibold text-white/95"
            style={{ backgroundColor: 'rgba(0,0,0,0.35)' }}
          >
            {poseLabel} {isTalking ? '💬' : ''}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-end justify-center">
      <img
        src={src}
        alt={`${speakerName} - ${poseLabel}`}
        onError={() => setImgFailed(true)}
        className={`pixelated h-[92%] max-w-full object-contain object-bottom select-none ${
          speaker === 'judge'
            ? 'portrait:h-full portrait:w-full portrait:object-cover portrait:object-center'
            : 'portrait:object-[center_35%]'
        }`}
        draggable={false}
      />
    </div>
  );
};

interface SceneLayerProps {
  bgSrc: string;
  fgSrc: string | null;
  fallbackGradient: string;
  children?: React.ReactNode;
}

const SceneSlot: React.FC<SceneLayerProps> = ({
  bgSrc,
  fgSrc,
  fallbackGradient,
  children,
}) => {
  const [bgFailed, setBgFailed] = useState(false);
  const [fgFailed, setFgFailed] = useState(false);

  useEffect(() => {
    setBgFailed(false);
  }, [bgSrc]);

  useEffect(() => {
    setFgFailed(false);
  }, [fgSrc]);

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ background: fallbackGradient }}
    >
      {/* 第 1 层：法庭背景 */}
      {!bgFailed && (
        <img
          src={bgSrc}
          alt=""
          onError={() => setBgFailed(true)}
          className="pixelated pointer-events-none absolute inset-0 z-0 h-full w-full object-cover select-none"
          draggable={false}
        />
      )}

      {/* 第 2 层：角色动态立绘 */}
      {children}

      {/* 第 3 层：前景桌台（遮挡角色下半身） */}
      {fgSrc && !fgFailed && (
        <img
          src={fgSrc}
          alt=""
          onError={() => setFgFailed(true)}
          className="pixelated pointer-events-none absolute inset-0 z-20 h-full w-full object-cover object-bottom select-none"
          draggable={false}
        />
      )}
    </div>
  );
};

interface CameraTrackProps {
  camera: CameraId;
  isPanning: boolean;
  useActionBg: boolean;
  speaker: SpeakerId;
  pose: string;
  isTalking: boolean;
  dict: LocaleDict;
}

export const CameraTrack: React.FC<CameraTrackProps> = ({
  camera,
  isPanning,
  useActionBg,
  speaker,
  pose,
  isTalking,
  dict,
}) => {
  const config = CAMERA_CONFIGS[camera] ?? CAMERA_CONFIGS.judge;

  const actionOverlay = useActionBg ? (
    <div className="pointer-events-none absolute inset-0 z-25">
      <SceneSlot
        bgSrc={ACTION_BG}
        fgSrc={null}
        fallbackGradient="radial-gradient(circle at center, #1d4ed8 0%, #0f172a 75%)"
      />
    </div>
  ) : null;

  // 裁判席与法庭全景采用经典瞬切
  if (!config.isTrackCamera) {
    return (
      <div className="relative h-full w-full overflow-hidden">
        <SceneSlot
          bgSrc={config.bg}
          fgSrc={config.fg}
          fallbackGradient="linear-gradient(180deg, #3b2414 0%, #1c120a 100%)"
        >
          {camera === 'judge' && (
            <CharacterSprite
              speaker={speaker === 'system' ? 'judge' : speaker}
              pose={pose}
              isTalking={isTalking}
              dict={dict}
            />
          )}
        </SceneSlot>
        {actionOverlay}
      </div>
    );
  }

  // 横向平移轨道：辩护席 (0) <-> 证人席 (1) <-> 检察席 (2)
  // 喊话速度线叠加期间保持轨道挂载，确保喊话结束后 CSS translate3d 仍可平滑扫镜。
  const translatePct = -(config.trackIndex * (100 / TRACK_SLOT_COUNT));

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        className={`camera-track ${isPanning ? 'panning' : ''}`}
        style={{ transform: `translate3d(${translatePct}%, 0, 0)` }}
      >
        {/* 轨道槽 0：辩护席 */}
        <div className="camera-slot">
          <SceneSlot
            bgSrc={CAMERA_CONFIGS.defense.bg}
            fgSrc={CAMERA_CONFIGS.defense.fg}
            fallbackGradient="linear-gradient(180deg, #172554 0%, #0f172a 100%)"
          >
            {camera === 'defense' && (
              <CharacterSprite
                speaker={speaker}
                pose={pose}
                isTalking={isTalking}
                dict={dict}
              />
            )}
          </SceneSlot>
        </div>

        {/* 轨道槽 1：证人席 */}
        <div className="camera-slot">
          <SceneSlot
            bgSrc={CAMERA_CONFIGS.witness.bg}
            fgSrc={CAMERA_CONFIGS.witness.fg}
            fallbackGradient="linear-gradient(180deg, #1e293b 0%, #0f172a 100%)"
          >
            {camera === 'witness' && (
              <CharacterSprite
                speaker={speaker}
                pose={pose}
                isTalking={isTalking}
                dict={dict}
              />
            )}
          </SceneSlot>
        </div>

        {/* 轨道槽 2：检察席 */}
        <div className="camera-slot">
          <SceneSlot
            bgSrc={CAMERA_CONFIGS.prosecution.bg}
            fgSrc={CAMERA_CONFIGS.prosecution.fg}
            fallbackGradient="linear-gradient(180deg, #3f0e1f 0%, #140812 100%)"
          >
            {camera === 'prosecution' && (
              <CharacterSprite
                speaker={speaker}
                pose={pose}
                isTalking={isTalking}
                dict={dict}
              />
            )}
          </SceneSlot>
        </div>
      </div>
      {actionOverlay}
    </div>
  );
};
