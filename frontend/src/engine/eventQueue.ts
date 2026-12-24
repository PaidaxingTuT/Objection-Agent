import {
  AUTO_CONTINUE_BEAT_MS,
  AUTOPLAY_DELAY_MS,
  BANNER_DURATION_MS,
  CAMERA_PAN_DURATION_MS,
  DEFAULT_LANG,
  EVIDENCE_HIGHLIGHT_DELAY_MS,
  GAVEL_DURATION_MS,
  INITIAL_HP,
  TYPEWRITER_INTERVAL_MS,
  TYPEWRITER_PUNCTUATION_MS,
  TYPEWRITER_START_DELAY_MS,
  VERDICT_BANNER_DURATION_MS,
} from '../config/constants';
import type {
  BannerType,
  CameraId,
  CourtEvent,
  CourtPreview,
  EvidenceCloseupData,
  Lang,
  SpeakerId,
} from '../types/protocol';
import {
  CAMERA_CONFIGS,
  CHARACTER_THEMES,
  isShoutBanner,
  isVerdictBanner,
  stripShoutPrefix,
} from './assetMap';
import { audioManager } from './audioManager';

export interface StageSnapshot {
  currentEvent: CourtEvent | null;
  preview: CourtPreview | null;
  camera: CameraId;
  isPanning: boolean;
  useActionBg: boolean;
  speaker: SpeakerId;
  pose: string;
  isTalking: boolean;
  dialogueVisible: boolean;
  displayedText: string;
  fullText: string;
  isTypingComplete: boolean;
  waitingForAdvance: boolean;
  activeBanner: BannerType | null;
  bannerSpeaker: SpeakerId;
  showGavel: boolean;
  evidenceCloseup: EvidenceCloseupData | null;
  closeupHighlightReady: boolean;
  flashType: 'white' | 'red' | null;
  flashKey: number;
  shakeKey: number;
  hp: number;
  hpDamagedKey: number;
  awaitUser: boolean;
  trialFinished: boolean;
  verdict: 'not_guilty' | 'guilty' | null;
  queueLength: number;
  isProcessing: boolean;
  waitingBackend: boolean;
}

export function createInitialSnapshot(initialHp = INITIAL_HP): StageSnapshot {
  return {
    currentEvent: null,
    preview: null,
    camera: 'judge',
    isPanning: false,
    useActionBg: false,
    speaker: 'judge',
    pose: 'normal',
    isTalking: false,
    dialogueVisible: false,
    displayedText: '',
    fullText: '',
    isTypingComplete: true,
    waitingForAdvance: false,
    activeBanner: null,
    bannerSpeaker: 'phoenix',
    showGavel: false,
    evidenceCloseup: null,
    closeupHighlightReady: false,
    flashType: null,
    flashKey: 0,
    shakeKey: 0,
    hp: initialHp,
    hpDamagedKey: 0,
    awaitUser: false,
    trialFinished: false,
    verdict: null,
    queueLength: 0,
    isProcessing: false,
    waitingBackend: false,
  };
}

export class EventQueueController {
  private snapshot: StageSnapshot;
  private listeners = new Set<(snap: StageSnapshot) => void>();
  private queue: CourtEvent[] = [];
  private pendingPreview: CourtPreview | null = null;
  private seenSeqs = new Set<number>();
  private isConsuming = false;
  private runId = 0;
  private voiceLang: Lang = DEFAULT_LANG;
  private autoPlay = false;

  // 当前事件的打字机跳过与步进控制句柄
  private skipTypingResolve: (() => void) | null = null;
  private advanceResolve: (() => void) | null = null;
  private autoAdvanceTimer: number | null = null;

  // 即时喊话演出（「等等！」/「看招！」）与去重、免二次点击控制状态
  private immediateRunId = 0;
  private immediateActionPromise: Promise<void> | null = null;
  private suppressNextShoutBanner: BannerType | null = null;
  private autoContinueNextBeat = false;
  private immediateDisplayedText: string | null = null;

  constructor(initialHp = INITIAL_HP) {
    this.snapshot = createInitialSnapshot(initialHp);
  }

  getSnapshot(): StageSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snap: StageSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<StageSnapshot>) {
    const next = { ...this.snapshot, ...patch, queueLength: this.queue.length };
    // 玩家仍在读上一句或即时演出尚未结束时，暂存最新文字，不能抢镜或提前解锁。
    next.preview = next.waitingBackend ? this.pendingPreview : null;
    this.snapshot = next;
    this.listeners.forEach((fn) => fn(this.snapshot));
  }

  setPreview(preview: CourtPreview | null) {
    this.pendingPreview = preview?.text ? preview : null;
    if (this.snapshot.waitingBackend) this.emit({});
  }

  setVoiceLang(lang: Lang) {
    this.voiceLang = lang;
  }

  setAutoPlay(enabled: boolean) {
    this.autoPlay = enabled;
    if (enabled && this.snapshot.waitingForAdvance && this.advanceResolve) {
      this.scheduleAutoAdvance();
    } else if (!enabled && this.autoAdvanceTimer !== null) {
      window.clearTimeout(this.autoAdvanceTimer);
      this.autoAdvanceTimer = null;
    }
  }

  reset(initialHp = INITIAL_HP) {
    this.runId += 1;
    this.immediateRunId += 1;
    this.queue = [];
    this.pendingPreview = null;
    this.seenSeqs.clear();
    this.isConsuming = false;
    this.immediateActionPromise = null;
    this.suppressNextShoutBanner = null;
    this.autoContinueNextBeat = false;
    this.immediateDisplayedText = null;
    this.clearPacingHandles();
    this.snapshot = createInitialSnapshot(initialHp);
    this.listeners.forEach((fn) => fn(this.snapshot));
  }

  /** 提交前主动解除残留的打字/等待步进句柄，避免旧状态阻塞队列 */
  private releasePendingPacing() {
    this.clearAutoAdvanceTimer();
    if (this.skipTypingResolve) {
      const fn = this.skipTypingResolve;
      this.skipTypingResolve = null;
      fn();
    }
    if (this.advanceResolve) {
      const fn = this.advanceResolve;
      this.advanceResolve = null;
      fn();
    }
  }

  lockForSubmission() {
    this.releasePendingPacing();
    this.emit({ awaitUser: false, waitingForAdvance: false });
  }

  /**
   * 点击「反驳陈述」「等等！」或「出示证物」时 0 延迟即时演出：
   * - `hold_it` / `present`：立即弹出全屏喊话大字 + 成步堂语音 + 白闪震屏，随后切至辩护席并打出追问/说明文字；
   * - `rebut`：立即切至辩护席（自信态）并在对话框打出用户的反驳语句；
   * 即时演出结束后若后端事件尚未抵达，自动点亮 `waitingBackend` 合议审理提示胶囊。
   */
  triggerImmediateAction(action: 'rebut' | 'hold_it' | 'present', userText?: string) {
    this.releasePendingPacing();
    const isShout = action === 'hold_it' || action === 'present';
    const banner: BannerType | null =
      action === 'hold_it' ? 'HOLD_IT' : action === 'present' ? 'TAKE_THAT' : null;
    const trimmed = (userText || '').trim();
    const myRunId = this.runId;
    this.immediateRunId += 1;
    const myImmediateId = this.immediateRunId;

    this.suppressNextShoutBanner = banner;
    this.autoContinueNextBeat = true;
    this.immediateDisplayedText = null;

    if (isShout && banner) {
      this.emit({
        awaitUser: false,
        waitingForAdvance: false,
        waitingBackend: false,
        dialogueVisible: false,
        activeBanner: banner,
        bannerSpeaker: 'phoenix',
        useActionBg: true,
        flashType: 'white',
        flashKey: this.snapshot.flashKey + 1,
        shakeKey: this.snapshot.shakeKey + 1,
        evidenceCloseup: null,
        closeupHighlightReady: false,
      });

      audioManager.playVoice('phoenix', banner, this.voiceLang);
      audioManager.playSfx('objection');
    } else {
      this.emit({
        awaitUser: false,
        waitingForAdvance: false,
        waitingBackend: false,
        evidenceCloseup: null,
        closeupHighlightReady: false,
      });
    }

    const runImmediate = async () => {
      if (isShout) {
        if (!(await this.sleep(BANNER_DURATION_MS, myRunId))) return;
        if (this.immediateRunId !== myImmediateId) return;
      }

      const prevCamera = this.snapshot.camera;
      const fromTrack = CAMERA_CONFIGS[prevCamera]?.isTrackCamera ?? false;
      const shouldPan = fromTrack && prevCamera !== 'defense';

      this.emit({
        activeBanner: null,
        useActionBg: false,
        camera: 'defense',
        isPanning: shouldPan,
        speaker: 'phoenix',
        pose: isShout ? 'pointing' : 'confident',
        isTalking: false,
      });

      if (shouldPan) {
        if (!(await this.sleep(CAMERA_PAN_DURATION_MS, myRunId))) return;
        if (this.immediateRunId !== myImmediateId) return;
        this.emit({ isPanning: false });
      }

      // 若用户填写了反驳/追问/说明且后端尚未推回新事件，立即在对话框逐字展示
      if (
        trimmed &&
        this.queue.length === 0 &&
        this.runId === myRunId &&
        this.immediateRunId === myImmediateId
      ) {
        this.immediateDisplayedText = trimmed;
        await this.runTypewriter(trimmed, 'phoenix', myRunId);
      }

      // 即时演出结束但服务端新事件仍未到达时，展示「法庭合议审理中…」动态胶囊
      if (
        this.queue.length === 0 &&
        this.runId === myRunId &&
        this.immediateRunId === myImmediateId &&
        !this.snapshot.awaitUser &&
        !this.snapshot.trialFinished
      ) {
        this.emit({
          waitingBackend: true,
        });
      }
    };

    const p = runImmediate().finally(() => {
      if (this.immediateActionPromise === p) {
        this.immediateActionPromise = null;
      }
      if (
        this.runId === myRunId &&
        this.immediateRunId === myImmediateId &&
        this.queue.length > 0 &&
        !this.isConsuming
      ) {
        void this.consumeLoop();
      }
    });
    this.immediateActionPromise = p;
  }

  unlockAfterSubmissionError() {
    this.immediateRunId += 1;
    this.releasePendingPacing();
    this.suppressNextShoutBanner = null;
    this.autoContinueNextBeat = false;
    this.immediateDisplayedText = null;
    this.immediateActionPromise = null;
    if (!this.snapshot.trialFinished && !this.isConsuming) {
      this.emit({
        awaitUser: true,
        activeBanner: null,
        useActionBg: false,
        isPanning: false,
        waitingBackend: false,
      });
    }
  }

  enqueue(ev: CourtEvent) {
    if (this.seenSeqs.has(ev.seq)) return;
    this.seenSeqs.add(ev.seq);

    // 按 seq 升序插入队列
    let inserted = false;
    for (let i = 0; i < this.queue.length; i += 1) {
      if (ev.seq < this.queue[i].seq) {
        this.queue.splice(i, 0, ev);
        inserted = true;
        break;
      }
    }
    if (!inserted) {
      this.queue.push(ev);
    }

    const shown = this.snapshot.preview;
    this.pendingPreview = null;
    this.emit({
      waitingBackend: false,
      // 预览已切到该角色，正式事件接管时无需回到上一机位再平移一次。
      ...(shown && shown.speaker === ev.speaker ? { camera: ev.camera, speaker: ev.speaker } : {}),
    });
    if (!this.isConsuming) {
      void this.consumeLoop(shown);
    }
  }

  handleUserAdvance() {
    if (this.skipTypingResolve) {
      const fn = this.skipTypingResolve;
      this.skipTypingResolve = null;
      fn();
      return;
    }
    if (this.advanceResolve) {
      this.clearAutoAdvanceTimer();
      const fn = this.advanceResolve;
      this.advanceResolve = null;
      fn();
    }
  }

  private clearAutoAdvanceTimer() {
    if (this.autoAdvanceTimer !== null) {
      window.clearTimeout(this.autoAdvanceTimer);
      this.autoAdvanceTimer = null;
    }
  }

  private clearPacingHandles() {
    this.clearAutoAdvanceTimer();
    this.skipTypingResolve = null;
    this.advanceResolve = null;
  }

  private scheduleAutoAdvance() {
    this.clearAutoAdvanceTimer();
    this.autoAdvanceTimer = window.setTimeout(() => {
      if (this.advanceResolve) {
        const fn = this.advanceResolve;
        this.advanceResolve = null;
        fn();
      }
    }, AUTOPLAY_DELAY_MS);
  }

  private sleep(ms: number, myRunId: number): Promise<boolean> {
    return new Promise((resolve) => {
      window.setTimeout(() => {
        resolve(this.runId === myRunId);
      }, ms);
    });
  }

  private async consumeLoop(shown: CourtPreview | null = null) {
    if (this.isConsuming) return;
    this.isConsuming = true;
    const myRunId = this.runId;
    this.emit({ isProcessing: true, awaitUser: false });

    // 若即时喊话动画仍在播放，先等其平滑结束再无缝接续服务端事件
    if (this.immediateActionPromise) {
      await this.immediateActionPromise;
      if (this.runId !== myRunId) return;
    }

    let lastPlayedEvent: CourtEvent | null = null;

    while (this.queue.length > 0 && this.runId === myRunId) {
      const ev = this.queue.shift()!;
      lastPlayedEvent = ev;
      this.emit({ queueLength: this.queue.length });
      const prefix = shown?.for_seq === ev.seq && shown.speaker === ev.speaker ? shown.text : '';
      await this.playSingleEvent(ev, myRunId, prefix);
    }

    if (this.runId !== myRunId) return;
    this.isConsuming = false;

    // 兜底确保最后一条事件的 await_user / trial_finished 稳态落地，绝不因竞态漏解锁输入栏
    const finalTrialFinished = Boolean(
      this.snapshot.trialFinished || lastPlayedEvent?.trial_finished
    );
    const finalAwaitUser =
      !finalTrialFinished &&
      Boolean(this.snapshot.awaitUser || lastPlayedEvent?.await_user);

    this.emit({
      isProcessing: false,
      awaitUser: finalAwaitUser,
      trialFinished: finalTrialFinished,
      waitingBackend: !finalAwaitUser && !finalTrialFinished,
    });
  }

  private async playSingleEvent(ev: CourtEvent, myRunId: number, previewText: string) {
    const prevCamera = this.snapshot.camera;
    const prevHp = this.snapshot.hp;
    const shout = isShoutBanner(ev.banner);
    const verdictBanner = isVerdictBanner(ev.banner);

    // 若前端已 0 延迟播过同类型喊话大字，跳过重复全屏弹字与语音
    const suppressShout =
      shout && ev.banner !== null && this.suppressNextShoutBanner === ev.banner;
    if (suppressShout) {
      this.suppressNextShoutBanner = null;
    }

    // 标记本句是否属于「等等！」/「看招！」后应自动流转的过渡台词（免二次点击）
    const isAutoContinueBeat =
      !ev.await_user &&
      !ev.trial_finished &&
      ev.speaker === 'phoenix' &&
      (suppressShout ||
        this.autoContinueNextBeat ||
        ev.banner === 'HOLD_IT' ||
        ev.banner === 'TAKE_THAT');
    if (isAutoContinueBeat) {
      this.autoContinueNextBeat = false;
    }

    // 初始化本条事件的基础舞台状态
    this.emit({
      currentEvent: ev,
      awaitUser: false,
      waitingForAdvance: false,
      showGavel: false,
      ...(previewText ? { dialogueVisible: false } : {}),
    });

    // 1. 严格执行喊话大字与小字分离：先隐藏对话框，全屏弹出大字 + 播放语音 + 白闪震屏
    if (shout && ev.banner && !suppressShout) {
      this.emit({
        dialogueVisible: false,
        activeBanner: ev.banner,
        bannerSpeaker: ev.speaker,
        useActionBg: true,
        flashType: 'white',
        flashKey: this.snapshot.flashKey + 1,
        shakeKey: this.snapshot.shakeKey + 1,
        evidenceCloseup: null,
        closeupHighlightReady: false,
      });
      audioManager.playVoice(ev.speaker, ev.banner, this.voiceLang);
      audioManager.playSfx('objection');

      if (!(await this.sleep(BANNER_DURATION_MS, myRunId))) return;

      this.emit({
        activeBanner: null,
        useActionBg: false,
      });
    }

    // 2. 镜头调度：defense / witness / prosecution 之间横向平移，其余机位直接瞬切
    const targetCamera = ev.camera || prevCamera;
    const fromTrack = CAMERA_CONFIGS[prevCamera]?.isTrackCamera ?? false;
    const toTrack = CAMERA_CONFIGS[targetCamera]?.isTrackCamera ?? false;
    const shouldPan = fromTrack && toTrack && prevCamera !== targetCamera;

    if (shouldPan) {
      this.emit({
        camera: targetCamera,
        isPanning: true,
        speaker: ev.speaker,
        pose: ev.pose || 'normal',
        isTalking: false,
      });
      if (!(await this.sleep(CAMERA_PAN_DURATION_MS, myRunId))) return;
      this.emit({ isPanning: false });
    } else {
      this.emit({
        camera: targetCamera,
        isPanning: false,
        speaker: ev.speaker,
        pose: ev.pose || 'normal',
        isTalking: false,
      });
    }

    // 3. 裁判长敲槌动画（sfx 为 gavel 或宣判横幅时触发）
    if (ev.sfx === 'gavel' || verdictBanner) {
      this.emit({ showGavel: true, dialogueVisible: false });
      audioManager.playSfx('gavel');
      if (!(await this.sleep(GAVEL_DURATION_MS, myRunId))) return;
      this.emit({ showGavel: false });
    }

    // 4. BGM 与 SFX 音频调度
    audioManager.playBgm(ev.bgm);
    if (ev.sfx && ev.sfx !== 'gavel' && !(shout && ev.sfx === 'objection')) {
      audioManager.playSfx(ev.sfx);
    }

    // 5. 全屏闪光、震屏与 HP 扣血演出
    const hpDropped = typeof ev.hp === 'number' && ev.hp < prevHp;
    const patchEffects: Partial<StageSnapshot> = {};
    if (typeof ev.hp === 'number') {
      patchEffects.hp = ev.hp;
    }
    if (hpDropped) {
      patchEffects.hpDamagedKey = this.snapshot.hpDamagedKey + 1;
      patchEffects.flashType = 'red';
      patchEffects.flashKey = this.snapshot.flashKey + 1;
      patchEffects.shakeKey = this.snapshot.shakeKey + 1;
    } else {
      if (ev.flash) {
        patchEffects.flashType = 'white';
        patchEffects.flashKey = this.snapshot.flashKey + 1;
      }
      if (ev.shake) {
        patchEffects.shakeKey = this.snapshot.shakeKey + 1;
      }
    }
    if (Object.keys(patchEffects).length > 0) {
      this.emit(patchEffects);
    }

    // 6. 宣判印章横幅（有罪 / 无罪）
    if (verdictBanner && ev.banner) {
      const verdictVal = ev.banner === 'NOT_GUILTY' ? 'not_guilty' : 'guilty';
      this.emit({
        activeBanner: ev.banner,
        bannerSpeaker: ev.speaker,
        verdict: verdictVal,
        flashType: verdictVal === 'guilty' ? 'red' : 'white',
        flashKey: this.snapshot.flashKey + 1,
        shakeKey: this.snapshot.shakeKey + 1,
      });
      if (verdictVal === 'not_guilty') {
        audioManager.playSfx('gallery_cheer');
      } else {
        audioManager.playSfx('guilty');
      }
      if (!(await this.sleep(VERDICT_BANNER_DURATION_MS, myRunId))) return;
      this.emit({ activeBanner: null });
    }

    // 7. 证物特写与小手指指认演出
    if (ev.evidence_closeup) {
      if (ev.sfx !== 'evidence_shoop') {
        audioManager.playSfx('evidence_shoop');
      }
      this.emit({
        evidenceCloseup: ev.evidence_closeup,
        closeupHighlightReady: false,
      });
      if (!(await this.sleep(EVIDENCE_HIGHLIGHT_DELAY_MS, myRunId))) return;
      this.emit({ closeupHighlightReady: true });
      audioManager.playSfx('lightbulb');
    } else if (ev.type !== 'dialogue' || ev.camera !== 'witness') {
      // 切离证人席或进入新对话节拍时收起上一次证物特写
      if (this.snapshot.evidenceCloseup) {
        this.emit({ evidenceCloseup: null, closeupHighlightReady: false });
      }
    }

    // 8. 对话框打字机逐字播报
    const cleanText = stripShoutPrefix(ev.text || '', shout);
    const alreadyShownSameText =
      this.immediateDisplayedText !== null && cleanText === this.immediateDisplayedText;
    if (this.immediateDisplayedText !== null) {
      this.immediateDisplayedText = null;
    }

    if (cleanText.length > 0) {
      if (alreadyShownSameText || previewText === cleanText) {
        this.emit({
          dialogueVisible: true,
          displayedText: cleanText,
          fullText: cleanText,
          isTypingComplete: true,
          isTalking: false,
        });
      } else {
        const prefix = cleanText.startsWith(previewText) ? previewText : '';
        await this.runTypewriter(cleanText, ev.speaker, myRunId, prefix);
        if (this.runId !== myRunId) return;
      }

      // 判断进入等待人工步进、自动直出下一句还是立即解锁底部交互栏
      const isTerminalWait = ev.await_user || ev.trial_finished;
      if (isTerminalWait && this.queue.length === 0) {
        // 挂起等待用户输入或结案时，打字结束后立即激活底部交互控件
        this.emit({
          waitingForAdvance: false,
          awaitUser: ev.await_user,
          trialFinished: ev.trial_finished || this.snapshot.trialFinished,
        });
      } else if (isAutoContinueBeat) {
        // 「等等！」/「看招！」过渡句播完后短停顿自动直出后续正文，无需用户再点击屏幕
        if (!(await this.sleep(AUTO_CONTINUE_BEAT_MS, myRunId))) return;
      } else {
        await this.waitForAdvance(myRunId);
        if (this.runId !== myRunId) return;
      }
    } else if (ev.await_user || ev.trial_finished) {
      this.emit({
        awaitUser: ev.await_user,
        trialFinished: ev.trial_finished || this.snapshot.trialFinished,
      });
    }
  }

  private runTypewriter(text: string, speaker: SpeakerId, myRunId: number, prefix = ''): Promise<void> {
    const gender = CHARACTER_THEMES[speaker]?.gender ?? 'male';
    this.emit({
      dialogueVisible: true,
      fullText: text,
      displayedText: prefix,
      isTypingComplete: false,
      isTalking: true,
      waitingForAdvance: false,
    });

    return new Promise((resolve) => {
      let index = prefix.length;
      let finished = false;
      let timer: number | null = null;

      const finishNow = () => {
        if (finished) return;
        finished = true;
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
        this.skipTypingResolve = null;
        if (this.runId === myRunId) {
          this.emit({
            displayedText: text,
            isTypingComplete: true,
            isTalking: false,
          });
        }
        resolve();
      };

      this.skipTypingResolve = finishNow;

      const step = () => {
        if (finished || this.runId !== myRunId) {
          finishNow();
          return;
        }
        index += 1;
        const ch = text[index - 1];
        this.emit({ displayedText: text.slice(0, index) });

        if (ch && !/\s/.test(ch)) {
          audioManager.playBlip(gender);
        }

        if (index >= text.length) {
          finishNow();
          return;
        }

        const isPunctuation = /[，。！？、；：,.!?;:]/.test(ch);
        timer = window.setTimeout(
          step,
          isPunctuation ? TYPEWRITER_PUNCTUATION_MS : TYPEWRITER_INTERVAL_MS
        );
      };

      timer = window.setTimeout(step, TYPEWRITER_START_DELAY_MS);
    });
  }

  private waitForAdvance(myRunId: number): Promise<void> {
    this.emit({ waitingForAdvance: true });
    return new Promise((resolve) => {
      this.advanceResolve = () => {
        this.clearAutoAdvanceTimer();
        if (this.runId === myRunId) {
          this.emit({ waitingForAdvance: false });
        }
        resolve();
      };

      if (this.autoPlay) {
        this.scheduleAutoAdvance();
      }
    });
  }
}
