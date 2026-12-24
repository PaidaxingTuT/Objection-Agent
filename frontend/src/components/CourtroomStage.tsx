import React from 'react';
import type { CameraId, Lang, SpeakerId } from '../types/protocol';
import type { StageSnapshot } from '../engine/eventQueue';
import type { LocaleDict } from '../i18n/locales/zh';
import { CameraTrack } from './CameraTrack';
import { BannerOverlay } from './BannerOverlay';
import { GavelOverlay } from './GavelOverlay';
import { EvidenceCloseup } from './EvidenceCloseup';
import { DialogueBox } from './DialogueBox';

const PREVIEW_CAMERA: Record<SpeakerId, CameraId> = {
  phoenix: 'defense',
  edgeworth: 'prosecution',
  judge: 'judge',
  ema: 'witness',
  system: 'overview',
};

interface CourtroomStageProps {
  snapshot: StageSnapshot;
  bannerLang: Lang;
  uiLang: Lang;
  dict: LocaleDict;
  streamStatus: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';
  reconnectAttempt: number;
  onAdvance: () => void;
  bottomPanel?: React.ReactNode;
}

export const CourtroomStage: React.FC<CourtroomStageProps> = ({
  snapshot,
  bannerLang,
  uiLang,
  dict,
  streamStatus,
  reconnectAttempt,
  onAdvance,
  bottomPanel,
}) => {
  const { preview } = snapshot;
  const speaker = preview?.speaker ?? snapshot.speaker;
  return (
    <div
      key={snapshot.shakeKey}
      onClick={onAdvance}
      className={`relative h-full w-full overflow-hidden bg-black ${
        snapshot.shakeKey > 0 ? 'animate-court-shake' : ''
      }`}
    >
      {/* 第 1~3 层：背景、角色立绘、前景桌台与横向平移轨道 */}
      <CameraTrack
        camera={preview ? PREVIEW_CAMERA[speaker] : snapshot.camera}
        isPanning={snapshot.isPanning}
        useActionBg={snapshot.useActionBg}
        speaker={speaker}
        pose={preview ? 'normal' : snapshot.pose}
        isTalking={Boolean(preview) || snapshot.isTalking}
        dict={dict}
      />

      {/* 第 4a 层：证物特写窗 + 弹跳指证小手指 */}
      <EvidenceCloseup
        data={preview ? null : snapshot.evidenceCloseup}
        highlightReady={snapshot.closeupHighlightReady}
        dict={dict}
      />

      {/* 第 4b 层：裁判长木槌敲击分帧动画 */}
      <GavelOverlay visible={snapshot.showGavel} fallbackLabel={dict.stage.gavelFallback} />

      {/* 第 4c 层：全屏独立喊话大字 / 宣判印章 */}
      <BannerOverlay
        banner={snapshot.activeBanner}
        bannerLang={bannerLang}
        uiLang={uiLang}
      />

      {/* 第 4d 层：全屏白闪 / 红闪特效 */}
      {snapshot.flashType && (
        <div
          key={snapshot.flashKey}
          className={`pointer-events-none absolute inset-0 z-50 ${
            snapshot.flashType === 'red'
              ? 'animate-flash-red bg-red-600'
              : 'animate-flash-white bg-white'
          }`}
        />
      )}

      {/* 第 5 层：底部垂直堆叠区（经典 NDS 对话框稳居输入框/结案栏正上方，零重叠） */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 px-3 pb-3 sm:px-6 sm:pb-4">
        <DialogueBox
          visible={(Boolean(preview) || snapshot.dialogueVisible) && !snapshot.activeBanner && !snapshot.showGavel}
          speaker={speaker}
          text={preview?.text ?? snapshot.displayedText}
          isTypingComplete={!preview && snapshot.isTypingComplete}
          waitingForAdvance={snapshot.waitingForAdvance}
          dict={dict}
          onAdvance={onAdvance}
        />
        {bottomPanel}
      </div>

      {/* 等待服务端首条事件时的居中提示徽章 */}
      {!snapshot.currentEvent && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/45">
          <div className="flex items-center gap-2.5 rounded-sm border-2 border-amber-400/70 bg-[#081329]/95 px-5 py-2.5 text-sm text-amber-100 shadow-2xl">
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-amber-400" />
            <span className="font-pixel tracking-wide">
              {streamStatus === 'reconnecting'
                ? dict.stage.reconnecting(reconnectAttempt)
                : dict.stage.waitingServer}
            </span>
          </div>
        </div>
      )}

      {/* 生成期间保留状态提示，只有正式台词允许步进。 */}
      {snapshot.waitingBackend && streamStatus !== 'reconnecting' && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-40 -translate-x-1/2">
          <div className="flex items-center gap-2.5 rounded-sm border-2 border-amber-400/75 bg-[#081329]/92 px-4 py-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.75)] backdrop-blur-xs">
            <span className="h-2 w-2 animate-ping rounded-full bg-amber-400" />
            <span role="status" className="font-pixel text-xs tracking-wider text-amber-100 sm:text-sm">
              {preview ? dict.stage.speaking : dict.stage.deliberating}
            </span>
          </div>
        </div>
      )}

      {/* 断线重连提示条 */}
      {streamStatus === 'reconnecting' && snapshot.currentEvent && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-50 -translate-x-1/2 rounded-sm border-2 border-amber-400/75 bg-amber-950/95 px-3 py-1 text-xs font-bold text-amber-100 shadow-lg">
          {dict.stage.reconnecting(reconnectAttempt)}
        </div>
      )}
    </div>
  );
};
