from __future__ import annotations

from typing import Any, Callable

from app.constants import COURT_NODE_MAX_TOKENS, DEFAULT_MAX_TURNS
from app.graph.nodes.common import (
    build_dialogue_sequence,
    current_exchange,
    format_evidence_for_prompt,
    make_event,
    make_history_entry,
    new_phoenix_lines,
    t,
)
from app.graph.state import CourtState
from app.llm.gateway import LLMGateway
from app.prompts.courtroom import build_judge_prompts
from app.schemas.agent_outputs import JudgeVerdictOutput
from app.schemas.events import Banner, Pose, UiLang


def _verdict_event(ui_lang: UiLang, hp: int, *, guilty: bool, pose: Pose) -> dict[str, Any]:
    """裁判长的结案台词只取固定文案，避免把内部判定理由带上法庭。"""
    banner: Banner = "GUILTY" if guilty else "NOT_GUILTY"
    return make_event(
        type="verdict",
        speaker="judge",
        camera="judge",
        pose=pose,
        banner=banner,
        sfx="guilty" if guilty else "gavel",
        bgm="silence" if guilty else "victory",
        shake=guilty,
        trial_finished=True,
        hp=hp,
        text=t(ui_lang, "verdict_guilty" if guilty else "verdict_not_guilty"),
    )


def make_judge_node(
    gateway: LLMGateway,
    max_turns: int = DEFAULT_MAX_TURNS,
) -> Callable[[CourtState], Any]:
    """后台判定反驳、扣血和反转，只有结案时才让裁判长出声。"""

    async def judge_node(state: CourtState) -> dict[str, Any]:
        ui_lang = state["ui_lang"]
        hp = state["hp"]
        turn_count = state.get("turn_count", 0)
        fast_pass = state.get("edgeworth_passed") or (
            not state.get("current_objection") and state.get("user_action") is None
        )
        events, history = [], []
        guilty = False

        if not fast_pass:
            turn_count += 1
            can_trigger_twist = (
                not state.get("autopsy_twist_used", False)
                and turn_count == 1
                and state.get("objection_category") in ("high_risk", "logic_flaw")
            )
            exchange = current_exchange(state)
            output = await _assess_rebuttal(gateway, state, exchange, can_trigger_twist)
            lines = new_phoenix_lines([output.phoenix_analysis], exchange)
            if not output.accepted:
                hp = max(0, hp - 1)
                guilty = hp == 0 or turn_count >= max_turns
                # 即使模型没生成有效心声，也要在辩护席播出一次扣血反馈。
                if not lines:
                    lines = [t(ui_lang, "phoenix_gap_fallback")]

            if lines:
                events, history = build_dialogue_sequence(
                    lines,
                    speaker="phoenix",
                    camera="defense",
                    hp=hp,
                    first_pose="confident" if output.accepted else "sweat",
                    first_sfx=None if output.accepted else "damage",
                    first_shake=not output.accepted,
                    first_flash=not output.accepted,
                )

            twist = output.accepted and can_trigger_twist and output.trigger_autopsy_twist
            if twist or (not output.accepted and not guilty):
                return {
                    "hp": hp,
                    "turn_count": turn_count,
                    "autopsy_twist_used": state.get("autopsy_twist_used", False) or twist,
                    "edgeworth_mode": "autopsy_twist" if twist else "followup",
                    "verdict": "pending",
                    "events": events,
                    "debate_history": history,
                }

        pose: Pose = "headshake" if guilty else "nodding" if fast_pass else "normal"
        verdict = _verdict_event(ui_lang, hp, guilty=guilty, pose=pose)
        events.append(verdict)
        history.append(
            make_history_entry(speaker="judge", text=verdict["text"], pose=pose, banner=verdict["banner"])
        )
        return {
            "hp": hp,
            "turn_count": turn_count,
            "verdict": "guilty" if guilty else "not_guilty",
            "events": events,
            "debate_history": history,
        }

    return judge_node


async def _assess_rebuttal(
    gateway: LLMGateway,
    state: CourtState,
    exchange: list[dict[str, Any]],
    can_trigger_twist: bool,
) -> JudgeVerdictOutput:
    """依据原始材料判定，给模型本轮对话以免成步堂重复先前的论证。"""
    ui_lang = state["ui_lang"]
    user_action = state.get("user_action") or {}
    user_msg = (user_action.get("message") or "").strip()
    latest_forensics = state.get("latest_forensics")
    forensics_block = ""
    if latest_forensics:
        forensics_block = (
            f"\n图片证物视觉分析报告：\n"
            f"- 画面概要：{latest_forensics.get('summary')}\n"
            f"- 提取文字：{latest_forensics.get('extracted_text')}\n"
            f"- 核心事实/授权结论：{latest_forensics.get('authorization_or_fact')}\n"
        )

    system_prompt, user_prompt = build_judge_prompts(
        ui_lang=ui_lang,
        task=state["task"],
        plan=state.get("plan", ""),
        objection_category=state.get("objection_category"),
        current_objection=state.get("current_objection") or "",
        action=str(user_action.get("action") or ""),
        user_msg=user_msg,
        evidence_text=format_evidence_for_prompt(state.get("evidence", [])),
        forensics_block=forensics_block,
        can_trigger_twist=can_trigger_twist,
        exchange_text="\n".join(f"{line['speaker']}：{line['text']}" for line in exchange),
    )
    return await gateway.structured_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        response_model=JudgeVerdictOutput,
        temperature=0.2,
        max_tokens=COURT_NODE_MAX_TOKENS,
        ui_lang=ui_lang,
        fallback_factory=lambda: JudgeVerdictOutput(
            accepted=bool(user_msg or latest_forensics),
            reasoning="",
        ),
    )
