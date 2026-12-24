from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from openai import BadRequestError
from pydantic import BaseModel

from app.config import Settings
from app.llm.gateway import LLMGateway


class _DemoOutput(BaseModel):
    answer: str


def _make_bad_request(message: str = "response_format not supported") -> BadRequestError:
    req = httpx.Request("POST", "https://api.example.com/v1/chat/completions")
    resp = httpx.Response(400, request=req, json={"error": {"message": message}})
    return BadRequestError(message=message, response=resp, body={"error": {"message": message}})


def _make_completion(content: str) -> Any:
    return SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
    )


@pytest.mark.asyncio
async def test_gateway_caches_unsupported_json_schema_and_skips_level1_next_time() -> None:
    recorded_formats: list[Any] = []

    async def fake_create(**kwargs: Any) -> Any:
        fmt = kwargs.get("response_format")
        recorded_formats.append(fmt["type"] if isinstance(fmt, dict) else None)
        if isinstance(fmt, dict) and fmt.get("type") == "json_schema":
            raise _make_bad_request("json_schema unsupported")
        return _make_completion('{"answer": "ok"}')

    settings = Settings(
        openai_api_key="test-key",
        openai_base_url="https://api.deepseek.com/v1",
        model_name="deepseek-chat",
        llm_timeout_seconds=30.0,
    )
    gateway = LLMGateway(settings=settings)
    gateway._text_client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=fake_create))
    )  # type: ignore[assignment]

    # 第 1 次调用：尝试 json_schema 失败 -> 降级 json_object 成功并缓存跳过 Level 1
    res1 = await gateway.structured_completion(
        [{"role": "user", "content": "hi"}],
        _DemoOutput,
    )
    assert res1.answer == "ok"
    assert recorded_formats == ["json_schema", "json_object"]

    # 第 2 次调用：直接跳过 Level 1，只发 1 次 json_object 请求
    recorded_formats.clear()
    res2 = await gateway.structured_completion(
        [{"role": "user", "content": "hi again"}],
        _DemoOutput,
    )
    assert res2.answer == "ok"
    assert recorded_formats == ["json_object"]


@pytest.mark.asyncio
async def test_gateway_caches_unsupported_json_object_and_skips_to_level3() -> None:
    recorded_formats: list[Any] = []

    async def fake_create(**kwargs: Any) -> Any:
        fmt = kwargs.get("response_format")
        recorded_formats.append(fmt["type"] if isinstance(fmt, dict) else None)
        if isinstance(fmt, dict):
            raise _make_bad_request(f"{fmt.get('type')} unsupported")
        return _make_completion('```json\n{"answer": "level3"}\n```')

    settings = Settings(
        openai_api_key="test-key",
        openai_base_url="https://proxy.example.com/v1",
        model_name="custom-model",
    )
    gateway = LLMGateway(settings=settings)
    gateway._text_client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=fake_create))
    )  # type: ignore[assignment]

    res1 = await gateway.structured_completion(
        [{"role": "user", "content": "first"}],
        _DemoOutput,
    )
    assert res1.answer == "level3"
    assert recorded_formats == ["json_schema", "json_object", None]

    # 第 2 次调用直接走 Level 3，零额外失败往返
    recorded_formats.clear()
    res2 = await gateway.structured_completion(
        [{"role": "user", "content": "second"}],
        _DemoOutput,
    )
    assert res2.answer == "level3"
    assert recorded_formats == [None]


@pytest.mark.asyncio
async def test_gateway_retries_without_stream_preserving_supported_format() -> None:
    requests = []

    async def fake_create(**kwargs: Any) -> Any:
        requests.append((kwargs["response_format"]["type"], kwargs.get("stream", False)))
        if kwargs.get("stream"):
            raise _make_bad_request("stream not supported for this format")
        return _make_completion('{"answer": "ok"}')

    gateway = LLMGateway(Settings(_env_file=None, openai_api_key="test-key"))
    gateway._text_client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=fake_create)))
    for _ in range(2):
        output = await gateway.structured_completion([{"role": "user", "content": "测试"}], _DemoOutput)
        assert output.answer == "ok"
    assert requests == [("json_schema", True), ("json_schema", False), ("json_schema", False)]


def test_gateway_passes_explicit_timeout_to_async_openai() -> None:
    settings = Settings(openai_api_key="test-key", llm_timeout_seconds=42.5)
    gateway = LLMGateway(settings=settings)
    client = gateway._get_text_client()
    assert client.timeout == 42.5


@pytest.mark.asyncio
async def test_gateway_forwards_max_tokens_to_openai_create() -> None:
    captured_kwargs: dict[str, Any] = {}

    async def fake_create(**kwargs: Any) -> Any:
        captured_kwargs.update(kwargs)
        return _make_completion('{"answer": "compact"}')

    settings = Settings(openai_api_key="test-key")
    gateway = LLMGateway(settings=settings)
    gateway._text_client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=fake_create))
    )  # type: ignore[assignment]

    res = await gateway.structured_completion(
        [{"role": "user", "content": "brief"}],
        _DemoOutput,
        max_tokens=1800,
    )
    assert res.answer == "compact"
    assert captured_kwargs["max_tokens"] == 1800
