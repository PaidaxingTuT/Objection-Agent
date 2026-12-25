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
  VERDICT_BURST_MS,
  VERDICT_CONFETTI_DURATION_MS,
  VERDICT_HOLD_MS,
  VERDICT_LEFT_TO_RIGHT_MS,
} from '../config/constants';
import type {
  BannerType,
  CameraId,
  CourtEvent,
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

export type VerdictPhase = 'idle' | 'left' | 'both' | 'burst';

export interface ImmediateStagingLines {
  phoenixLine: string;
  edgeworthLine: string;
}

export interface StageSnapshot {
  currentEvent: CourtEvent | null;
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
  verdictPhase: VerdictPhase;
  showConfetti: boolean;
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
    verdictPhase: 'idle',
    showConfetti: false,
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
  private seenSeqs = new Set<number>();
  private isConsuming = false;
  private runId = 0;
  private voiceLang: Lang = DEFAULT_LANG;
  private autoPlay = false;

  // 当前事件的打字机跳过与步进控制句柄
  private pageLength = 0;
  private skipTypingResolve: (() => void) | null = null;
  private advanceResolve: (() => void) | null = null;
  private autoAdvanceTimer: number | null = null;

  // 即时两段式演出（「等等！」/「看招！」/「反驳」）代次与在途任务句柄
  private immediateRunId = 0;
  private immediateActionPromise: Promise<void> | null = null;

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
    this.snapshot = { ...this.snapshot, ...patch, queueLength: this.queue.length };
    this.listeners.forEach((fn) => fn(this.snapshot));
  }

  setVoiceLang(lang: Lang) {
    this.voiceLang = lang;
  }

  setAutoPlay(enabled: boolean) {
    this.autoPlay = enabled;
    if (enabled && this.snapshot.waitingForAdvance) {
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
    this.seenSeqs.clear();
    this.isConsuming = false;
    this.immediateActionPromise = null;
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
   * 点击「反驳陈述」「等等！」或「出示证物」时 0 延迟两段式即时演出：
   * - 第 1 段（成步堂）：`hold_it` / `present` 先弹全屏喊话大字 + 语音 + 白闪震屏，再切辩护席打出用户文本或成步堂默认台词；
   * - 智能判断：第 1 段播完后若后端正式事件已抵达（例如预取秒回），直接跳过第 2 段无缝衔接；
   * - 第 2 段（御剑）：若后端仍在生成，平滑扫镜至检察席打出御剑固定接话台词自然拖延，播完后端仍未到才点亮顶部轻量胶囊；
   * 正在播放任意固定台词时绝不被后端事件中途切断，播完后自动衔接正式台词无需用户多点屏幕。
   */
  triggerImmediateAction(
    action: 'rebut' | 'hold_it' | 'present',
    userText: string,
    lines: ImmediateStagingLines
  ) {
    this.releasePendingPacing();
    const isShout = action === 'hold_it' || action === 'present';
    const banner: BannerType | null =
      action === 'hold_it' ? 'HOLD_IT' : action === 'present' ? 'TAKE_THAT' : null;
    const trimmed = (userText || '').trim();
    const stage1Text = trimmed || lines.phoenixLine;
    const myRunId = this.runId;
    this.immediateRunId += 1;
    const myImmediateId = this.immediateRunId;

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

    const isStillValid = () =>
      this.runId === myRunId && this.immediateRunId === myImmediateId;

    const runImmediate = async () => {
      if (isShout) {
        if (!(await this.sleep(BANNER_DURATION_MS, myRunId)) || !isStillValid()) return;
      }

      // 第 1 段：平滑切至辩护席成步堂
      const prevCamera = this.snapshot.camera;
      const fromTrack = CAMERA_CONFIGS[prevCamera]?.isTrackCamera ?? false;
      const shouldPanToDefense = fromTrack && prevCamera !== 'defense';

      this.emit({
        activeBanner: null,
        useActionBg: false,
        camera: 'defense',
        isPanning: shouldPanToDefense,
        speaker: 'phoenix',
        pose: isShout ? 'pointing' : 'confident',
        isTalking: false,
      });

      if (shouldPanToDefense) {
        if (!(await this.sleep(CAMERA_PAN_DURATION_MS, myRunId)) || !isStillValid()) return;
        this.emit({ isPanning: false });
      }

      // 第 1 段台词：打出用户所填内容或成步堂固定过场台词（不中途切断）
      if (stage1Text && isStillValid()) {
        await this.runTypewriter(stage1Text, 'phoenix', myRunId);
        if (!isStillValid()) return;
        if (!(await this.sleep(AUTO_CONTINUE_BEAT_MS, myRunId)) || !isStillValid()) return;
      }

      // 智能判断：若后端正式事件已抵达（如预取秒回），跳过第 2 段御剑拖延台词直接衔接
      if (this.queue.length > 0 || !isStillValid()) {
        return;
      }

      // 第 2 段：后端仍在生成，平滑扫镜至检察席由御剑接话自然拖延
      if (lines.edgeworthLine) {
        this.emit({
          camera: 'prosecution',
          isPanning: true,
          speaker: 'edgeworth',
          pose: action === 'rebut' ? 'thinking' : 'confident',
          isTalking: false,
        });
        if (!(await this.sleep(CAMERA_PAN_DURATION_MS, myRunId)) || !isStillValid()) return;
        this.emit({ isPanning: false });

        await this.runTypewriter(lines.edgeworthLine, 'edgeworth', myRunId);
        if (!isStillValid()) return;
        if (!(await this.sleep(AUTO_CONTINUE_BEAT_MS, myRunId)) || !isStillValid()) return;
      }

      // 两段固定台词全部播完后，若服务端新事件仍未到达，点亮顶部轻量「法庭合议审理中…」胶囊
      if (
        this.queue.length === 0 &&
        isStillValid() &&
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
      if (isStillValid() && this.queue.length > 0 && !this.isConsuming) {
        void this.consumeLoop();
      }
    });
    this.immediateActionPromise = p;
  }

  unlockAfterSubmissionError() {
    this.immediateRunId += 1;
    this.releasePendingPacing();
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

    // 后端正式事件抵达，立即清除顶部等待胶囊并开始串行播放
    this.emit({
      waitingBackend: false,
    });
    if (!this.isConsuming) {
      void this.consumeLoop();
    }
  }

  /** 对话框按实际排版报告可见长度。窗口缩小时，已打完的页也允许继续翻读。 */
  setPageLength = (length: number) => {
    const { fullText, displayedText, isTypingComplete } = this.snapshot;
    this.pageLength = length;
    if (!isTypingComplete) {
      if (displayedText.length >= length) this.skipTypingResolve?.();
      return;
    }
    if (length !== displayedText.length) {
      this.emit({
        displayedText: fullText.slice(0, length),
        waitingForAdvance: length < fullText.length || Boolean(this.advanceResolve),
      });
      if (this.autoPlay && this.snapshot.waitingForAdvance) this.scheduleAutoAdvance();
    }
  };

  handleUserAdvance() {
    const { fullText, displayedText, isTypingComplete } = this.snapshot;
    if (isTypingComplete && displayedText.length < fullText.length) {
      const rest = fullText.slice(displayedText.length);
      this.emit({ fullText: rest, displayedText: rest, waitingForAdvance: Boolean(this.advanceResolve) });
      if (this.autoPlay && this.advanceResolve) this.scheduleAutoAdvance();
      return;
    }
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
      if (this.snapshot.waitingForAdvance) this.handleUserAdvance();
    }, AUTOPLAY_DELAY_MS);
  }

  private sleep(ms: number, myRunId: number): Promise<boolean> {
    return new Promise((resolve) => {
      window.setTimeout(() => {
        resolve(this.runId === myRunId);
      }, ms);
    });
  }

  private async consumeLoop() {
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
      await this.playSingleEvent(ev, myRunId);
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

  private async playGavel(myRunId: number) {
    this.emit({
      showGavel: true,
      dialogueVisible: false,
      evidenceCloseup: null,
      closeupHighlightReady: false,
    });
    audioManager.playSfx('gavel');
    if (!(await this.sleep(GAVEL_DURATION_MS, myRunId))) return false;
    this.emit({ showGavel: false });
    return true;
  }

  private async playSingleEvent(ev: CourtEvent, myRunId: number) {
    const prevCamera = this.snapshot.camera;
    const prevHp = this.snapshot.hp;
    const shout = isShoutBanner(ev.banner);
    const verdictBanner = isVerdictBanner(ev.banner);

    // 初始化本条事件的基础舞台状态
    this.emit({
      currentEvent: ev,
      awaitUser: false,
      waitingForAdvance: false,
      showGavel: false,
    });

    // 1. 严格执行喊话大字与小字分离：先隐藏对话框，全屏弹出大字 + 播放语音 + 白闪震屏
    if (shout && ev.banner) {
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

    // 开庭和两种宣判都先敲槌，判词读完再显示大字。
    if (verdictBanner || ev.sfx === 'gavel') {
      if (!(await this.playGavel(myRunId))) return;
    }
    if (verdictBanner && ev.text) {
      await this.runTypewriter(ev.text, ev.speaker, myRunId);
      if (this.runId !== myRunId || !(await this.sleep(AUTOPLAY_DELAY_MS, myRunId))) return;
    }

    // 4. BGM 与 SFX 音频调度
    audioManager.playBgm(ev.bgm);
    if (
      ev.sfx &&
      ev.sfx !== 'gavel' &&
      !(shout && ev.sfx === 'objection') &&
      !(verdictBanner && (ev.sfx === 'gallery_cheer' || ev.sfx === 'guilty'))
    ) {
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
    } else if (!verdictBanner) {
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

    // 6. 宣判大字与收尾
    if (verdictBanner) {
      const acquitted = ev.banner === 'NOT_GUILTY';
      const impactFlash = acquitted ? 'white' : 'red';
      const impactSfx = acquitted ? 'dramapound' : 'guilty';

      // 第 1 拍（0ms）：裁判长居中无黑幕，左字砸屏 + 闪光震屏 + 音效
      this.emit({
        camera: 'judge',
        speaker: 'judge',
        pose: 'normal',
        dialogueVisible: false,
        activeBanner: ev.banner,
        verdictPhase: 'left',
        bannerSpeaker: ev.speaker,
        verdict: acquitted ? 'not_guilty' : 'guilty',
        flashType: impactFlash,
        flashKey: this.snapshot.flashKey + 1,
        shakeKey: this.snapshot.shakeKey + 1,
      });
      audioManager.playSfx(impactSfx);
      if (!(await this.sleep(VERDICT_LEFT_TO_RIGHT_MS, myRunId))) return;

      // 第 2 拍（+450ms）：右字砸屏 + 闪光震屏 + 音效，双字分立裁判长左右
      this.emit({
        verdictPhase: 'both',
        flashType: impactFlash,
        flashKey: this.snapshot.flashKey + 1,
        shakeKey: this.snapshot.shakeKey + 1,
      });
      audioManager.playSfx(impactSfx);
      if (!(await this.sleep(VERDICT_HOLD_MS, myRunId))) return;

      // 第 3 拍（+1500ms）：左右双字向前爆裂放大飞出画面
      this.emit({ verdictPhase: 'burst' });
      if (!(await this.sleep(VERDICT_BURST_MS, myRunId))) return;

      // 两种判决都停在全景。只有无罪才播放礼花与欢呼。
      this.emit({
        activeBanner: null,
        verdictPhase: 'idle',
        camera: 'overview',
        showConfetti: acquitted,
        flashType: null,
        displayedText: '',
        fullText: '',
      });
      if (acquitted) {
        audioManager.playSfx('gallery_cheer');
        if (!(await this.sleep(VERDICT_CONFETTI_DURATION_MS, myRunId))) return;
      }
      audioManager.stopBgm();
      this.emit({ showConfetti: false, trialFinished: true });
      return;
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
    } else if (this.snapshot.evidenceCloseup) {
      // 下一条不带证物特写的事件到来时自然收起上一次特写
      this.emit({ evidenceCloseup: null, closeupHighlightReady: false });
    }

    // 8. 对话框打字机逐字播报
    const cleanText = stripShoutPrefix(ev.text || '', shout);

    if (cleanText.length > 0) {
      await this.runTypewriter(cleanText, ev.speaker, myRunId);
      if (this.runId !== myRunId) return;

      // 判断进入等待人工步进还是立即解锁底部交互栏
      const isTerminalWait = ev.await_user || ev.trial_finished;
      if (isTerminalWait && this.queue.length === 0) {
        // 挂起等待用户输入或结案时，打字结束后立即激活底部交互控件
        this.emit({
          waitingForAdvance: false,
          awaitUser: ev.await_user,
          trialFinished: ev.trial_finished || this.snapshot.trialFinished,
        });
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

  private async runTypewriter(text: string, speaker: SpeakerId, myRunId: number) {
    // 分页只影响正文。整条事件的镜头、音效和解锁操作仍各执行一次。
    let remaining = text;
    while (remaining && this.runId === myRunId) {
      const count = await this.typePage(remaining, speaker, myRunId);
      if (this.runId !== myRunId) return;
      remaining = remaining.slice(count);
      if (remaining) await this.waitForAdvance(myRunId);
    }
  }

  private typePage(text: string, speaker: SpeakerId, myRunId: number): Promise<number> {
    const gender = CHARACTER_THEMES[speaker]?.gender ?? 'male';
    this.pageLength = text.length;
    this.emit({
      dialogueVisible: true,
      fullText: text,
      displayedText: '',
      isTypingComplete: false,
      isTalking: true,
      waitingForAdvance: false,
    });

    return new Promise((resolve) => {
      let index = 0;
      let finished = false;
      let timer: number | null = null;

      const finishNow = () => {
        if (finished) return;
        finished = true;
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
        const page = text.slice(0, this.pageLength);
        if (this.runId === myRunId) {
          this.skipTypingResolve = null;
          this.emit({
            fullText: page,
            displayedText: page,
            isTypingComplete: true,
            isTalking: false,
          });
        }
        resolve(page.length);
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

        if (index >= this.pageLength) {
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
