from __future__ import annotations

from typing import Any, Callable

from app.constants import BADGE_EVIDENCE_ID, BADGE_IMAGE_URL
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
    build_edgeworth_autopsy_prompts,
    build_edgeworth_badge_prompts,
    build_edgeworth_followup_prompts,
    build_edgeworth_initial_prompts,
    build_edgeworth_press_prompts,
)
from app.schemas.agent_outputs import (
    EdgeworthBadgeOutput,
    EdgeworthFollowupOutput,
    EdgeworthPressOutput,
    EdgeworthReviewOutput,
)
from app.schemas.events import EvidenceCloseup


def make_edgeworth_node(gateway: LLMGateway) -> Callable[[CourtState], Any]:
    """创建御剑怜侍节点（严格初始拦截、威慑细说、律师徽章彩蛋、尸检报告反转与驳回追击）。"""

    async def edgeworth_node(state: CourtState) -> dict[str, Any]:
        ui_lang = state["ui_lang"]
        hp = state["hp"]
        task = state["task"]
        plan = state.get("plan", "")
        evidence = state.get("evidence", [])
        mode = state.get("edgeworth_mode", "initial")
        user_action = state.get("user_action") or {}
        current_objection = state.get("current_objection") or ""

        # 模式 2：「待った！」威慑追问（不扣血、不增加有效回合数，支持附带用户提问）
        if mode == "hold_it":
            user_press_msg = (user_action.get("message") or "").strip()
            system_prompt, user_prompt = build_edgeworth_press_prompts(
                ui_lang=ui_lang,
                task=task,
                current_objection=current_objection,
                user_press_msg=user_press_msg,
            )
            output = await gateway.structured_completion(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_model=EdgeworthPressOutput,
                temperature=0.4,
                ui_lang=ui_lang,
                fallback_factory=lambda: EdgeworthPressOutput(
                    phoenix_press_line=user_press_msg or t(ui_lang, "edgeworth_press_phoenix_fallback"),
                    edgeworth_lines=[
                        t(ui_lang, "edgeworth_press_line_fallback", objection=current_objection)
                    ],
                    clarification_checklist=[current_objection] if current_objection else [],
                ),
            )

            events: list[dict[str, Any]] = [
                make_event(
                    speaker="phoenix",
                    camera="defense",
                    pose="pointing",
                    banner="HOLD_IT",
                    sfx="hold_it",
                    bgm="keep",
                    flash=True,
                    hp=hp,
                    text=output.phoenix_press_line,
                    fallback_text=t(ui_lang, "edgeworth_press_phoenix_fallback"),
                )
            ]
            history = [
                make_history_entry(
                    speaker="phoenix",
                    text=output.phoenix_press_line,
                    pose="pointing",
                    banner="HOLD_IT",
                )
            ]
            ew_events, ew_history = build_dialogue_sequence(
                output.edgeworth_lines,
                speaker="edgeworth",
                camera="prosecution",
                hp=hp,
                first_pose="confident",
                rest_pose="normal",
                await_user_on_last=True,
            )
            events.extend(ew_events)
            history.extend(ew_history)
            return {"events": events, "debate_history": history}

        # 模式 3：出示「律师徽章」彩蛋（不扣血、不增加回合数，御剑摊手无语吐槽）
        if mode == "badge":
            user_badge_msg = (user_action.get("message") or "").strip()
            badge_ev = find_evidence_by_id(evidence, BADGE_EVIDENCE_ID)
            badge_name = (badge_ev or {}).get("name") or t(ui_lang, "badge_name")

            system_prompt, user_prompt = build_edgeworth_badge_prompts(
                ui_lang=ui_lang,
                current_objection=current_objection,
                user_badge_msg=user_badge_msg,
            )
            output = await gateway.structured_completion(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_model=EdgeworthBadgeOutput,
                temperature=0.6,
                ui_lang=ui_lang,
                fallback_factory=lambda: EdgeworthBadgeOutput(
                    phoenix_present_line=user_badge_msg or t(ui_lang, "edgeworth_badge_phoenix_fallback"),
                    edgeworth_snark_lines=[t(ui_lang, "edgeworth_badge_snark_fallback")],
                ),
            )

            badge_closeup = EvidenceCloseup(
                evidence_id=BADGE_EVIDENCE_ID,
                title=badge_name,
                image_url=BADGE_IMAGE_URL,
                highlight_box=None,
                pointer=None,
                callout=badge_name,
            )
            events = [
                make_event(
                    speaker="phoenix",
                    camera="defense",
                    pose="confident",
                    banner="TAKE_THAT",
                    sfx="evidence_shoop",
                    bgm="keep",
                    flash=True,
                    hp=hp,
                    text=output.phoenix_present_line,
                    evidence_closeup=badge_closeup,
                    fallback_text=t(ui_lang, "edgeworth_badge_phoenix_fallback"),
                )
            ]
            history = [
                make_history_entry(
                    speaker="phoenix",
                    text=output.phoenix_present_line,
                    pose="confident",
                    banner="TAKE_THAT",
                    evidence_name=badge_name,
                )
            ]
            ew_events, ew_history = build_dialogue_sequence(
                output.edgeworth_snark_lines,
                speaker="edgeworth",
                camera="prosecution",
                hp=hp,
                first_pose="shrug",
                rest_pose="shrug",
                await_user_on_last=True,
            )
            events.extend(ew_events)
            history.extend(ew_history)
            return {"events": events, "debate_history": history}

        # 模式 4：「更新的尸检报告」二段反转（单场庭审最多触发 1 次）
        if mode == "autopsy_twist":
            system_prompt, user_prompt = build_edgeworth_autopsy_prompts(
                ui_lang=ui_lang,
                task=task,
                plan=plan,
                current_objection=current_objection,
                evidence_text=format_evidence_for_prompt(evidence),
            )
            output = await gateway.structured_completion(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_model=EdgeworthFollowupOutput,
                temperature=0.45,
                ui_lang=ui_lang,
                fallback_factory=lambda: EdgeworthFollowupOutput(
                    objection_points=[t(ui_lang, "edgeworth_autopsy_point_fallback")],
                    lines=[t(ui_lang, "edgeworth_autopsy_line_fallback")],
                    pose="desk_slam",
                ),
            )
            new_objection = "; ".join(output.objection_points) if output.objection_points else output.lines[0]
            events, history = build_dialogue_sequence(
                output.lines,
                speaker="edgeworth",
                camera="prosecution",
                hp=hp,
                first_pose=output.pose,
                rest_pose="pointing",
                first_banner="OBJECTION",
                first_sfx="shock",
                first_bgm="press",
                first_shake=True,
                first_flash=True,
                await_user_on_last=True,
            )
            return {
                "current_objection": new_objection,
                "objection_category": "autopsy_twist",
                "autopsy_twist_used": True,
                "events": events,
                "debate_history": history,
            }

        # 模式 5：裁判长驳回扣血后的乘胜追击（HP > 0）
        if mode == "followup":
            system_prompt, user_prompt = build_edgeworth_followup_prompts(
                ui_lang=ui_lang,
                task=task,
                plan=plan,
                current_objection=current_objection,
                hp=hp,
            )
            output = await gateway.structured_completion(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_model=EdgeworthFollowupOutput,
                temperature=0.4,
                ui_lang=ui_lang,
                fallback_factory=lambda: EdgeworthFollowupOutput(
                    objection_points=[
                        current_objection or t(ui_lang, "edgeworth_followup_point_fallback")
                    ],
                    lines=[
                        t(ui_lang, "edgeworth_followup_line_fallback", objection=current_objection)
                    ],
                    pose="pointing",
                ),
            )
            updated_obj = "; ".join(output.objection_points) if output.objection_points else current_objection
            is_slam = output.pose == "desk_slam"
            events, history = build_dialogue_sequence(
                output.lines,
                speaker="edgeworth",
                camera="prosecution",
                hp=hp,
                first_pose=output.pose,
                rest_pose="confident",
                first_sfx="desk_slam" if is_slam else None,
                first_bgm="cross_exam",
                first_shake=is_slam,
                await_user_on_last=True,
            )
            return {
                "current_objection": updated_obj,
                "events": events,
                "debate_history": history,
            }

        # 模式 1：首次严格拦截审查
        system_prompt, user_prompt = build_edgeworth_initial_prompts(
            ui_lang=ui_lang,
            task=task,
            plan=plan,
            evidence_text=format_evidence_for_prompt(evidence),
        )
        output = await gateway.structured_completion(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            response_model=EdgeworthReviewOutput,
            temperature=0.35,
            ui_lang=ui_lang,
            fallback_factory=lambda: EdgeworthReviewOutput(
                should_object=True,
                category="ambiguous",
                objection_points=[t(ui_lang, "edgeworth_initial_point_fallback")],
                lines=[t(ui_lang, "edgeworth_initial_fallback")],
                pose="desk_slam",
            ),
        )

        if output.should_object:
            obj_text = "; ".join(output.objection_points) if output.objection_points else output.lines[0]
            cat = output.category if output.category != "none" else "ambiguous"
            first_sfx = "desk_slam" if output.pose == "desk_slam" else "objection"
            events, history = build_dialogue_sequence(
                output.lines,
                speaker="edgeworth",
                camera="prosecution",
                hp=hp,
                first_pose=output.pose,
                rest_pose="pointing",
                first_banner="OBJECTION",
                first_sfx=first_sfx,
                first_bgm="cross_exam",
                first_shake=True,
                first_flash=True,
                await_user_on_last=True,
            )
            return {
                "current_objection": obj_text,
                "objection_category": cat,
                "edgeworth_passed": False,
                "events": events,
                "debate_history": history,
            }

        events, history = build_dialogue_sequence(
            output.lines,
            speaker="edgeworth",
            camera="prosecution",
            hp=hp,
            first_pose="thinking",
            rest_pose="normal",
        )
        return {
            "current_objection": None,
            "objection_category": None,
            "edgeworth_passed": True,
            "events": events,
            "debate_history": history,
        }

    return edgeworth_node
