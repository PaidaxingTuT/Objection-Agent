import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BADGE_EVIDENCE_ID,
  INITIAL_HP,
  RESPOND_TIMEOUT_MS,
} from '../config/constants';
import type { EvidenceItem, Lang } from '../types/protocol';
import { respondTrial, startTrial, subscribeTrialStream } from '../engine/apiClient';
import { audioManager } from '../engine/audioManager';
import {
  createInitialSnapshot,
  EventQueueController,
  type StageSnapshot,
} from '../engine/eventQueue';
import { getDict } from '../i18n';

function createDefaultBadge(lang: Lang): EvidenceItem {
  const dict = getDict(lang);
  return {
    id: BADGE_EVIDENCE_ID,
    name: dict.evidence.badgeName,
    kind: 'badge',
    content: dict.evidence.badgeDesc,
  };
}

export function useTrialSession(uiLang: Lang, voiceLang: Lang) {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [phase, setPhase] = useState<'start' | 'trial'>('start');
  const [taskInput, setTaskInput] = useState('');
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [evidenceList, setEvidenceList] = useState<EvidenceItem[]>(() => [
    createDefaultBadge(uiLang),
  ]);
  const [snapshot, setSnapshot] = useState<StageSnapshot>(() =>
    createInitialSnapshot(INITIAL_HP)
  );
  const [streamStatus, setStreamStatus] = useState<
    'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'
  >('idle');
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [volume, setVolumeState] = useState(() => audioManager.getVolume());
  const [muted, setMutedState] = useState(() => audioManager.isMuted());

  const queueRef = useRef<EventQueueController | null>(null);
  const unsubscribeStreamRef = useRef<(() => void) | null>(null);
  const respondAbortRef = useRef<AbortController | null>(null);
  const sessionGenRef = useRef(0);
  const lastSeqRef = useRef(0);
  const immediateLineIdxRef = useRef(0);

  if (!queueRef.current) {
    queueRef.current = new EventQueueController(INITIAL_HP);
  }

  useEffect(() => {
    const controller = queueRef.current!;
    return controller.subscribe((nextSnap) => {
      setSnapshot(nextSnap);
    });
  }, []);

  useEffect(() => {
    queueRef.current?.setVoiceLang(voiceLang);
  }, [voiceLang]);

  useEffect(() => {
    queueRef.current?.setAutoPlay(autoPlay);
  }, [autoPlay]);

  // 组件卸载时释放 SSE 连接、在途响应请求与 BGM
  useEffect(() => {
    return () => {
      respondAbortRef.current?.abort();
      unsubscribeStreamRef.current?.();
      audioManager.stopBgm(0);
    };
  }, []);

  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    if (v > 0 && audioManager.isMuted()) {
      audioManager.setMuted(false);
      setMutedState(false);
    }
    audioManager.setVolume(v);
  }, []);

  const toggleMute = useCallback(() => {
    const next = !audioManager.isMuted();
    audioManager.setMuted(next);
    setMutedState(next);
  }, []);

  const addEvidence = useCallback((item: EvidenceItem) => {
    setEvidenceList((prev) => [...prev, item]);
  }, []);

  const handleStartTrial = useCallback(
    async (task: string) => {
      const trimmed = task.trim();
      const dict = getDict(uiLang);
      if (!trimmed) {
        setErrorMsg(dict.errors.emptyTask);
        return;
      }

      audioManager.unlock();
      sessionGenRef.current += 1;
      const myGen = sessionGenRef.current;
      respondAbortRef.current?.abort();
      respondAbortRef.current = null;

      setTaskInput(task);
      setErrorMsg(null);
      setSubmitting(false);
      setStarting(true);

      // 立即切入庭审画面并隐藏开庭框，消除等待跳页的割裂过渡
      unsubscribeStreamRef.current?.();
      lastSeqRef.current = 0;
      queueRef.current!.reset(INITIAL_HP);
      queueRef.current!.setVoiceLang(voiceLang);
      queueRef.current!.setAutoPlay(autoPlay);
      setPhase('trial');

      try {
        const userEvidence = evidenceList.filter((e) => e.kind !== 'badge');
        const res = await startTrial({
          task: trimmed,
          ui_lang: uiLang,
          evidence: userEvidence,
        });
        if (sessionGenRef.current !== myGen) return;

        queueRef.current!.reset(res.hp ?? INITIAL_HP);
        queueRef.current!.setVoiceLang(voiceLang);
        queueRef.current!.setAutoPlay(autoPlay);

        // 合并后端返回的证物列表（保留本地已选图片的 base64 预览数据）
        const localById = new Map(evidenceList.map((e) => [e.id, e]));
        const merged: EvidenceItem[] = (res.evidence || []).map((item) => {
          const local = localById.get(item.id);
          return local?.image_base64 && !item.image_base64
            ? { ...item, image_base64: local.image_base64, mime_type: local.mime_type }
            : item;
        });
        if (!merged.some((e) => e.id === BADGE_EVIDENCE_ID)) {
          merged.unshift(createDefaultBadge(uiLang));
        }
        setEvidenceList(merged);
        setThreadId(res.thread_id);

        unsubscribeStreamRef.current = subscribeTrialStream(res.thread_id, {
          getLastSeq: () => lastSeqRef.current,
          onEvent: (ev) => {
            if (typeof ev.seq === 'number' && ev.seq > lastSeqRef.current) {
              lastSeqRef.current = ev.seq;
            }
            queueRef.current!.enqueue(ev);
          },
          onStatusChange: (status, attempt) => {
            setStreamStatus(status);
            if (typeof attempt === 'number') {
              setReconnectAttempt(attempt);
            }
          },
          onFatalError: () => {
            setErrorMsg(getDict(uiLang).errors.streamFailed);
          },
        });
      } catch (err) {
        if (sessionGenRef.current !== myGen) return;
        // 开庭请求失败时回退至开庭框并保留用户已输入的任务文本
        setPhase('start');
        const msg = err instanceof Error ? err.message : dict.errors.startFailed;
        setErrorMsg(msg || dict.errors.startFailed);
      } finally {
        if (sessionGenRef.current === myGen) {
          setStarting(false);
        }
      }
    },
    [autoPlay, evidenceList, uiLang, voiceLang]
  );

  const sendResponse = useCallback(
    async (
      action: 'rebut' | 'hold_it' | 'present',
      message: string,
      evidenceId?: string | null,
      newEvidence?: EvidenceItem | null
    ) => {
      if (!threadId || submitting) return;
      const myGen = sessionGenRef.current;
      respondAbortRef.current?.abort();
      const controller = new AbortController();
      respondAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), RESPOND_TIMEOUT_MS);

      setSubmitting(true);
      setErrorMsg(null);

      // 挑选当前语种的两段式固定过场台词（御剑台词按轮次循环，避免重复单调）
      const dict = getDict(uiLang);
      const { immediateLines } = dict.stage;
      const idx = immediateLineIdxRef.current;
      immediateLineIdxRef.current += 1;

      const pickLine = (pool: readonly string[]) => pool[idx % pool.length] || '';
      const stagingLines =
        action === 'present'
          ? {
              phoenixLine: immediateLines.presentPhoenix,
              edgeworthLine: pickLine(immediateLines.presentEdgeworth),
            }
          : action === 'hold_it'
            ? {
                phoenixLine: immediateLines.holdItPhoenix,
                edgeworthLine: pickLine(immediateLines.holdItEdgeworth),
              }
            : {
                phoenixLine: '',
                edgeworthLine: pickLine(immediateLines.rebutEdgeworth),
              };

      // 点击瞬间即并行发起后端请求，同时启动 0 延迟两段式即时演出掩盖 AI 生成耗时
      const respondPromise = respondTrial(
        threadId,
        {
          action,
          message,
          evidence_id: evidenceId ?? null,
          new_evidence: newEvidence ?? null,
        },
        controller.signal
      );
      queueRef.current?.triggerImmediateAction(action, message, stagingLines);

      try {
        await respondPromise;
      } catch (err) {
        if (sessionGenRef.current !== myGen) return;
        queueRef.current?.unlockAfterSubmissionError();
        const msg = err instanceof Error ? err.message : dict.errors.respondFailed;
        setErrorMsg(msg || dict.errors.respondFailed);
      } finally {
        window.clearTimeout(timeoutId);
        if (respondAbortRef.current === controller) {
          respondAbortRef.current = null;
        }
        if (sessionGenRef.current === myGen) {
          setSubmitting(false);
        }
      }
    },
    [submitting, threadId, uiLang]
  );

  const handleRebut = useCallback(
    async (message: string) => {
      await sendResponse('rebut', message);
    },
    [sendResponse]
  );

  const handleHoldIt = useCallback(
    async (message: string) => {
      await sendResponse('hold_it', message);
    },
    [sendResponse]
  );

  const handlePresentEvidence = useCallback(
    async (item: EvidenceItem, statement: string, isNewlyAdded: boolean) => {
      await sendResponse(
        'present',
        statement,
        item.id,
        isNewlyAdded && item.kind !== 'badge' ? item : null
      );
    },
    [sendResponse]
  );

  const handleAdvance = useCallback(() => {
    queueRef.current?.handleUserAdvance();
  }, []);

  const handleRestart = useCallback(() => {
    sessionGenRef.current += 1;
    respondAbortRef.current?.abort();
    respondAbortRef.current = null;
    unsubscribeStreamRef.current?.();
    unsubscribeStreamRef.current = null;
    audioManager.stopBgm(250);
    lastSeqRef.current = 0;
    queueRef.current?.reset(INITIAL_HP);
    setThreadId(null);
    setPhase('start');
    setTaskInput('');
    setStarting(false);
    setSubmitting(false);
    setStreamStatus('idle');
    setReconnectAttempt(0);
    setErrorMsg(null);
    setEvidenceList([createDefaultBadge(uiLang)]);
  }, [uiLang]);

  return {
    phase,
    taskInput,
    setTaskInput,
    starting,
    submitting,
    errorMsg,
    evidenceList,
    snapshot,
    streamStatus,
    reconnectAttempt,
    autoPlay,
    setAutoPlay,
    volume,
    setVolume,
    muted,
    toggleMute,
    addEvidence,
    handleStartTrial,
    handleRebut,
    handleHoldIt,
    handlePresentEvidence,
    handleAdvance,
    setPageLength: queueRef.current.setPageLength,
    handleRestart,
  };
}
