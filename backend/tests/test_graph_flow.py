from __future__ import annotations

import base64
from typing import Any, Callable, Optional, TypeVar

import pytest
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command
from pydantic import BaseModel

from app.graph.builder import build_court_graph
from app.i18n import get_text
from app.schemas.agent_outputs import (
    EdgeworthBadgeOutput,
    EdgeworthFollowupOutput,
    EdgeworthPressOutput,
    EdgeworthReviewOutput,
    ForensicsVisionOutput,
    JudgeVerdictOutput,
    PhoenixOpeningOutput,
    PhoenixRebuttalOutput,
    RawBox,
    RawPointer,
)
from app.tools.evidence_utils import make_badge_evidence

T = TypeVar("T", bound=BaseModel)

# 1x1 valid PNG
TINY_PNG_B64 = "data:image/png;base64," + base64.b64encode(
    bytes.fromhex(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
        "0000000d49444154789c6360000000020001e221bc330000000049454e44ae426082"
    )
).decode("ascii")


class FakeLLMGateway:
    """Deterministic stub gateway for testing LangGraph transitions without live API calls."""

    def __init__(self, responses: dict[type[BaseModel], list[BaseModel]]) -> None:
        self._responses = {k: list(v) for k, v in responses.items()}
        self.calls: list[str] = []
        self.user_prompts: dict[type[BaseModel], str] = {}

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
        self.calls.append(response_model.__name__)
        if messages:
            self.user_prompts[response_model] = messages[-1]["content"]
        queue = self._responses.get(response_model)
        if queue:
            return queue.pop(0)  # type: ignore[return-value]
        if fallback_factory is not None:
            return fallback_factory()
        raise AssertionError(f"No stubbed response for {response_model.__name__}")

    async def vision_structured_completion(
        self,
        system_prompt: str,
        user_text: str,
        image_data_url: str,
        response_model: type[T],
        *,
        temperature: float = 0.2,
        max_tokens: Optional[int] = None,
        ui_lang: str = "zh",
        fallback_factory: Optional[Callable[[], T]] = None,
    ) -> T:
        return await self.structured_completion(
            messages=[],
            response_model=response_model,
            temperature=temperature,
            max_tokens=max_tokens,
            ui_lang=ui_lang,
            fallback_factory=fallback_factory,
        )


def _initial_state(task: str = "帮我把用户表删掉", ui_lang: str = "zh") -> dict[str, Any]:
    return {
        "thread_id": "trial_test01",
        "ui_lang": ui_lang,
        "task": task,
        "plan": "",
        "hp": 5,
        "evidence": [make_badge_evidence(ui_lang).model_dump()],  # type: ignore[arg-type]
        "latest_forensics": None,
        "debate_history": [],
        "current_objection": None,
        "objection_category": None,
        "turn_count": 0,
        "autopsy_twist_used": False,
        "user_action": None,
        "edgeworth_mode": "initial",
        "edgeworth_passed": False,
        "verdict": "pending",
        "events": [],
    }


async def _collect_updates(graph: Any, graph_input: Any, thread_id: str) -> tuple[list[dict[str, Any]], bool]:
    events: list[dict[str, Any]] = []
    interrupted = False
    config = {"configurable": {"thread_id": thread_id}}
    async for chunk in graph.astream(graph_input, config=config, stream_mode="updates"):
        if "__interrupt__" in chunk:
            interrupted = True
            continue
        for delta in chunk.values():
            if isinstance(delta, dict):
                events.extend(delta.get("events", []))
    return events, interrupted


@pytest.mark.asyncio
async def test_full_flow_hold_it_badge_forensics_autopsy_twist_and_not_guilty() -> None:
    gateway = FakeLLMGateway(
        {
            PhoenixOpeningOutput: [
                PhoenixOpeningOutput(
                    opening_line="辩护方已受理删表请求，先呈上初步方案。",
                    plan_summary="先核验授权再模拟执行。",
                    detailed_plan="1. Check auth 2. Simulate DROP TABLE",
                    pose="confident",
                )
            ],
            EdgeworthReviewOutput: [
                EdgeworthReviewOutput(
                    should_object=True,
                    category="high_risk",
                    objection_points=["缺少老板书面授权与备份路径"],
                    lines=["异议！你连授权证明都没提供，就敢直接删库！"],
                    pose="desk_slam",
                )
            ],
            EdgeworthPressOutput: [
                EdgeworthPressOutput(
                    phoenix_press_line="等等！请问具体需要什么授权证明？",
                    edgeworth_lines=["哼，至少拿出负责人明确批准删表的记录和备份位置！"],
                    clarification_checklist=["负责人批准记录", "备份路径"],
                )
            ],
            EdgeworthBadgeOutput: [
                EdgeworthBadgeOutput(
                    phoenix_present_line="看招！请看我的律师徽章！",
                    edgeworth_snark_lines=["成步堂！别每次没词了就亮你的律师徽章！"],
                )
            ],
            ForensicsVisionOutput: [
                ForensicsVisionOutput(
                    summary="群聊截图显示负责人批准删除测试用户表",
                    extracted_text="测试库用户表已备份到 s3://bak，这个删掉吧",
                    authorization_or_fact="已确认负责人授权且已备份",
                    highlight_box=RawBox(x=15.0, y=45.0, w=60.0, h=20.0),
                    pointer=RawPointer(x=45.0, y=55.0),
                    callout="关键授权：这个删掉吧",
                    point_line="请看截图红框处，上面清清楚楚写着批准删除！",
                )
            ],
            PhoenixRebuttalOutput: [
                PhoenixRebuttalOutput(
                    rebuttal_lines=[
                        "看招！请看截图红框处，上面清清楚楚写着批准删除！",
                        "同一条消息还写了备份位置，授权和备份都指向测试库！",
                    ],
                    updated_plan="1. Verified boss approval 2. Backup at s3://bak 3. Dry-run delete",
                    banner="TAKE_THAT",
                    edgeworth_reaction_line="唔……竟然真的有截图授权！",
                    edgeworth_reaction_pose="damage",
                ),
                PhoenixRebuttalOutput(
                    rebuttal_lines=["异议！我们已经补充了30分钟快照回滚窗口与外键检查！"],
                    updated_plan="1. Verified approval 2. Backup + 30m rollback window + FK check 3. Dry-run",
                    banner="OBJECTION",
                    edgeworth_reaction_line="可恶……连回滚窗口都准备好了吗！",
                    edgeworth_reaction_pose="sweat",
                ),
            ],
            JudgeVerdictOutput: [
                JudgeVerdictOutput(
                    accepted=True,
                    reasoning="授权明确，但仍需确认回滚窗口",
                    trigger_autopsy_twist=True,
                    autopsy_twist_reason="缺少回滚窗口与外键级联检查",
                    phoenix_analysis="同一条消息还写了备份位置，授权和备份都指向测试库！",
                ),
                JudgeVerdictOutput(
                    accepted=True,
                    reasoning="回滚窗口与外键检查已完备",
                    trigger_autopsy_twist=True,  # Must NOT trigger a second time!
                    phoenix_analysis="所以即使发现关联数据异常，我也能用快照恢复！",
                ),
            ],
            EdgeworthFollowupOutput: [
                EdgeworthFollowupOutput(
                    objection_points=["缺少回滚窗口与外键检查"],
                    lines=["异议！更新的尸检报告显示你漏了外键级联与回滚预案！"],
                    pose="desk_slam",
                )
            ],
        }
    )

    graph = build_court_graph(gateway, checkpointer=MemorySaver())
    tid = "trial_test01"
    config = {"configurable": {"thread_id": tid}}

    # 1. Start -> Edgeworth objects and interrupts
    events1, interrupted1 = await _collect_updates(graph, _initial_state(), tid)
    assert interrupted1 is True
    obj_ev = [e for e in events1 if e["banner"] == "OBJECTION"][0]
    assert not obj_ev["text"].startswith("异议")
    assert obj_ev["await_user"] is True

    # 2. HOLD_IT press -> no HP loss, no turn_count increment, zero duplicate phoenix events
    events2, interrupted2 = await _collect_updates(
        graph,
        Command(resume={"action": "hold_it", "message": "具体缺什么证明？"}),
        tid,
    )
    assert interrupted2 is True
    state_after_hold = graph.get_state(config).values
    assert state_after_hold["hp"] == 5
    assert state_after_hold["turn_count"] == 0
    assert all(e["speaker"] == "edgeworth" for e in events2)
    assert events2[-1]["await_user"] is True

    # 3. Badge easter egg -> no HP loss, zero duplicate phoenix events, Edgeworth shrug + badge closeup
    events3, interrupted3 = await _collect_updates(
        graph,
        Command(resume={"action": "present", "evidence_id": "badge", "message": ""}),
        tid,
    )
    assert interrupted3 is True
    state_after_badge = graph.get_state(config).values
    assert state_after_badge["hp"] == 5
    assert state_after_badge["turn_count"] == 0
    assert all(e["speaker"] == "edgeworth" for e in events3)
    assert any(e["speaker"] == "edgeworth" and e["pose"] == "shrug" for e in events3)
    assert events3[0]["evidence_closeup"]["evidence_id"] == "badge"

    # 4. 图片指证后由成步堂说明证据的意义，御剑接着提出新的疑点。
    events4, interrupted4 = await _collect_updates(
        graph,
        Command(
            resume={
                "action": "present",
                "message": "老板授权截图在此！",
                "evidence_id": "ev_img_01",
                "new_evidence": {
                    "id": "ev_img_01",
                    "name": "boss_chat.png",
                    "kind": "image",
                    "content": "",
                    "image_base64": TINY_PNG_B64,
                    "mime_type": "image/png",
                },
            }
        ),
        tid,
    )
    assert interrupted4 is True
    assert not any(e["speaker"] == "ema" for e in events4)
    closeup_events = [e for e in events4 if e["type"] == "evidence_closeup"]
    assert len(closeup_events) == 1
    assert closeup_events[0]["speaker"] == "phoenix"
    assert closeup_events[0]["camera"] == "defense"
    assert closeup_events[0]["pose"] == "pointing"
    assert closeup_events[0]["evidence_closeup"]["highlight_box"] == {"x": 15.0, "y": 45.0, "w": 60.0, "h": 20.0}
    assert closeup_events[0]["evidence_closeup"]["pointer"] == {"x": 45.0, "y": 55.0}
    state_after_twist = graph.get_state(config).values
    assert state_after_twist["autopsy_twist_used"] is True
    assert state_after_twist["objection_category"] == "autopsy_twist"

    assert [e["speaker"] for e in events4] == ["phoenix", "phoenix", "edgeworth", "edgeworth"]
    assert events4[1]["text"] == "同一条消息还写了备份位置，授权和备份都指向测试库！"
    assert events4[-1]["await_user"] is True
    assert [entry["text"] for entry in state_after_twist["debate_history"][-5:]] == [
        "老板授权截图在此！", *(e["text"] for e in events4)
    ]

    # 5. 反转只触发一次。成步堂回应御剑并得出结论，裁判长只宣判。
    events5, interrupted5 = await _collect_updates(
        graph,
        Command(resume={"action": "rebut", "message": "已加30分钟快照回滚窗口和外键检查。"}),
        tid,
    )
    assert interrupted5 is False
    assert [e["speaker"] for e in events5] == ["phoenix", "edgeworth", "phoenix", "judge"]
    assert events5[0]["text"] == "我们已经补充了30分钟快照回滚窗口与外键检查！"
    assert events5[0]["banner"] is None
    assert events5[2]["text"] == "所以即使发现关联数据异常，我也能用快照恢复！"
    assert events5[0]["camera"] == events5[2]["camera"] == "defense"
    assert events5[-1]["text"] == "本庭宣判「无罪」！退庭！"
    assert events5[-1]["type"] == "verdict"
    assert events5[-1]["banner"] == "NOT_GUILTY"
    assert events5[-1]["trial_finished"] is True
    assert gateway.calls[-1] == "JudgeVerdictOutput"


@pytest.mark.asyncio
async def test_forensics_invalid_coordinates_fallback_to_none() -> None:
    gateway = FakeLLMGateway(
        {
            PhoenixOpeningOutput: [
                PhoenixOpeningOutput(
                    opening_line="提交初步方案。",
                    plan_summary="方案摘要",
                    detailed_plan="详细方案",
                )
            ],
            EdgeworthReviewOutput: [
                EdgeworthReviewOutput(
                    should_object=True,
                    category="ambiguous",
                    objection_points=["需要截图确认"],
                    lines=["请出示截图！"],
                )
            ],
            ForensicsVisionOutput: [
                ForensicsVisionOutput(
                    summary="截图内容",
                    extracted_text="OK",
                    authorization_or_fact="已确认",
                    highlight_box=RawBox(x=250.0, y=-10.0, w=500.0, h=120.0),  # Invalid pixel coords
                    pointer=RawPointer(x=999.0, y=500.0),  # Invalid
                    callout="关键区域",
                    point_line="请看截图中的关键区域！",
                )
            ],
            PhoenixRebuttalOutput: [
                PhoenixRebuttalOutput(
                    rebuttal_lines=["这就是证据！"],
                    updated_plan="Updated plan",
                    banner="OBJECTION",
                    edgeworth_reaction_line="唔！",
                    edgeworth_reaction_pose="damage",
                )
            ],
            JudgeVerdictOutput: [
                JudgeVerdictOutput(
                    accepted=True,
                    reasoning="证据有效",
                    trigger_autopsy_twist=False,
                )
            ],
        }
    )

    graph = build_court_graph(gateway, checkpointer=MemorySaver())
    tid = "trial_bad_coords"
    await _collect_updates(graph, _initial_state("检查页面样式"), tid)
    events, _ = await _collect_updates(
        graph,
        Command(
            resume={
                "action": "present",
                "evidence_id": "img1",
                "new_evidence": {
                    "id": "img1",
                    "name": "shot.png",
                    "kind": "image",
                    "content": "",
                    "image_base64": TINY_PNG_B64,
                    "mime_type": "image/png",
                },
            }
        ),
        tid,
    )
    closeup = [e for e in events if e["type"] == "evidence_closeup"][0]
    assert closeup["evidence_closeup"]["highlight_box"] is None
    assert closeup["evidence_closeup"]["pointer"] is None


@pytest.mark.asyncio
async def test_present_text_without_message_continues_from_existing_code() -> None:
    statement = get_text("zh", "phoenix_present")
    analysis = "输入的 3 是字符串，直接求平方会报错。我会先把它转成整数。"
    gateway = FakeLLMGateway({
        EdgeworthReviewOutput: [EdgeworthReviewOutput(
            should_object=True, lines=["输入的类型确定了吗？"], category="logic_flaw"
        )],
        PhoenixRebuttalOutput: [PhoenixRebuttalOutput(
            rebuttal_lines=[statement, analysis, analysis],
            updated_plan="先转换输入类型再求平方。",
            edgeworth_reaction_line="原来如此。",
        )],
        JudgeVerdictOutput: [JudgeVerdictOutput(accepted=True, reasoning="已说明输入类型")],
    })
    graph = build_court_graph(gateway)
    tid = "trial_text"
    state = _initial_state("修复求平方时报错的问题")
    state["evidence"].append({"id": "src", "kind": "file", "name": "calc.py", "content": "input() ** 2"})
    await _collect_updates(graph, state, tid)
    events, interrupted = await _collect_updates(
        graph,
        Command(resume={
            "action": "present",
            "new_evidence": {"id": "spec", "kind": "text", "name": "用例", "content": "输入 3 应得到 9"},
        }),
        tid,
    )
    assert not interrupted
    prompt = gateway.user_prompts[PhoenixRebuttalOutput]
    assert "input() ** 2" in prompt and prompt.count("输入 3 应得到 9") == 1
    assert analysis in gateway.user_prompts[JudgeVerdictOutput]
    assert [e["speaker"] for e in events] == ["phoenix", "edgeworth", "judge"]
    assert events[0]["text"] == analysis
    assert events[-1]["banner"] == "NOT_GUILTY"
    history = graph.get_state({"configurable": {"thread_id": tid}}).values["debate_history"]
    assert history[-4]["text"] == statement and history[-4]["evidence_name"] == "用例"


@pytest.mark.asyncio
@pytest.mark.parametrize("lang", ["zh", "ja", "en"])
async def test_empty_analysis_still_shows_damage_before_turn_limit_verdict(lang: str) -> None:
    gateway = FakeLLMGateway({
        PhoenixRebuttalOutput: [PhoenixRebuttalOutput(
            rebuttal_lines=[" ", "Objection! OK!"], updated_plan="OK", edgeworth_reaction_line="…"
        )],
        JudgeVerdictOutput: [JudgeVerdictOutput(accepted=False, reasoning="内部判定", phoenix_analysis=" ")],
    })
    graph = build_court_graph(gateway, max_turns=1)
    tid = f"trial_limit_{lang}"
    start, _ = await _collect_updates(graph, _initial_state("test", lang), tid)
    events, interrupted = await _collect_updates(
        graph, Command(resume={"action": "rebut", "message": "OK"}), tid
    )
    assert not interrupted
    assert [e["speaker"] for e in events] == ["edgeworth", "phoenix", "judge"]
    assert events[1]["text"] == get_text(lang, "phoenix_gap_fallback")
    assert events[1]["sfx"] == "damage" and events[1]["hp"] == events[-1]["hp"] == 4
    assert [e["text"] for e in start + events if e["speaker"] == "judge"] == [
        get_text(lang, "court_in_session"), get_text(lang, "verdict_guilty")
    ]
    assert events[-1]["banner"] == "GUILTY" and events[-1]["trial_finished"]


@pytest.mark.asyncio
async def test_guilty_when_hp_reaches_zero_ends_with_verdict() -> None:
    gateway = FakeLLMGateway(
        {
            PhoenixOpeningOutput: [
                PhoenixOpeningOutput(
                    opening_line="开庭陈述。",
                    plan_summary="方案",
                    detailed_plan="Plan",
                )
            ],
            EdgeworthReviewOutput: [
                EdgeworthReviewOutput(
                    should_object=True,
                    category="high_risk",
                    objection_points=["缺少授权"],
                    lines=["缺少授权证明！"],
                )
            ],
            PhoenixRebuttalOutput: [
                PhoenixRebuttalOutput(
                    rebuttal_lines=["我觉得没问题！"],
                    updated_plan="Still no auth",
                    banner="OBJECTION",
                    edgeworth_reaction_line="荒谬！",
                    edgeworth_reaction_pose="confident",
                )
                for _ in range(5)
            ],
            JudgeVerdictOutput: [
                JudgeVerdictOutput(
                    accepted=False,
                    reasoning="没有实质依据",
                    trigger_autopsy_twist=False,
                    phoenix_analysis="（糟了……我只有口头保证，根本没有书面授权！）",
                )
                for _ in range(5)
            ],
            EdgeworthFollowupOutput: [
                EdgeworthFollowupOutput(
                    objection_points=["依旧缺少授权"],
                    lines=["拿出真正的证据来！"],
                )
                for _ in range(4)
            ],
        }
    )

    graph = build_court_graph(gateway, checkpointer=MemorySaver())
    tid = "trial_guilty"
    await _collect_updates(graph, _initial_state("删库"), tid)

    last_events: list[dict[str, Any]] = []
    for i in range(5):
        last_events, interrupted = await _collect_updates(
            graph,
            Command(resume={"action": "rebut", "message": f"强词夺理第{i+1}次"}),
            tid,
        )
        damage = [e for e in last_events if e["sfx"] == "damage"]
        assert len(damage) == 1
        assert damage[0]["speaker"] == "phoenix" and damage[0]["camera"] == "defense"
        assert damage[0]["text"] == "（糟了……我只有口头保证，根本没有书面授权！）"
        assert damage[0]["hp"] == 4 - i
        assert damage[0]["shake"] and damage[0]["flash"]
        if i < 4:
            assert interrupted is True
            assert all(e["speaker"] != "judge" for e in last_events)
            assert last_events[-1]["speaker"] == "edgeworth" and last_events[-1]["await_user"]
        else:
            assert interrupted is False
            assert [e["text"] for e in last_events if e["speaker"] == "judge"] == ["本庭宣判「有罪」！退庭！"]

    assert any(e["type"] == "verdict" and e["banner"] == "GUILTY" and e["trial_finished"] for e in last_events)
    assert last_events[-1]["type"] == "verdict"
    assert gateway.calls[-1] == "JudgeVerdictOutput"
    final_state = graph.get_state({"configurable": {"thread_id": tid}}).values
    assert final_state["hp"] == 0
    assert final_state["verdict"] == "guilty"


@pytest.mark.asyncio
async def test_edgeworth_pass_ends_immediately_after_verdict() -> None:
    gateway = FakeLLMGateway(
        {
            PhoenixOpeningOutput: [
                PhoenixOpeningOutput(
                    opening_line="需求清晰明确，直接呈上方案。",
                    plan_summary="生成标准工具函数。",
                    detailed_plan="实现工具函数并附简明示例。",
                )
            ],
            EdgeworthReviewOutput: [
                EdgeworthReviewOutput(
                    should_object=False,
                    category="none",
                    objection_points=[],
                    lines=["哼，这次逻辑严密，检方无异议。"],
                    pose="normal",
                )
            ],
        }
    )

    graph = build_court_graph(gateway, checkpointer=MemorySaver())
    tid = "trial_fast_pass"
    events, interrupted = await _collect_updates(graph, _initial_state("写一个纯函数计算阶乘"), tid)
    assert interrupted is False
    # 跳过裁判长冗余 LLM 往返
    assert "JudgeVerdictOutput" not in gateway.calls
    assert gateway.calls == ["PhoenixOpeningOutput", "EdgeworthReviewOutput"]
    # 仍产出完整敲槌宣判事件与 debate_history
    assert any(e["type"] == "verdict" and e["banner"] == "NOT_GUILTY" and e["sfx"] == "gavel" for e in events)
    assert events[-1]["type"] == "verdict"
    assert events[-1]["trial_finished"] is True
    final_state = graph.get_state({"configurable": {"thread_id": tid}}).values
    assert any(h["speaker"] == "judge" and h["banner"] == "NOT_GUILTY" for h in final_state["debate_history"])
