from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

from app.constants import (
    DEFAULT_INITIAL_HP,
    DEFAULT_LLM_TIMEOUT_SEC,
    DEFAULT_MAX_TURNS,
    DEFAULT_SSE_PING_INTERVAL_SEC,
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    model_name: str = "gpt-4o-mini"

    vision_api_key: str = ""
    vision_base_url: str = ""
    vision_model_name: str = ""

    cors_origins: str = "*"

    initial_hp: int = DEFAULT_INITIAL_HP
    max_turns: int = DEFAULT_MAX_TURNS
    sse_ping_interval: float = DEFAULT_SSE_PING_INTERVAL_SEC
    llm_timeout_seconds: float = DEFAULT_LLM_TIMEOUT_SEC

    @property
    def effective_vision_api_key(self) -> str:
        return self.vision_api_key or self.openai_api_key

    @property
    def effective_vision_base_url(self) -> str:
        return self.vision_base_url or self.openai_base_url

    @property
    def effective_vision_model_name(self) -> str:
        return self.vision_model_name or self.model_name

    @property
    def cors_origin_list(self) -> list[str]:
        raw = self.cors_origins.strip()
        if not raw or raw == "*":
            return ["*"]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]

    @property
    def is_model_configured(self) -> bool:
        return bool(self.openai_api_key.strip())


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
