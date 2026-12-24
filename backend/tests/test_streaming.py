from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from openai import AsyncOpenAI

from app.config import Settings
from app.llm.gateway import LLMGateway
from app.schemas.api import TrialRespondRequest, TrialStartRequest
from app.session.manager import SessionConflictError, ThreadSessionManager


def _payload(frame: str) -> dict[str, Any]:
    return json.loads(frame.split("data: ", 1)[1])


@pytest.mark.asyncio
async def test_preview_precedes_completion_and_reconnect_only_replays_latest() -> None:
    first = asyncio.Event()
    second = asyncio.Event()
    finish = asyncio.Event()
    calls = []

    class Stream(httpx.AsyncByteStream):
        def __init__(self, name: str) -> None:
            self.name = name

        async def __aiter__(self):
            if self.name == "PhoenixOpeningOutput":
                # 第一个模型尚未返回任何内容时，玩家就能看到敲槌事件。
                await first.wait()
                parts = ['{"opening_line":"辩护方\\u5df2', '就绪。","plan_summary":"概要","detailed_plan":"内部方案"}']
            else:
                parts = [
                    '{"should_object":true,"objection_points":["内部字段"],"lines":["异议！请提供',
                    '日期和\\"名称\\"',
                    '。"]}',
                ]
            for index, piece in enumerate(parts):
                if self.name == "EdgeworthReviewOutput" and index > 0:
                    await (second if index == 1 else finish).wait()
                chunk = {"choices": [{"index": 0, "delta": {"content": piece}}]}
                yield f"data: {json.dumps(chunk)}\n\n".encode()
            yield b"data: [DONE]\n\n"

    async def model(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert body["stream"] is True
        name = body["response_format"]["json_schema"]["name"]
        calls.append(name)
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, stream=Stream(name))

    settings = Settings(_env_file=None, openai_api_key="test-key")
    gateway = LLMGateway(settings)
    async with httpx.AsyncClient(transport=httpx.MockTransport(model)) as client:
        gateway._text_client = AsyncOpenAI(api_key="test-key", http_client=client)
        manager = ThreadSessionManager(settings=settings, gateway=gateway)
        trial = await manager.start_trial(TrialStartRequest(task="安排读书会"))
        session = manager.get_session(trial.thread_id)
        stream = manager.stream_events(trial.thread_id)
        reconnect = manager.stream_events(trial.thread_id, after_seq=3)
        try:
            async with asyncio.timeout(5):
                opening = _payload(await anext(stream))
                assert opening["seq"] == 1 and opening["sfx"] == "gavel"
                first.set()
                async for frame in stream:
                    if "event: court_preview" in frame and _payload(frame)["speaker"] == "edgeworth":
                        break
                assert "id:" not in frame
                assert _payload(frame) == {"speaker": "edgeworth", "text": "请提供", "for_seq": 4}
                assert session.status == "running"
                assert len(session.history) == 3
                assert session.history[1]["text"] == "辩护方已就绪。"
                with pytest.raises(SessionConflictError):
                    await manager.respond_trial(trial.thread_id, TrialRespondRequest(action="hold_it"))

                second.set()
                updated = await anext(stream)
                assert _payload(updated)["text"] == '请提供日期和"名称"'
                assert await anext(reconnect) == updated
                finish.set()
                # 慢连接可合并最后一个标点的预览，两条连接的正式帧必须完全一致。
                finals = []
                for subscriber in (stream, reconnect):
                    async for item in subscriber:
                        if "event: court_event" in item:
                            finals.append(item)
                            break
                        assert _payload(item) == {"speaker": "edgeworth", "text": '请提供日期和"名称"。', "for_seq": 4}
                assert finals[0] == finals[1]
                assert "id: 4\n" in finals[0] and _payload(finals[0])["await_user"] is True
                assert session.status == "waiting_user"
                assert session.preview is None
                assert [ev["seq"] for ev in session.history] == [1, 2, 3, 4]
                assert len(session.debate_history) == 4
                assert calls == ["PhoenixOpeningOutput", "EdgeworthReviewOutput"]
        finally:
            await stream.aclose()
            await reconnect.aclose()
            await manager.shutdown()
        assert not session.subscribers


@pytest.mark.asyncio
async def test_invalid_preview_is_withdrawn_before_retry_without_replaying_it() -> None:
    retry = asyncio.Event()
    finish = asyncio.Event()
    attempts = []

    async def create(**kwargs: Any):
        assert kwargs["stream"] is True
        attempts.append(kwargs["response_format"]["type"])

        async def chunks():
            if len(attempts) == 1:
                text = '{"opening_line":"错误草稿"'
            elif len(attempts) == 2:
                await finish.wait()
                text = '{"opening_line":"正确陈述","plan_summary":"摘要","detailed_plan":"方案"}'
            else:
                text = '{"should_object":false,"lines":["通过"]}'
            yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=text))])
            if len(attempts) == 1:
                await retry.wait()

        return chunks()

    settings = Settings(_env_file=None, openai_api_key="test-key")
    gateway = LLMGateway(settings)
    gateway._text_client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    manager = ThreadSessionManager(settings=settings, gateway=gateway)
    trial = await manager.start_trial(TrialStartRequest(task="确认日程"))
    stream = manager.stream_events(trial.thread_id, after_seq=1)
    try:
        async with asyncio.timeout(5):
            assert _payload(await anext(stream))["text"] == "错误草稿"
            retry.set()
            assert _payload(await anext(stream)) == {"speaker": "phoenix", "text": "", "for_seq": 2}
            finish.set()
            frames = [frame async for frame in stream]
            replay = [frame async for frame in manager.stream_events(trial.thread_id)]
            assert "错误草稿" not in "".join(frames + replay)
            assert all("event: court_event" in frame for frame in replay)
            assert _payload(replay[1])["text"] == "正确陈述"
            assert _payload(replay[-1])["trial_finished"] is True
            assert _payload(replay[-1])["banner"] == "NOT_GUILTY"
            assert attempts == ["json_schema", "json_object", "json_schema"]
    finally:
        await stream.aclose()
        await manager.shutdown()
