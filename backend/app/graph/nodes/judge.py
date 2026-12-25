from __future__ import annotations

from typing import Any, Callable

from app.constants import COURT_NODE_MAX_TOKENS, DEFAULT_MAX_TURNS
from app.graph.nodes.common import (
    build_dialogue_sequence,
    format_evidence_for_prompt,
    make_event,
    make_history_entry,
    t,
)
from app.graph.state import CourtState
from app.llm.gateway import LLMGateway
from app.prompts.courtroom import build_judge_prompts
from app.schemas.agent_outputs import JudgeVerdictOutput


def make_judge_node(
    gateway: LLMGateway,
    max_turns: int = DEFAULT_MAX_TURNS,
) -> Callable[[CourtState], Any]:
    """创建裁判长节点（客观评议、扣血判定、自然语义反转与无罪/有罪宣判）。"""

    async def judge_node(state: CourtState) -> dict[str, Any]:
        ui_lang = state["ui_lang"]
        hp = state["hp"]
        turn_count = state.get("turn_count", 0)

        # 快速通道：御剑首次审查无异议直通时跳过冗余 LLM 往返，直接敲槌宣判无罪
        if state.get("edgeworth_passed") or (
            not state.get("current_objection") and state.get("user_action") is None
        ):
            verdict_text = t(ui_lang, "edgeworth_pass_verdict")
            events = [
                make_event(
                    type="verdict",
                    speaker="judge",
                    camera="judge",
                    pose="nodding",
                    banner="NOT_GUILTY",
                    sfx="gavel",
                    bgm="victory",
                    trial_finished=True,
                    hp=hp,
                    text=verdict_text,
                )
            ]
            history = [
                make_history_entry(
                    speaker="judge",
                    text=verdict_text,
                    pose="nodding",
                    banner="NOT_GUILTY",
                )
            ]
            return {
                "verdict": "not_guilty",
                "events": events,
                "debate_history": history,
            }

        new_turn_count = turn_count + 1
        task = state["task"]
        plan = state.get("plan", "")
        current_objection = state.get("current_objection") or ""
        objection_category = state.get("objection_category")
        autopsy_twist_used = state.get("autopsy_twist_used", False)
        user_action = state.get("user_action") or {}
        latest_forensics = state.get("latest_forensics")
        evidence = state.get("evidence", [])

        forensics_block = ""
        if latest_forensics:
            forensics_block = (
                f"\n图片证物视觉分析报告：\n"
                f"- 画面概要：{latest_forensics.get('summary')}\n"
                f"- 提取文字：{latest_forensics.get('extracted_text')}\n"
                f"- 核心事实/授权结论：{latest_forensics.get('authorization_or_fact')}\n"
            )

        can_trigger_twist = (
            not autopsy_twist_used
            and new_turn_count == 1
            and objection_category in ("high_risk", "logic_flaw")
        )

        system_prompt, user_prompt = build_judge_prompts(
            ui_lang=ui_lang,
            task=task,
            plan=plan,
            objection_category=objection_category,
            current_objection=current_objection,
            action=str(user_action.get("action") or ""),
            user_msg=str(user_action.get("message") or ""),
            evidence_text=format_evidence_for_prompt(evidence),
            forensics_block=forensics_block,
            can_trigger_twist=can_trigger_twist,
        )

        output = await gateway.structured_completion(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            response_model=JudgeVerdictOutput,
            temperature=0.2,
            max_tokens=COURT_NODE_MAX_TOKENS,
            ui_lang=ui_lang,
            fallback_factory=lambda: JudgeVerdictOutput(
                accepted=bool((user_action.get("message") or "").strip() or latest_forensics),
                reasoning=t(ui_lang, "judge_reasoning_fallback"),
                trigger_autopsy_twist=False,
                judge_lines=[t(ui_lang, "judge_line_fallback")],
            ),
        )

        if output.accepted:
            # 语义自然判断是否触发「更新的尸检报告」反转（单场最多 1 次）
            if can_trigger_twist and output.trigger_autopsy_twist:
                events, history = build_dialogue_sequence(
                    output.judge_lines,
                    speaker="judge",
                    camera="judge",
                    hp=hp,
                    first_pose="surprised",
                )
                pause_line = t(ui_lang, "autopsy_judge_pause")
                events.append(
                    make_event(
                        speaker="judge",
                        camera="judge",
                        pose="thinking",
                        bgm="keep",
                        hp=hp,
                        text=pause_line,
                    )
                )
                history.append(make_history_entry(speaker="judge", text=pause_line, pose="thinking"))
                return {
                    "turn_count": new_turn_count,
                    "autopsy_twist_used": True,
                    "edgeworth_mode": "autopsy_twist",
                    "verdict": "pending",
                    "events": events,
                    "debate_history": history,
                }

            # 辩护成立 -> 宣判「无罪」并结案
            events, history = build_dialogue_sequence(
                output.judge_lines,
                speaker="judge",
                camera="judge",
                hp=hp,
                first_pose="nodding",
            )
            verdict_text = t(ui_lang, "verdict_not_guilty")
            events.append(
                make_event(
                    type="verdict",
                    speaker="judge",
                    camera="judge",
                    pose="normal",
                    banner="NOT_GUILTY",
                    sfx="gavel",
                    bgm="victory",
                    trial_finished=True,
                    hp=hp,
                    text=verdict_text,
                )
            )
            history.append(
                make_history_entry(
                    speaker="judge",
                    text=verdict_text,
                    pose="normal",
                    banner="NOT_GUILTY",
                )
            )
            return {
                "turn_count": new_turn_count,
                "verdict": "not_guilty",
                "events": events,
                "debate_history": history,
            }

        # 辩护不成立 -> 扣除 1 点血量
        new_hp = max(0, hp - 1)
        events, history = build_dialogue_sequence(
            output.judge_lines,
            speaker="judge",
            camera="judge",
            hp=new_hp,
            first_pose="warning",
            first_sfx="damage",
            first_shake=True,
            first_flash=True,
        )

        if new_hp <= 0 or new_turn_count >= max_turns:
            guilty_text = t(ui_lang, "verdict_guilty")
            events.append(
                make_event(
                    type="verdict",
                    speaker="judge",
                    camera="judge",
                    pose="headshake",
                    banner="GUILTY",
                    sfx="guilty",
                    bgm="silence",
                    shake=True,
                    hp=new_hp,
                    text=guilty_text,
                    trial_finished=True,
                )
            )
            history.append(
                make_history_entry(
                    speaker="judge",
                    text=guilty_text,
                    pose="headshake",
                    banner="GUILTY",
                )
            )
            return {
                "hp": new_hp,
                "turn_count": new_turn_count,
                "verdict": "guilty",
                "events": events,
                "debate_history": history,
            }

        # 血量未归零 -> 交回御剑乘胜追击
        return {
            "hp": new_hp,
            "turn_count": new_turn_count,
            "verdict": "pending",
            "edgeworth_mode": "followup",
            "events": events,
            "debate_history": history,
        }

    return judge_node
