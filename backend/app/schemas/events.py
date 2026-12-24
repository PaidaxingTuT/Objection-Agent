from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

UiLang = Literal["zh", "ja", "en"]
EventType = Literal["dialogue", "evidence_closeup", "verdict", "error"]
Speaker = Literal["phoenix", "edgeworth", "judge", "ema", "system"]
Camera = Literal["defense", "prosecution", "judge", "witness", "overview"]
Pose = Literal[
    "normal",
    "sweat",
    "confident",
    "pointing",
    "desk_slam",
    "damage",
    "surprised",
    "warning",
    "thinking",
    "shrug",
    "document",
    "nodding",
    "headshake",
    "pumped",
    "notes",
]
Banner = Literal["OBJECTION", "HOLD_IT", "TAKE_THAT", "GUILTY", "NOT_GUILTY"]
Sfx = Literal[
    "objection",
    "hold_it",
    "take_that",
    "desk_slam",
    "gavel",
    "damage",
    "shock",
    "realization",
    "evidence_shoop",
    "gallery_cheer",
    "guilty",
]
Bgm = Literal["keep", "silence", "trial", "cross_exam", "objection", "press", "pursuit", "victory"]


class HighlightBox(BaseModel):
    x: float = Field(..., ge=0.0, le=100.0)
    y: float = Field(..., ge=0.0, le=100.0)
    w: float = Field(..., gt=0.0, le=100.0)
    h: float = Field(..., gt=0.0, le=100.0)


class PointerPoint(BaseModel):
    x: float = Field(..., ge=0.0, le=100.0)
    y: float = Field(..., ge=0.0, le=100.0)


class EvidenceCloseup(BaseModel):
    evidence_id: str
    title: str
    image_url: str
    highlight_box: Optional[HighlightBox] = None
    pointer: Optional[PointerPoint] = None
    callout: str = ""


class CourtEvent(BaseModel):
    seq: int = 0
    type: EventType = "dialogue"
    speaker: Speaker
    camera: Camera
    pose: Pose = "normal"
    banner: Optional[Banner] = None
    sfx: Optional[Sfx] = None
    bgm: Bgm = "keep"
    shake: bool = False
    flash: bool = False
    hp: int = 5
    text: str = ""
    evidence_closeup: Optional[EvidenceCloseup] = None
    await_user: bool = False
    trial_finished: bool = False
