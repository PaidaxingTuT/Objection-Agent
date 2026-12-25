from __future__ import annotations

import asyncio
from typing import Any, Callable, Optional, TypeVar

import pytest
from pydantic import BaseModel

from app.config import Settings
from app.schemas.agent_outputs import (
    EdgeworthBadgeOutput,
    EdgeworthPressOutput,
    EdgeworthReviewOutput,
    JudgeVerdictOutput,
    PhoenixOpeningOutput,
    PhoenixRebuttalOutput,
)
from app.schemas.api import TrialRespondRequest, TrialStartRequest
from app.session.manager import ThreadSessionManager

T = TypeVar("T", bound=BaseModel)


class CountingStubGateway:
    """可控制延迟与计数的测试网关，用于验证后台静默预取、在途复用与自动取消。"""

    def __init__(self, *, press_gate: Optional[asyncio.Event] = None) -> None:
        self.calls: list[str] = []
        self.press_gate = press_gate
        self.press_cancelled = False

    async def structured_completion(
        self,
        messages: list[dict[str, Any]],
        response_model: type[T],
        *,
        temperature: float = 0.4,
        max_tokens: Optional[int] = None,
        ui_lang: str = "zh",
        fallback_factory: Optional[Callable[[], T]] = None,
    ) -> T:
        name = response_model.__name__
        self.calls.append(name)

        if response_model is PhoenixOpeningOutput:
            return PhoenixOpeningOutput(
                opening_line="辩护方已就绪，呈上初步方案！",
                plan_summary="先推进核心实现。",
                detailed_plan="1. 实现目标功能",
            )  # type: ignore[return-value]
        if response_model is EdgeworthReviewOutput:
            return EdgeworthReviewOutput(
                should_object=True,
                category="ambiguous",
                objection_points=["缺少目标平台与验收标准"],
                lines=["你连目标平台和验收标准都没说明白！"],
                pose="desk_slam",
            )  # type: ignore[return-value]
        if response_model is EdgeworthPressOutput:
            if self.press_gate is not None:
                try:
                    await self.press_gate.wait()
                except asyncio.CancelledError:
                    self.press_cancelled = True
                    raise
            return EdgeworthPressOutput(
                phoenix_press_line="请把缺少的细节具体列出来！",
                edgeworth_lines=["哼，至少说明运行环境和预期输出格式！"],
                clarification_checklist=["运行环境", "输出格式"],
            )  # type: ignore[return-value]
        if response_model is EdgeworthBadgeOutput:
            return EdgeworthBadgeOutput(
                phoenix_present_line="请看我这枚闪闪发光的律师徽章！",
                edgeworth_snark_lines=["成步堂，亮徽章可不能代替需求规格！"],
            )  # type: ignore[return-value]
        if response_model is PhoenixRebuttalOutput:
            return PhoenixRebuttalOutput(
                rebuttal_lines=["目标平台是 Web，输出格式为 JSON！"],
                updated_plan="Web 平台 + JSON 输出",
                banner="OBJECTION",
                edgeworth_reaction_line="唔……这次倒是说清楚了。",
                edgeworth_reaction_pose="sweat",
            )  # type: ignore[return-value]
        if response_model is JudgeVerdictOutput:
            return JudgeVerdictOutput(
                accepted=True,
                reasoning="已清晰补充约束",
                trigger_autopsy_twist=False,
                judge_lines=["辩护方补充明确，本庭采纳！"],
            )  # type: ignore[return-value]
        raise AssertionError(f"Unexpected model: {name}")


@pytest.mark.asyncio
async def test_speculative_prefetch_hits_cache_for_hold_it_and_badge_without_duplicate_llm() -> None:
    gateway = CountingStubGateway()
    manager = ThreadSessionManager(
        settings=Settings(_env_file=None, openai_api_key="test-key"),
        gateway=gateway,  # type: ignore[arg-type]
    )
    try:
        trial = await manager.start_trial(TrialStartRequest(task="帮我做一个工具"))
        session = manager.get_session(trial.thread_id)
        for _ in range(100):
            if session.status == "waiting_user":
                break
            await asyncio.sleep(0.01)
        assert session.status == "waiting_user"

        # 等待后台静默预取任务完成
        for _ in range(100):
            if (
                "EdgeworthPressOutput" in gateway.calls
                and "EdgeworthBadgeOutput" in gateway.calls
            ):
                break
            await asyncio.sleep(0.01)
        assert gateway.calls.count("EdgeworthPressOutput") == 1
        assert gateway.calls.count("EdgeworthBadgeOutput") == 1

        # 1. 点击「等等！」（无附言）-> 0ms 直接命中预取缓存，只产出御剑回复且不重复调 LLM
        prev_len = len(session.history)
        await manager.respond_trial(
            trial.thread_id,
            TrialRespondRequest(action="hold_it", message=""),
        )
        for _ in range(100):
            if session.status == "waiting_user" and len(session.history) > prev_len:
                break
            await asyncio.sleep(0.01)
        assert len(session.history) > prev_len
        assert all(ev["speaker"] == "edgeworth" for ev in session.history[prev_len:])
        assert gateway.calls.count("EdgeworthPressOutput") == 1

        # 2. 出示「律师徽章」（无附言）-> 0ms 直接命中预取缓存，不重复调 LLM
        await manager.respond_trial(
            trial.thread_id,
            TrialRespondRequest(action="present", evidence_id="badge", message=""),
        )
        for _ in range(100):
            if session.status == "waiting_user" and any(
                ev["pose"] == "shrug" for ev in session.history
            ):
                break
            await asyncio.sleep(0.01)
        assert gateway.calls.count("EdgeworthBadgeOutput") == 1
    finally:
        await manager.shutdown()


@pytest.mark.asyncio
async def test_rebut_cancels_inflight_prefetch_and_clears_cache() -> None:
    press_gate = asyncio.Event()
    gateway = CountingStubGateway(press_gate=press_gate)
    manager = ThreadSessionManager(
        settings=Settings(_env_file=None, openai_api_key="test-key"),
        gateway=gateway,  # type: ignore[arg-type]
    )
    try:
        trial = await manager.start_trial(TrialStartRequest(task="帮我做一个工具"))
        session = manager.get_session(trial.thread_id)
        for _ in range(100):
            if session.status == "waiting_user":
                break
            await asyncio.sleep(0.01)
        assert session.status == "waiting_user"

        # 让后台预取启动并阻塞在 press_gate 上
        await asyncio.sleep(0.05)
        assert manager.prefetch_store.has_pending_or_cached(trial.thread_id) is True

        # 用户提交正常反驳 -> 立刻取消在途预取并清空旧缓存
        await manager.respond_trial(
            trial.thread_id,
            TrialRespondRequest(action="rebut", message="Web 平台，JSON 输出"),
        )
        await asyncio.sleep(0.05)
        assert gateway.press_cancelled is True
        assert manager.prefetch_store.has_pending_or_cached(trial.thread_id) is False

        for _ in range(100):
            if session.status == "finished":
                break
            await asyncio.sleep(0.01)
        assert session.verdict == "not_guilty"
        assert manager.prefetch_store.has_pending_or_cached(trial.thread_id) is False
    finally:
        await manager.shutdown()
