from __future__ import annotations

from typing import Any, Callable

from app.constants import (
    PLAN_FALLBACK_PREVIEW_CHARS,
    REBUTTAL_EVIDENCE_SNIPPET_CHARS,
    TASK_FALLBACK_PREVIEW_CHARS,
)
from app.graph.nodes.common import (
    build_dialogue_sequence,
    find_evidence_by_id,
    format_evidence_for_prompt,
    make_event,
    make_history_entry,
    t,
)
from app.graph.state import CourtState
from app.llm.gateway import LLMGateway
from app.prompts.courtroom import (
    build_phoenix_opening_prompts,
    build_phoenix_rebuttal_prompts,
)
from app.schemas.agent_outputs import PhoenixOpeningOutput, PhoenixRebuttalOutput


def open_court(state: CourtState) -> dict[str, Any]:
    """先发布固定开庭词，敲槌和玩家阅读期间即可并行生成辩护陈述。"""
    text = t(state["ui_lang"], "court_in_session")
    return {
        "events": [
            make_event(
                speaker="judge", camera="judge", sfx="gavel", bgm="trial", hp=state["hp"], text=text
            )
        ],
        "debate_history": [make_history_entry(speaker="judge", text=text)],
    }


def make_phoenix_node(gateway: LLMGateway) -> Callable[[CourtState], Any]:
    """创建成步堂龙一节点（首回合立项方案 / 用户反驳后的呈堂反击）。"""

    async def phoenix_node(state: CourtState) -> dict[str, Any]:
        ui_lang = state["ui_lang"]
        hp = state["hp"]
        task = state["task"]
        evidence = state.get("evidence", [])
        user_action = state.get("user_action")

        # 分支 A：首回合开庭陈述与初步方案立项
        if user_action is None:
            system_prompt, user_prompt = build_phoenix_opening_prompts(
                ui_lang=ui_lang,
                task=task,
                evidence_text=format_evidence_for_prompt(evidence),
            )
            output = await gateway.structured_completion(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_model=PhoenixOpeningOutput,
                temperature=0.4,
                ui_lang=ui_lang,
                fallback_factory=lambda: PhoenixOpeningOutput(
                    opening_line=t(
                        ui_lang,
                        "phoenix_opening_fallback",
                        task_preview=task[:TASK_FALLBACK_PREVIEW_CHARS],
                    ),
                    plan_summary=task[:PLAN_FALLBACK_PREVIEW_CHARS],
                    detailed_plan=t(ui_lang, "phoenix_plan_fallback", task=task),
                    pose="confident",
                ),
            )

            events = [
                make_event(
                    speaker="phoenix",
                    camera="defense",
                    pose=output.pose,
                    bgm="keep",
                    hp=hp,
                    text=output.opening_line,
                ),
                make_event(
                    speaker="phoenix",
                    camera="defense",
                    pose="document",
                    bgm="keep",
                    hp=hp,
                    text=output.plan_summary,
                ),
            ]
            history = [
                make_history_entry(speaker="phoenix", text=output.opening_line, pose=output.pose),
                make_history_entry(speaker="phoenix", text=output.plan_summary, pose="document"),
            ]
            return {
                "plan": output.detailed_plan,
                "events": events,
                "debate_history": history,
            }

        # 分支 B：用户反驳或出示证物后的呈堂反击
        action = user_action.get("action", "rebut")
        user_msg = (user_action.get("message") or "").strip()
        presented_ev = find_evidence_by_id(evidence, user_action.get("evidence_id"))
        latest_forensics = state.get("latest_forensics")
        presented_is_image = bool(presented_ev and presented_ev.get("kind") == "image")

        forensics_block = ""
        if latest_forensics:
            forensics_block = (
                f"\n宝月茜科学鉴证报告：\n"
                f"- 画面概要：{latest_forensics.get('summary')}\n"
                f"- 提取文字：{latest_forensics.get('extracted_text')}\n"
                f"- 核心事实/授权结论：{latest_forensics.get('authorization_or_fact')}\n"
            )

        presented_block = ""
        if presented_ev:
            ev_snippet = (presented_ev.get("content") or "")[:REBUTTAL_EVIDENCE_SNIPPET_CHARS]
            presented_block = (
                f"\n本次出示证物：[{presented_ev.get('kind')}] {presented_ev.get('name')}"
                f"（编号={presented_ev.get('id')}）\n正文内容：{ev_snippet}\n"
            )

        system_prompt, user_prompt = build_phoenix_rebuttal_prompts(
            ui_lang=ui_lang,
            task=task,
            current_plan=state.get("plan", ""),
            current_objection=state.get("current_objection") or "",
            action=action,
            user_msg=user_msg,
            presented_block=presented_block,
            forensics_block=forensics_block,
        )

        update_prefix = t(ui_lang, "phoenix_plan_update_prefix")
        output = await gateway.structured_completion(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            response_model=PhoenixRebuttalOutput,
            temperature=0.4,
            ui_lang=ui_lang,
            fallback_factory=lambda: PhoenixRebuttalOutput(
                rebuttal_lines=[user_msg or t(ui_lang, "phoenix_rebuttal_fallback")],
                updated_plan=f"{state.get('plan', '')}\n\n{update_prefix} {user_msg}",
                banner="TAKE_THAT" if action == "present" else "OBJECTION",
                edgeworth_reaction_line=t(ui_lang, "edgeworth_reaction_fallback"),
                edgeworth_reaction_pose="damage",
            ),
        )

        # 若宝月茜鉴证前已由成步堂喊过「看招！」，避免连续两次重复弹出 TAKE_THAT
        if presented_is_image:
            first_banner = "OBJECTION" if output.banner == "OBJECTION" else None
        elif action == "present":
            first_banner = "TAKE_THAT"
        else:
            first_banner = output.banner or "OBJECTION"

        first_sfx = (
            "take_that"
            if first_banner == "TAKE_THAT"
            else ("objection" if first_banner == "OBJECTION" else None)
        )
        first_bgm = "pursuit" if (presented_is_image or action == "present") else "objection"

        events, history = build_dialogue_sequence(
            output.rebuttal_lines,
            speaker="phoenix",
            camera="defense",
            hp=hp,
            first_pose="pointing",
            rest_pose="confident",
            first_banner=first_banner,
            first_sfx=first_sfx,
            first_bgm=first_bgm,
            first_shake=bool(first_banner),
            first_flash=bool(first_banner),
            evidence_name=presented_ev.get("name") if presented_ev else None,
        )

        # 紧接御剑受击/震惊反应镜头，增强控辩交锋节奏
        reaction_sfx = "shock" if output.edgeworth_reaction_pose in ("damage", "surprised") else None
        events.append(
            make_event(
                speaker="edgeworth",
                camera="prosecution",
                pose=output.edgeworth_reaction_pose,
                sfx=reaction_sfx,
                bgm="keep",
                shake=output.edgeworth_reaction_pose == "damage",
                hp=hp,
                text=output.edgeworth_reaction_line,
            )
        )
        history.append(
            make_history_entry(
                speaker="edgeworth",
                text=output.edgeworth_reaction_line,
                pose=output.edgeworth_reaction_pose,
            )
        )

        return {
            "plan": output.updated_plan,
            "events": events,
            "debate_history": history,
        }

    return phoenix_node
