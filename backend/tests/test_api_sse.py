from __future__ import annotations

import asyncio
import json
from typing import Any

import httpx
import pytest

from app.config import Settings
from app.main import create_app
from app.schemas.agent_outputs import (
    EdgeworthReviewOutput,
    JudgeVerdictOutput,
    PhoenixOpeningOutput,
    PhoenixRebuttalOutput,
)
from tests.test_graph_flow import FakeLLMGateway


def _build_test_app(gateway: FakeLLMGateway) -> Any:
    settings = Settings(
        openai_api_key="test-key",
        sse_ping_interval=15.0,
    )
    return create_app(settings=settings, gateway=gateway)


def _parse_sse_events(raw_text: str) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for block in raw_text.split("\n\n"):
        for line in block.splitlines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


@pytest.mark.asyncio
async def test_health_and_full_rest_sse() -> None:
    gateway = FakeLLMGateway(
        {
            PhoenixOpeningOutput: [
                PhoenixOpeningOutput(
                    opening_line="辩护方已就绪，呈上接口设计方案。",
                    plan_summary="设计一个待办 API。",
                    detailed_plan="1. Define schema 2. Build routes",
                )
            ],
            EdgeworthReviewOutput: [
                EdgeworthReviewOutput(
                    should_object=True,
                    category="ambiguous",
                    objection_points=["缺少认证方式与存储选型"],
                    lines=["异议！你连认证方式和数据库选型都没定！"],
                    pose="desk_slam",
                )
            ],
            PhoenixRebuttalOutput: [
                PhoenixRebuttalOutput(
                    rebuttal_lines=["使用 JWT + SQLite", "由 JWT 确认身份，再按用户 ID 查询 SQLite，待办就不会串到别人的账号。"],
                    updated_plan="1. JWT auth 2. SQLite storage 3. CRUD routes",
                    banner="OBJECTION",
                    edgeworth_reaction_line="哼，这倒还算明确。",
                    edgeworth_reaction_pose="sweat",
                )
            ],
            JudgeVerdictOutput: [
                JudgeVerdictOutput(
                    accepted=True,
                    reasoning="技术选型已清晰明确",
                    trigger_autopsy_twist=False,
                    phoenix_analysis="所以，每次读写都得先核对待办的归属！",
                )
            ],
        }
    )

    app = _build_test_app(gateway)
    transport = httpx.ASGITransport(app=app)

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Health endpoint
        health_resp = await client.get("/api/health")
        assert health_resp.status_code == 200
        health_data = health_resp.json()
        assert health_data["status"] == "ok"
        assert health_data["model_configured"] is True

        # 2. Start trial
        start_resp = await client.post(
            "/api/trial/start",
            json={"task": "帮我设计一个 Todo API", "ui_lang": "zh", "evidence": []},
        )
        assert start_resp.status_code == 200
        start_data = start_resp.json()
        thread_id = start_data["thread_id"]
        assert start_data["hp"] == 5
        assert any(ev["id"] == "badge" for ev in start_data["evidence"])

        # Wait until background graph hits interrupt (waiting_user)
        session = app.state.session_manager.get_session(thread_id)
        for _ in range(100):
            if session.status == "waiting_user":
                break
            await asyncio.sleep(0.02)
        assert session.status == "waiting_user"
        assert len(session.history) >= 4
        seqs = [ev["seq"] for ev in session.history]
        assert seqs == list(range(1, len(seqs) + 1))

        # 3. 反驳成立后，判决应是最后一条事件。
        respond_resp = await client.post(
            f"/api/trial/{thread_id}/respond",
            json={"action": "rebut", "message": "使用 JWT + SQLite"},
        )
        assert respond_resp.status_code == 200
        assert respond_resp.json() == {"status": "resumed", "thread_id": thread_id}

        for _ in range(100):
            if session.status == "finished":
                break
            await asyncio.sleep(0.02)
        assert session.status == "finished"
        assert session.verdict == "not_guilty"

        # 4. Stream SSE with after_seq=0 (full replay) and after_seq=2 (partial replay)
        stream_all = await client.get(f"/api/trial/{thread_id}/stream?after_seq=0")
        assert stream_all.status_code == 200
        assert "text/event-stream" in stream_all.headers["content-type"]
        all_events = _parse_sse_events(stream_all.text)
        assert [e["seq"] for e in all_events] == list(range(1, len(all_events) + 1))
        assert [e["type"] for e in all_events if e["speaker"] == "judge"] == ["dialogue", "verdict"]
        response = all_events[len(seqs):]
        assert [e["speaker"] for e in response] == ["phoenix", "edgeworth", "phoenix", "judge"]
        assert response[0]["text"].startswith("由 JWT 确认身份")
        assert response[2]["text"] == "所以，每次读写都得先核对待办的归属！"
        assert all(e["text"] not in ("使用 JWT + SQLite", "技术选型已清晰明确") for e in response)
        assert [entry["text"] for entry in session.debate_history[-5:]] == [
            "使用 JWT + SQLite", *(e["text"] for e in response)
        ]
        assert all_events[-1]["type"] == "verdict"
        assert all_events[-1]["trial_finished"] is True
        assert all_events[-1]["banner"] == "NOT_GUILTY"
        assert gateway.calls[-1] == "JudgeVerdictOutput"
        assert sum(e["trial_finished"] for e in all_events) == 1

        stream_partial = await client.get(f"/api/trial/{thread_id}/stream?after_seq=2")
        partial_events = _parse_sse_events(stream_partial.text)
        assert partial_events[0]["seq"] == 3
        assert len(partial_events) == len(all_events) - 2
