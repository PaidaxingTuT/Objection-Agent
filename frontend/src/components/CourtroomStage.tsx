import React, { useLayoutEffect, useRef } from 'react';
import type { Lang } from '../types/protocol';
import type { StageSnapshot } from '../engine/eventQueue';
import { isVerdictBanner } from '../engine/assetMap';
import type { LocaleDict } from '../i18n/locales/zh';
import { CameraTrack } from './CameraTrack';
import { BannerOverlay } from './BannerOverlay';
import { ConfettiOverlay } from './ConfettiOverlay';
import { GavelOverlay } from './GavelOverlay';
import { EvidenceCloseup } from './EvidenceCloseup';
import { DialogueBox } from './DialogueBox';

interface CourtroomStageProps {
  snapshot: StageSnapshot;
  bannerLang: Lang;
  uiLang: Lang;
  dict: LocaleDict;
  streamStatus: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';
  reconnectAttempt: number;
  onAdvance: () => void;
  onPageLength: (length: number) => void;
  controlPanel?: React.ReactNode;
}

export const CourtroomStage: React.FC<CourtroomStageProps> = ({
  snapshot,
  bannerLang,
  uiLang,
  dict,
  streamStatus,
  reconnectAttempt,
  onAdvance,
  onPageLength,
  controlPanel,
}) => {
  const panelVisible = snapshot.awaitUser || snapshot.trialFinished;
  const reservePanel = !isVerdictBanner(snapshot.currentEvent?.banner) &&
    (panelVisible || snapshot.currentEvent?.await_user || snapshot.currentEvent?.trial_finished);
  const panelRef = useRef<HTMLDivElement>(null);
  const dialogueRef = useRef<HTMLDivElement>(null);
  const showDialogue = snapshot.dialogueVisible && !snapshot.activeBanner && !snapshot.showGavel;

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const space = dialogueRef.current;
    const dialogue = space?.firstElementChild as HTMLElement | null;
    if (!panel || !space || !dialogue) return;

    // 面板在布局中占位用于分页，视觉上移到发言框正上方，保持两者间距。
    const positionPanel = () => {
      const freeSpace = Math.max(0, space.clientHeight - dialogue.offsetHeight);
      panel.style.transform = `translateY(${freeSpace}px)`;
    };
    positionPanel();
    const observer = new ResizeObserver(positionPanel);
    observer.observe(space);
    observer.observe(panel);
    observer.observe(dialogue);
    return () => observer.disconnect();
  }, [reservePanel, showDialogue, snapshot.shakeKey]);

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
        camera={snapshot.camera}
        isPanning={snapshot.isPanning}
        useActionBg={snapshot.useActionBg}
        speaker={snapshot.speaker}
        pose={snapshot.pose}
        isTalking={snapshot.isTalking}
        dict={dict}
      />

      {/* 第 4a 层：证物特写窗 + 弹跳指证小手指 */}
      <EvidenceCloseup
        data={snapshot.evidenceCloseup}
        highlightReady={snapshot.closeupHighlightReady}
        dict={dict}
      />

      {/* 第 4b 层：无罪宣判全景彩色纸屑粒子层 */}
      <ConfettiOverlay visible={snapshot.showConfetti} />

      {/* 第 4c 层：裁判长木槌敲击分帧动画 */}
      <GavelOverlay visible={snapshot.showGavel} fallbackLabel={dict.stage.gavelFallback} />

      {/* 第 4d 层：全屏独立喊话大字 / 原著分拍宣判巨字 */}
      <BannerOverlay
        banner={snapshot.activeBanner}
        verdictPhase={snapshot.verdictPhase}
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

      {/* 第 5 层：操作面板紧贴发言框上方，发言框始终锚定舞台底边。 */}
      <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center gap-2.5 px-3 pt-[92px] pb-3 sm:px-6 sm:pt-[60px] sm:pb-4 [@media(max-height:450px)]:pt-[54px]">
        {reservePanel && (
          <div ref={panelRef} className={`w-full max-w-5xl shrink-0 ${panelVisible ? '' : 'invisible'}`}>
            {controlPanel}
          </div>
        )}
        <div ref={dialogueRef} className="flex min-h-0 w-full max-w-5xl flex-1 flex-col justify-end">
          <DialogueBox
            visible={showDialogue}
            speaker={snapshot.speaker}
            text={snapshot.displayedText}
            fullText={snapshot.fullText}
            onPageLength={onPageLength}
            isTypingComplete={snapshot.isTypingComplete}
            waitingForAdvance={snapshot.waitingForAdvance}
            dict={dict}
            onAdvance={onAdvance}
          />
        </div>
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

      {/* 后端合议审理中动态胶囊（仅顶部轻提示，绝不修改或切断对话框当前文字） */}
      {snapshot.waitingBackend && streamStatus !== 'reconnecting' && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-40 -translate-x-1/2">
          <div className="flex items-center gap-2.5 rounded-sm border-2 border-amber-400/75 bg-[#081329]/92 px-4 py-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.75)] backdrop-blur-xs">
            <span className="h-2 w-2 animate-ping rounded-full bg-amber-400" />
            <span role="status" className="font-pixel text-xs tracking-wider text-amber-100 sm:text-sm">
              {dict.stage.deliberating}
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
