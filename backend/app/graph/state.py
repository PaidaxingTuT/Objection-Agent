from __future__ import annotations

import operator
from typing import Annotated, Any, Literal, Optional, TypedDict

from app.schemas.events import UiLang


class EvidenceItem(TypedDict):
    id: str
    name: str
    kind: Literal["text", "file", "image", "badge"]
    content: str
    image_base64: Optional[str]
    mime_type: Optional[str]


class ForensicsReport(TypedDict):
    evidence_id: str
    summary: str
    extracted_text: str
    authorization_or_fact: str
    highlight_box: Optional[dict[str, float]]
    pointer: Optional[dict[str, float]]
    callout: str


class CourtState(TypedDict):
    thread_id: str
    ui_lang: UiLang
    task: str
    plan: str
    hp: int
    evidence: list[EvidenceItem]
    latest_forensics: Optional[ForensicsReport]
    debate_history: Annotated[list[dict[str, Any]], operator.add]
    current_objection: Optional[str]
    objection_category: Optional[Literal["ambiguous", "logic_flaw", "high_risk", "autopsy_twist"]]
    turn_count: int
    autopsy_twist_used: bool
    user_action: Optional[dict[str, Any]]
    edgeworth_mode: Literal["initial", "hold_it", "badge", "followup", "autopsy_twist"]
    edgeworth_passed: bool
    verdict: Literal["pending", "not_guilty", "guilty"]
    events: Annotated[list[dict[str, Any]], operator.add]
