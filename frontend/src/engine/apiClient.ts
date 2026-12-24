import {
  API_ENDPOINTS,
  SSE_EVENT_COURT,
  SSE_EVENT_PREVIEW,
  SSE_RECONNECT_DELAYS_MS,
} from '../config/constants';
import type {
  CourtEvent,
  CourtPreview,
  RespondRequest,
  RespondResponse,
  StartTrialRequest,
  StartTrialResponse,
} from '../types/protocol';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail || `请求失败（状态码 ${status}）`);
    this.status = status;
    this.detail = detail;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let detail = res.statusText;
  try {
    const data = (await res.json()) as { detail?: string; error?: string; message?: string };
    detail = data.detail || data.error || data.message || detail;
  } catch {
    try {
      const text = await res.text();
      if (text) detail = text;
    } catch {
      // 忽略响应体解析异常
    }
  }
  return new ApiError(res.status, detail);
}

export async function startTrial(req: StartTrialRequest): Promise<StartTrialResponse> {
  const res = await fetch(API_ENDPOINTS.trialStart(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as StartTrialResponse;
}

export async function respondTrial(
  threadId: string,
  req: RespondRequest,
  signal?: AbortSignal
): Promise<RespondResponse> {
  const res = await fetch(API_ENDPOINTS.trialRespond(threadId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    signal,
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as RespondResponse;
}

export interface StreamHandlers {
  getLastSeq: () => number;
  onEvent: (ev: CourtEvent) => void;
  onPreview: (preview: CourtPreview) => void;
  onStatusChange?: (status: 'connecting' | 'open' | 'reconnecting' | 'closed', attempt?: number) => void;
  onFatalError?: () => void;
}

export function subscribeTrialStream(threadId: string, handlers: StreamHandlers): () => void {
  let closed = false;
  let es: EventSource | null = null;
  let retryTimer: number | null = null;
  let retryAttempt = 0;

  const connect = () => {
    if (closed) return;
    const afterSeq = handlers.getLastSeq();
    const url = API_ENDPOINTS.trialStream(threadId, afterSeq);
    handlers.onStatusChange?.(retryAttempt === 0 ? 'connecting' : 'reconnecting', retryAttempt);

    const source = new EventSource(url);
    es = source;

    source.onopen = () => {
      if (source !== es) return;
      retryAttempt = 0;
      handlers.onStatusChange?.('open');
    };

    source.addEventListener(SSE_EVENT_PREVIEW, (evt) => {
      if (source !== es) return;
      try {
        const draft = JSON.parse((evt as MessageEvent).data) as CourtPreview;
        if (draft.for_seq === handlers.getLastSeq() + 1) handlers.onPreview(draft);
      } catch {
        // 丢弃异常预览，不影响正式事件的续传游标。
      }
    });

    source.addEventListener(SSE_EVENT_COURT, (evt) => {
      if (source !== es) return;
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as CourtEvent;
        handlers.onEvent(parsed);
        if (parsed.trial_finished) {
          source.close();
          es = null;
          handlers.onStatusChange?.('closed');
        }
      } catch {
        // 忽略格式异常的事件帧
      }
    });

    source.onerror = () => {
      if (closed || source !== es) return;
      source.close();
      es = null;
      if (retryAttempt >= SSE_RECONNECT_DELAYS_MS.length) {
        handlers.onStatusChange?.('closed');
        handlers.onFatalError?.();
        return;
      }
      const delayMs = SSE_RECONNECT_DELAYS_MS[retryAttempt];
      retryAttempt += 1;
      handlers.onStatusChange?.('reconnecting', retryAttempt);
      retryTimer = window.setTimeout(connect, delayMs);
    };
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (es) {
      es.close();
      es = null;
    }
    handlers.onStatusChange?.('closed');
  };
}
