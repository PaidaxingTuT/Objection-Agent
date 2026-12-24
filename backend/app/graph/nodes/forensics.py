from __future__ import annotations

from typing import Any, Callable, Optional

from app.constants import COORD_MAX, COORD_MIN, COORD_SUM_TOLERANCE
from app.graph.nodes.common import (
    find_evidence_by_id,
    make_event,
    make_history_entry,
    t,
)
from app.graph.state import CourtState, ForensicsReport
from app.llm.gateway import LLMGateway
from app.prompts.courtroom import build_forensics_prompts
from app.schemas.agent_outputs import ForensicsVisionOutput, RawBox, RawPointer
from app.schemas.events import EvidenceCloseup, HighlightBox, PointerPoint
from app.tools.evidence_utils import normalize_data_url


def _validate_highlight_box(raw: Optional[RawBox]) -> Optional[HighlightBox]:
    """校验并规整 0~100 百分比高亮框坐标；越界则返回 None 交由前端居中降级。"""
    if raw is None:
        return None
    if (
        COORD_MIN <= raw.x <= COORD_MAX
        and COORD_MIN <= raw.y <= COORD_MAX
        and COORD_MIN < raw.w <= COORD_MAX
        and COORD_MIN < raw.h <= COORD_MAX
        and raw.x + raw.w <= COORD_SUM_TOLERANCE
        and raw.y + raw.h <= COORD_SUM_TOLERANCE
    ):
        w = min(raw.w, COORD_MAX - raw.x)
        h = min(raw.h, COORD_MAX - raw.y)
        if w > COORD_MIN and h > COORD_MIN:
            return HighlightBox(
                x=round(raw.x, 2),
                y=round(raw.y, 2),
                w=round(w, 2),
                h=round(h, 2),
            )
    return None


def _validate_pointer(
    raw: Optional[RawPointer],
    box: Optional[HighlightBox],
) -> Optional[PointerPoint]:
    """校验小手指落点坐标；越界时若存在合法高亮框则取其中心点，否则返回 None。"""
    if raw is not None and COORD_MIN <= raw.x <= COORD_MAX and COORD_MIN <= raw.y <= COORD_MAX:
        return PointerPoint(x=round(raw.x, 2), y=round(raw.y, 2))
    if box is not None:
        return PointerPoint(
            x=round(min(COORD_MAX, max(COORD_MIN, box.x + box.w / 2.0)), 2),
            y=round(min(COORD_MAX, max(COORD_MIN, box.y + box.h / 2.0)), 2),
        )
    return None


def present_image(state: CourtState) -> dict[str, Any]:
    """图片在提交时已确定，先出示再等视觉模型生成鉴证台词。"""
    action = state.get("user_action") or {}
    item = find_evidence_by_id(state["evidence"], action.get("evidence_id"))
    if not item or not item.get("image_base64"):
        return {}
    fallback = t(state["ui_lang"], "phoenix_present_image")
    event = make_event(
        speaker="phoenix",
        camera="defense",
        pose="pointing",
        banner="TAKE_THAT",
        sfx="take_that",
        shake=True,
        flash=True,
        hp=state["hp"],
        text=(action.get("message") or "").strip() or fallback,
        fallback_text=fallback,
    )
    return {
        "events": [event],
        "debate_history": [
            make_history_entry(
                speaker="phoenix", text=event["text"], pose="pointing", banner="TAKE_THAT",
                evidence_name=item.get("name"),
            )
        ],
    }


def make_forensics_node(gateway: LLMGateway) -> Callable[[CourtState], Any]:
    """创建宝月茜科学鉴证节点（调用视觉模型分析图片证物并推送舞台特写事件）。"""

    async def forensics_node(state: CourtState) -> dict[str, Any]:
        ui_lang = state["ui_lang"]
        hp = state["hp"]
        evidence = state.get("evidence", [])
        user_action = state.get("user_action") or {}
        user_msg = (user_action.get("message") or "").strip()
        current_objection = state.get("current_objection") or ""

        target_ev = find_evidence_by_id(evidence, user_action.get("evidence_id"))
        if not target_ev or target_ev.get("kind") != "image" or not target_ev.get("image_base64"):
            return {"latest_forensics": None}

        image_url = normalize_data_url(
            target_ev["image_base64"],
            target_ev.get("mime_type"),
        )
        ev_name = target_ev.get("name", "")

        system_prompt, user_text = build_forensics_prompts(
            ui_lang=ui_lang,
            current_objection=current_objection,
            ev_name=ev_name,
            user_msg=user_msg,
        )

        output = await gateway.vision_structured_completion(
            system_prompt=system_prompt,
            user_text=user_text,
            image_data_url=image_url,
            response_model=ForensicsVisionOutput,
            temperature=0.2,
            ui_lang=ui_lang,
            fallback_factory=lambda: ForensicsVisionOutput(
                summary=t(ui_lang, "forensics_summary_fallback", name=ev_name),
                extracted_text=user_msg or ev_name,
                authorization_or_fact=user_msg or t(ui_lang, "forensics_fact_fallback"),
                highlight_box=None,
                pointer=None,
                callout=ev_name,
                ema_line=t(ui_lang, "forensics_ema_line_fallback", name=ev_name),
            ),
        )

        valid_box = _validate_highlight_box(output.highlight_box)
        valid_pointer = _validate_pointer(output.pointer, valid_box)

        report: ForensicsReport = {
            "evidence_id": target_ev["id"],
            "summary": output.summary,
            "extracted_text": output.extracted_text,
            "authorization_or_fact": output.authorization_or_fact,
            "highlight_box": valid_box.model_dump() if valid_box else None,
            "pointer": valid_pointer.model_dump() if valid_pointer else None,
            "callout": output.callout or ev_name,
        }

        closeup = EvidenceCloseup(
            evidence_id=target_ev["id"],
            title=ev_name,
            image_url=image_url,
            highlight_box=valid_box,
            pointer=valid_pointer,
            callout=report["callout"],
        )

        events = [
            make_event(
                speaker="ema",
                camera="witness",
                pose="notes",
                sfx="realization",
                bgm="keep",
                hp=hp,
                text=output.ema_line,
            ),
            make_event(
                type="evidence_closeup",
                speaker="ema",
                camera="witness",
                pose="confident",
                sfx="evidence_shoop",
                bgm="keep",
                hp=hp,
                text=output.authorization_or_fact,
                evidence_closeup=closeup,
            ),
        ]
        history = [
            make_history_entry(speaker="ema", text=output.ema_line, pose="notes"),
            make_history_entry(
                speaker="ema",
                text=output.authorization_or_fact,
                pose="confident",
                evidence_name=ev_name,
            ),
        ]

        return {
            "latest_forensics": report,
            "events": events,
            "debate_history": history,
        }

    return forensics_node
