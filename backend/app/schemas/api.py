from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

from app.constants import (
    DEFAULT_UI_LANG,
    MAX_EVIDENCE_ID_LENGTH,
    MAX_EVIDENCE_NAME_LENGTH,
    MAX_TASK_LENGTH,
)
from app.schemas.events import UiLang


class EvidenceInput(BaseModel):
    id: str = Field(..., min_length=1, max_length=MAX_EVIDENCE_ID_LENGTH)
    name: str = Field(..., min_length=1, max_length=MAX_EVIDENCE_NAME_LENGTH)
    kind: Literal["text", "file", "image", "badge"] = "text"
    content: str = ""
    image_base64: Optional[str] = None
    mime_type: Optional[str] = None


class TrialStartRequest(BaseModel):
    task: str = Field(..., min_length=1, max_length=MAX_TASK_LENGTH)
    ui_lang: UiLang = DEFAULT_UI_LANG
    evidence: list[EvidenceInput] = Field(default_factory=list)


class TrialStartResponse(BaseModel):
    thread_id: str
    hp: int
    evidence: list[EvidenceInput]


class TrialRespondRequest(BaseModel):
    action: Literal["rebut", "hold_it", "present"]
    message: str = ""
    evidence_id: Optional[str] = None
    new_evidence: Optional[EvidenceInput] = None


class TrialRespondResponse(BaseModel):
    status: Literal["resumed"] = "resumed"
    thread_id: str


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    model_configured: bool
