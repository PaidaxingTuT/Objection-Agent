from __future__ import annotations

import asyncio
import json
from typing import Any

import httpx
import pytest
from openai import AsyncOpenAI

from app.config import Settings
from app.constants import COURT_NODE_MAX_TOKENS
from app.graph.nodes.common import build_dialogue_sequence
from app.llm.gateway import LLMGateway
from app.schemas.api import TrialRespondRequest, TrialStartRequest
from app.session.manager import ThreadSessionManager


def _payload(frame: str) -> dict[str, Any]:
    return json.loads(frame.split("data: ", 1)[1])


@pytest.mark.asyncio
async def test_sse_emits_only_complete_court_events_and_prevents_409_race() -> None:
    calls: list[tuple[str, Any]] = []

    async def model(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert body.get("stream") is not True
        name = body["response_format"]["json_schema"]["name"]
        calls.append((name, body.get("max_tokens")))
        if name == "PhoenixOpeningOutput":
            payload = {
                "opening_line": "辩护方已就绪，呈上初步方案！",
                "plan_summary": "先确认目标参数再推进。",
                "detailed_plan": "1. 明确需求 2. 落地实现",
            }
        else:
            payload = {
                "should_object": True,
                "category": "ambiguous",
                "objection_points": ["缺少活动日期与主题"],
                "lines": ["异议！你连读书会日期和主题都没定！"],
                "pose": "desk_slam",
            }
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps(payload, ensure_ascii=False)}}]},
        )

    settings = Settings(_env_file=None, openai_api_key="test-key")
    gateway = LLMGateway(settings)
    async with httpx.AsyncClient(transport=httpx.MockTransport(model)) as client:
        gateway._text_client = AsyncOpenAI(api_key="test-key", http_client=client)
        manager = ThreadSessionManager(settings=settings, gateway=gateway)
        trial = await manager.start_trial(TrialStartRequest(task="安排读书会"))
        session = manager.get_session(trial.thread_id)
        stream = manager.stream_events(trial.thread_id)
        try:
            async with asyncio.timeout(5):
                received: list[str] = []
                for _ in range(4):
                    frame = await anext(stream)
                    assert "event: court_event\n" in frame
                    assert "court_preview" not in frame
                    received.append(frame)

                last_ev = _payload(received[-1])
                assert last_ev["seq"] == 4
                assert last_ev["await_user"] is True
                assert not last_ev["text"].startswith("异议")
                # 收到 await_user 事件时，会话已稳稳处于 waiting_user，立即提交绝不 409
                assert session.status == "waiting_user"
                resp = await manager.respond_trial(
                    trial.thread_id,
                    TrialRespondRequest(action="hold_it", message="具体缺什么？"),
                )
                assert resp.status == "resumed"

                # 校验所有庭审节点均透传了 COURT_NODE_MAX_TOKENS
                assert calls[:2] == [
                    ("PhoenixOpeningOutput", COURT_NODE_MAX_TOKENS),
                    ("EdgeworthReviewOutput", COURT_NODE_MAX_TOKENS),
                ]
        finally:
            await stream.aclose()
            await manager.shutdown()
        assert not session.subscribers


def test_build_dialogue_sequence_empty_lines_fallback_preserves_await_user() -> None:
    events, history = build_dialogue_sequence(
        ["", "   "],
        speaker="edgeworth",
        camera="prosecution",
        hp=5,
        await_user_on_last=True,
        fallback_line="请正面回应检方的核心质疑。",
    )
    assert len(events) == 1
    assert len(history) == 1
    assert events[0]["text"] == "请正面回应检方的核心质疑。"
    assert events[0]["await_user"] is True
