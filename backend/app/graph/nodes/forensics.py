from __future__ import annotations

from typing import Any, Callable, Optional

from app.constants import COORD_MAX, COORD_MIN, COORD_SUM_TOLERANCE, COURT_NODE_MAX_TOKENS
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


def make_forensics_node(gateway: LLMGateway) -> Callable[[CourtState], Any]:
    """创建图片证物视觉分析节点（调用视觉模型定位关键区域并推送小手指特写事件）。"""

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
            max_tokens=COURT_NODE_MAX_TOKENS,
            ui_lang=ui_lang,
            fallback_factory=lambda: ForensicsVisionOutput(
                point_line=t(ui_lang, "forensics_point_line_fallback", name=ev_name),
                summary=t(ui_lang, "forensics_summary_fallback", name=ev_name),
                extracted_text=user_msg or ev_name,
                authorization_or_fact=user_msg or t(ui_lang, "forensics_fact_fallback"),
                highlight_box=None,
                pointer=None,
                callout=ev_name,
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

        point_text = (output.point_line or "").strip() or output.authorization_or_fact
        events = [
            make_event(
                type="evidence_closeup",
                speaker="phoenix",
                camera="defense",
                pose="pointing",
                sfx="evidence_shoop",
                bgm="keep",
                hp=hp,
                text=point_text,
                evidence_closeup=closeup,
                fallback_text=t(ui_lang, "forensics_point_line_fallback", name=ev_name),
            ),
        ]
        history = [
            make_history_entry(
                speaker="phoenix",
                text=point_text,
                pose="pointing",
                evidence_name=ev_name,
            ),
        ]

        return {
            "latest_forensics": report,
            "events": events,
            "debate_history": history,
        }

    return forensics_node
