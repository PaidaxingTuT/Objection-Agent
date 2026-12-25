import React, { useEffect, useState } from 'react';
import { useLangSettings } from './i18n';
import { useTrialSession } from './hooks/useTrialSession';
import { StartScreen } from './components/StartScreen';
import { TopBar } from './components/TopBar';
import { CourtroomStage } from './components/CourtroomStage';
import { ActionBar } from './components/ActionBar';
import { EvidenceBagModal } from './components/EvidenceBagModal';
import { TrialEndBar } from './components/TrialEndBar';

export const App: React.FC = () => {
  const {
    settings: langSettings,
    dict,
    setUiLang,
    setVoiceLang,
  } = useLangSettings();

  const session = useTrialSession(langSettings.uiLang, langSettings.voiceLang);
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  // 同步浏览器标签页标题与当前界面语言
  useEffect(() => {
    document.title = dict.appTitle;
  }, [dict.appTitle]);

  // 全局空格键 / 回车键快捷加速打字或步进下一句台词
  useEffect(() => {
    if (session.phase !== 'trial') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (evidenceOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'BUTTON' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        session.handleAdvance();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [evidenceOpen, session]);

  const verdictScene = session.snapshot.verdict !== null &&
    (session.snapshot.showConfetti || session.snapshot.trialFinished);
  const canInteract =
    session.snapshot.awaitUser &&
    !session.snapshot.isProcessing &&
    !session.snapshot.trialFinished;

  return (
    <div className="min-h-dvh w-full bg-[#081124] text-slate-100">
      {session.phase === 'start' ? (
        <StartScreen
          dict={dict}
          langSettings={langSettings}
          onSetUiLang={setUiLang}
          onSetVoiceLang={setVoiceLang}
          task={session.taskInput}
          onTaskChange={session.setTaskInput}
          presetEvidence={session.evidenceList}
          onOpenEvidence={() => setEvidenceOpen(true)}
          onStartTrial={session.handleStartTrial}
          starting={session.starting}
          errorMsg={session.errorMsg}
        />
      ) : (
        /* 全屏沉浸式法庭舞台视口 */
        <div className="relative h-dvh w-full overflow-hidden bg-black">
          {/* 宣判结束后只保留法庭全景，点击画面或用键盘激活即可重新开庭。 */}
          {verdictScene ? (
            session.snapshot.trialFinished && (
              <button
                type="button"
                className="absolute inset-0 z-40 cursor-pointer"
                aria-label={dict.trialEnd.newTrial}
                onClick={session.handleRestart}
              />
            )
          ) : (
            <TopBar
              dict={dict}
              langSettings={langSettings}
              onSetUiLang={setUiLang}
              onSetVoiceLang={setVoiceLang}
              hp={session.snapshot.hp}
              hpDamagedKey={session.snapshot.hpDamagedKey}
              volume={session.volume}
              muted={session.muted}
              onVolumeChange={session.setVolume}
              onToggleMute={session.toggleMute}
              autoPlay={session.autoPlay}
              onToggleAutoPlay={() => session.setAutoPlay((v) => !v)}
              onRestart={session.handleRestart}
            />
          )}

          {/* 顶部居中异常提示浮条 */}
          {session.errorMsg && (
            <div className="font-modern pointer-events-none fixed top-16 left-1/2 z-50 w-full max-w-lg -translate-x-1/2 px-4">
              <div className="rounded-sm border-2 border-rose-500/80 bg-rose-950/95 px-3.5 py-2 text-center text-xs font-semibold text-rose-100 shadow-2xl">
                {session.errorMsg}
              </div>
            </div>
          )}

          {/* 回复栏紧贴发言框上方，发言框始终位于底部。 */}
          <main className="h-full w-full">
            <CourtroomStage
              snapshot={session.snapshot}
              bannerLang={langSettings.bannerLang}
              uiLang={langSettings.uiLang}
              dict={dict}
              streamStatus={session.streamStatus}
              reconnectAttempt={session.reconnectAttempt}
              onAdvance={session.handleAdvance}
              onPageLength={session.setPageLength}
              controlPanel={
                session.snapshot.trialFinished || session.snapshot.currentEvent?.trial_finished ? (
                  <TrialEndBar
                    verdict={session.snapshot.verdict}
                    dict={dict}
                    onRestart={session.handleRestart}
                  />
                ) : (
                  <ActionBar
                    dict={dict}
                    unlocked={canInteract}
                    submitting={session.submitting}
                    evidenceCount={session.evidenceList.length}
                    onRebut={session.handleRebut}
                    onHoldIt={session.handleHoldIt}
                    onOpenEvidence={() => setEvidenceOpen(true)}
                  />
                )
              }
            />
          </main>
        </div>
      )}

      {/* 证物袋弹窗（支持开庭前预置与庭审中动态新增） */}
      <EvidenceBagModal
        open={evidenceOpen}
        mode={session.phase === 'start' ? 'pre_trial' : 'in_trial'}
        dict={dict}
        evidenceList={session.evidenceList}
        onClose={() => setEvidenceOpen(false)}
        onAddEvidence={session.addEvidence}
        onPresent={session.phase === 'trial' ? session.handlePresentEvidence : undefined}
      />
    </div>
  );
};

export default App;
