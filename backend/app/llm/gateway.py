from __future__ import annotations

import logging
import re
from typing import Any, Callable, Optional, TypeVar

import httpx
from openai import APIError, APIStatusError, AsyncOpenAI, BadRequestError
from pydantic import BaseModel, ValidationError

from app.config import Settings, get_settings
from app.constants import DEFAULT_UI_LANG, LLM_LEVEL3_MAX_RETRIES
from app.i18n import get_text
from app.llm.preview import CourtPreview
from app.prompts.courtroom import build_json_schema_instruction
from app.schemas.events import UiLang

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

_CODE_BLOCK_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)
_UNSUPPORTED_FORMAT_STATUS_CODES: frozenset[int] = frozenset({400, 404, 422})


class LLMConfigurationError(RuntimeError):
    """未配置必需的 BYOK 模型密钥时抛出。"""


class LLMStructuredOutputError(RuntimeError):
    """经过 3 级结构化输出降级后仍无法解析模型响应时抛出。"""


def _extract_json_payload(raw_text: str) -> str:
    """从模型原始文本中提取 JSON 对象字符串（兼容 Markdown 代码块包裹）。"""
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("模型返回内容为空")

    fenced = _CODE_BLOCK_RE.search(text)
    if fenced:
        candidate = fenced.group(1).strip()
        if candidate:
            return candidate

    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start : end + 1]

    return text


def _inject_schema_into_messages(
    messages: list[dict[str, Any]],
    response_model: type[BaseModel],
) -> list[dict[str, Any]]:
    """向消息列表的 System Prompt 追加 JSON Schema 约束说明。"""
    instruction = build_json_schema_instruction(response_model)
    copied = [dict(m) for m in messages]
    if copied and copied[0].get("role") == "system" and isinstance(copied[0].get("content"), str):
        copied[0]["content"] = copied[0]["content"] + instruction
    else:
        copied.insert(0, {"role": "system", "content": instruction.strip()})
    return copied


def _is_unsupported_format_error(exc: Exception) -> bool:
    """判断异常是否表明上游接口不支持当前 response_format 模式。"""
    if isinstance(exc, BadRequestError):
        return True
    if isinstance(exc, APIStatusError) and exc.status_code in _UNSUPPORTED_FORMAT_STATUS_CODES:
        return True
    return False


class LLMGateway:
    """纯 BYOK 异步模型网关：封装 AsyncOpenAI、能力缓存、显式超时、3 级结构化降级与视觉调用。"""

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()
        self._text_client: Optional[AsyncOpenAI] = None
        self._vision_client: Optional[AsyncOpenAI] = None
        # 按 (base_url, model_name) 缓存 Structured Outputs 能力，避免每次重复吃 400 失败往返
        self._json_schema_supported: dict[tuple[str, str], bool] = {}
        self._json_object_supported: dict[tuple[str, str], bool] = {}
        self._no_stream: set[tuple[str, str, str]] = set()

    def _get_text_client(self, ui_lang: UiLang = DEFAULT_UI_LANG) -> AsyncOpenAI:
        api_key = self.settings.openai_api_key.strip()
        if not api_key:
            raise LLMConfigurationError(get_text(ui_lang, "err_llm_key_missing"))
        if self._text_client is None:
            self._text_client = AsyncOpenAI(
                api_key=api_key,
                base_url=self.settings.openai_base_url,
                timeout=self.settings.llm_timeout_seconds,
            )
        return self._text_client

    def _get_vision_client(self, ui_lang: UiLang = DEFAULT_UI_LANG) -> AsyncOpenAI:
        api_key = self.settings.effective_vision_api_key.strip()
        if not api_key:
            raise LLMConfigurationError(get_text(ui_lang, "err_vision_key_missing"))
        if self._vision_client is None:
            self._vision_client = AsyncOpenAI(
                api_key=api_key,
                base_url=self.settings.effective_vision_base_url,
                timeout=self.settings.llm_timeout_seconds,
            )
        return self._vision_client

    async def structured_completion(
        self,
        messages: list[dict[str, Any]],
        response_model: type[T],
        *,
        temperature: float = 0.4,
        max_tokens: Optional[int] = None,
        ui_lang: UiLang = DEFAULT_UI_LANG,
        fallback_factory: Optional[Callable[[], T]] = None,
    ) -> T:
        """调用主文本模型并启用能力缓存 + 3 级结构化输出降级保护。"""
        client = self._get_text_client(ui_lang=ui_lang)
        return await self._run_three_level_structured(
            client=client,
            base_url=self.settings.openai_base_url,
            model=self.settings.model_name,
            messages=messages,
            response_model=response_model,
            temperature=temperature,
            max_tokens=max_tokens,
            ui_lang=ui_lang,
            fallback_factory=fallback_factory,
        )

    async def vision_structured_completion(
        self,
        system_prompt: str,
        user_text: str,
        image_data_url: str,
        response_model: type[T],
        *,
        temperature: float = 0.2,
        max_tokens: Optional[int] = None,
        ui_lang: UiLang = DEFAULT_UI_LANG,
        fallback_factory: Optional[Callable[[], T]] = None,
    ) -> T:
        """调用视觉多模态模型（优先使用 VISION_* 配置，未配置时复用主模型）。"""
        client = self._get_vision_client(ui_lang=ui_lang)
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": system_prompt},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": user_text},
                    {"type": "image_url", "image_url": {"url": image_data_url}},
                ],
            },
        ]
        return await self._run_three_level_structured(
            client=client,
            base_url=self.settings.effective_vision_base_url,
            model=self.settings.effective_vision_model_name,
            messages=messages,
            response_model=response_model,
            temperature=temperature,
            max_tokens=max_tokens,
            ui_lang=ui_lang,
            fallback_factory=fallback_factory,
        )

    async def _completion_text(
        self,
        client: AsyncOpenAI,
        cache_key: tuple[str, str],
        preview: CourtPreview,
        **kwargs: Any,
    ) -> str:
        """按分块更新预览，完整原文仍交给原有的结构化校验流程。"""
        fmt = kwargs.get("response_format", {}).get("type", "text")
        stream_key = (*cache_key, fmt)
        if stream_key not in self._no_stream:
            try:
                response = await client.chat.completions.create(stream=True, **kwargs)
            except APIStatusError as exc:
                if not _is_unsupported_format_error(exc) or "stream" not in exc.message.lower():
                    raise
            else:
                if not hasattr(response, "__aiter__"):
                    # 部分兼容接口忽略 stream，直接返回完整消息。
                    return response.choices[0].message.content or ""
                content = ""
                try:
                    async for chunk in response:
                        if not chunk.choices:
                            continue
                        piece = chunk.choices[0].delta.content
                        if piece:
                            content += piece
                            preview.update(content)
                except (httpx.TransportError, APIError) as exc:
                    raise ValueError("模型响应流中断") from exc
                if content:
                    return content
                # 返回普通 JSON 的代理可能被 SDK 当作空 SSE 流读取。
            preview.clear()
            self._no_stream.add(stream_key)
        response = await client.chat.completions.create(**kwargs)
        return response.choices[0].message.content or ""

    async def _run_three_level_structured(
        self,
        *,
        client: AsyncOpenAI,
        base_url: str,
        model: str,
        messages: list[dict[str, Any]],
        response_model: type[T],
        temperature: float,
        max_tokens: Optional[int],
        ui_lang: UiLang,
        fallback_factory: Optional[Callable[[], T]],
    ) -> T:
        last_error: Optional[Exception] = None
        cache_key = (base_url.rstrip("/"), model)
        preview = CourtPreview(response_model)
        extra_kwargs: dict[str, Any] = {}
        if max_tokens is not None:
            extra_kwargs["max_tokens"] = max_tokens

        # 第 1 级：优先使用原生 json_schema 结构化输出（若已缓存不支持则直接跳过）
        if self._json_schema_supported.get(cache_key, True):
            try:
                content = await self._completion_text(
                    client, cache_key, preview,
                    model=model,
                    messages=messages,
                    temperature=temperature,
                    response_format={
                        "type": "json_schema",
                        "json_schema": {
                            "name": response_model.__name__,
                            "strict": False,
                            "schema": response_model.model_json_schema(),
                        },
                    },
                    **extra_kwargs,
                )
                return response_model.model_validate_json(_extract_json_payload(content))
            except (BadRequestError, APIStatusError, ValidationError, ValueError, KeyError, IndexError) as exc:
                preview.clear()
                if _is_unsupported_format_error(exc):
                    self._json_schema_supported[cache_key] = False
                    logger.warning(
                        "模型 %s 不支持 json_schema，已缓存跳过第 1 级，后续请求将直达第 2 级：%s",
                        model,
                        exc,
                    )
                else:
                    logger.warning(
                        "结构化输出第 1 级（json_schema）解析失败，模型=%s，原因=%s",
                        response_model.__name__,
                        exc,
                    )
                last_error = exc

        # 第 2 级：降级为 json_object 并在 System Prompt 中注入 JSON Schema（若已缓存不支持则跳过）
        schema_messages = _inject_schema_into_messages(messages, response_model)
        if self._json_object_supported.get(cache_key, True):
            try:
                content = await self._completion_text(
                    client, cache_key, preview,
                    model=model,
                    messages=schema_messages,
                    temperature=temperature,
                    response_format={"type": "json_object"},
                    **extra_kwargs,
                )
                return response_model.model_validate_json(_extract_json_payload(content))
            except (BadRequestError, APIStatusError, ValidationError, ValueError, KeyError, IndexError) as exc:
                preview.clear()
                if _is_unsupported_format_error(exc):
                    self._json_object_supported[cache_key] = False
                    logger.warning(
                        "模型 %s 不支持 json_object，已缓存跳过第 2 级，后续请求将直达第 3 级：%s",
                        model,
                        exc,
                    )
                else:
                    logger.warning(
                        "结构化输出第 2 级（json_object）解析失败，模型=%s，原因=%s",
                        response_model.__name__,
                        exc,
                    )
                last_error = exc

        # 第 3 级：普通文本补全 + 正则提取 Markdown JSON 代码块重试
        for attempt in range(LLM_LEVEL3_MAX_RETRIES):
            try:
                content = await self._completion_text(
                    client, cache_key, preview,
                    model=model,
                    messages=schema_messages,
                    temperature=temperature,
                    **extra_kwargs,
                )
                return response_model.model_validate_json(_extract_json_payload(content))
            except (APIStatusError, ValidationError, ValueError, KeyError, IndexError) as exc:
                preview.clear()
                logger.warning(
                    "结构化输出第 3 级（JSON 提取）第 %d 次重试失败，模型=%s，原因=%s",
                    attempt + 1,
                    response_model.__name__,
                    exc,
                )
                last_error = exc

        if fallback_factory is not None:
            logger.error(
                "3 级结构化输出降级均失败，已启用安全保底响应，模型=%s，最后异常=%s",
                response_model.__name__,
                last_error,
            )
            return fallback_factory()

        raise LLMStructuredOutputError(
            get_text(ui_lang, "err_structured_output_failed", detail=str(last_error))
        ) from last_error
