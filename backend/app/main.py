from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.trial import router as trial_router
from app.config import Settings, get_settings
from app.constants import APP_DESCRIPTION, APP_TITLE, APP_VERSION
from app.llm.gateway import LLMGateway
from app.session.manager import ThreadSessionManager


def create_app(
    *,
    settings: Optional[Settings] = None,
    gateway: Optional[LLMGateway] = None,
    session_manager: Optional[ThreadSessionManager] = None,
) -> FastAPI:
    """创建并装配 FastAPI 应用实例、CORS 中间件与内存会话生命周期。"""
    cfg = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        yield
        await app.state.session_manager.shutdown()

    app = FastAPI(
        title=APP_TITLE,
        version=APP_VERSION,
        description=APP_DESCRIPTION,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.settings = cfg
    app.state.session_manager = session_manager or ThreadSessionManager(
        gateway=gateway,
        settings=cfg,
    )

    app.include_router(trial_router)
    return app


app = create_app()
