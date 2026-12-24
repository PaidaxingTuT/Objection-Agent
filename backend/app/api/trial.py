from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse

from app.constants import API_PREFIX, SSE_MEDIA_TYPE, SSE_RESPONSE_HEADERS
from app.schemas.api import (
    HealthResponse,
    TrialRespondRequest,
    TrialRespondResponse,
    TrialStartRequest,
    TrialStartResponse,
)
from app.session.manager import (
    SessionConflictError,
    SessionNotFoundError,
    ThreadSessionManager,
)

router = APIRouter(prefix=API_PREFIX, tags=["trial"])


def _get_manager(request: Request) -> ThreadSessionManager:
    """从 FastAPI 应用状态获取庭审会话管理器。"""
    return request.app.state.session_manager


@router.get("/health", response_model=HealthResponse)
async def health(request: Request) -> HealthResponse:
    """服务健康检查与依赖就绪状态探测。"""
    settings = request.app.state.settings
    return HealthResponse(
        status="ok",
        model_configured=settings.is_model_configured,
    )


@router.post("/trial/start", response_model=TrialStartResponse)
async def start_trial(req: TrialStartRequest, request: Request) -> TrialStartResponse:
    """发起新庭审并在后台启动 LangGraph 状态机。"""
    manager = _get_manager(request)
    try:
        return await manager.start_trial(req)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/trial/{thread_id}/stream")
async def stream_trial(
    thread_id: str,
    request: Request,
    after_seq: int = Query(default=0, ge=0),
) -> StreamingResponse:
    """建立庭审演出事件长连接 SSE 流（支持 after_seq 断线补发）。"""
    manager = _get_manager(request)
    try:
        manager.get_session(thread_id)
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    return StreamingResponse(
        manager.stream_events(thread_id, after_seq=after_seq),
        media_type=SSE_MEDIA_TYPE,
        headers=SSE_RESPONSE_HEADERS,
    )


@router.post("/trial/{thread_id}/respond", response_model=TrialRespondResponse)
async def respond_trial(
    thread_id: str,
    req: TrialRespondRequest,
    request: Request,
) -> TrialRespondResponse:
    """提交用户反驳、威慑或出示证物操作，恢复挂起的庭审流程。"""
    manager = _get_manager(request)
    try:
        return await manager.respond_trial(thread_id, req)
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SessionConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
