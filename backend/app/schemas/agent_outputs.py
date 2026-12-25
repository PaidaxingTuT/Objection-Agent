from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


class PhoenixOpeningOutput(BaseModel):
    opening_line: str
    plan_summary: str
    detailed_plan: str
    pose: Literal["normal", "confident", "pointing", "thinking"] = "confident"


class PhoenixRebuttalOutput(BaseModel):
    rebuttal_lines: list[str] = Field(..., min_length=1)
    updated_plan: str
    banner: Optional[Literal["OBJECTION", "TAKE_THAT"]] = None
    edgeworth_reaction_line: str
    edgeworth_reaction_pose: Literal["damage", "sweat", "surprised", "confident"] = "damage"


class EdgeworthReviewOutput(BaseModel):
    should_object: bool
    lines: list[str] = Field(..., min_length=1)
    category: Literal["none", "ambiguous", "logic_flaw", "high_risk"] = "ambiguous"
    objection_points: list[str] = Field(default_factory=list)
    pose: Literal["pointing", "desk_slam", "confident", "normal"] = "desk_slam"


class EdgeworthPressOutput(BaseModel):
    phoenix_press_line: str
    edgeworth_lines: list[str] = Field(..., min_length=1)
    clarification_checklist: list[str] = Field(default_factory=list)


class EdgeworthBadgeOutput(BaseModel):
    phoenix_present_line: str
    edgeworth_snark_lines: list[str] = Field(..., min_length=1)


class EdgeworthFollowupOutput(BaseModel):
    lines: list[str] = Field(..., min_length=1)
    objection_points: list[str] = Field(default_factory=list)
    pose: Literal["pointing", "desk_slam", "confident"] = "desk_slam"


class RawBox(BaseModel):
    x: float
    y: float
    w: float
    h: float


class RawPointer(BaseModel):
    x: float
    y: float


class ForensicsVisionOutput(BaseModel):
    point_line: str
    summary: str
    extracted_text: str = ""
    authorization_or_fact: str
    highlight_box: Optional[RawBox] = None
    pointer: Optional[RawPointer] = None
    callout: str = ""


class JudgeVerdictOutput(BaseModel):
    accepted: bool
    reasoning: str
    phoenix_analysis: str = Field(
        default="", description="成步堂回应御剑的结论或自省。论证已完整且无需补充时留空。"
    )
    trigger_autopsy_twist: bool = False
    autopsy_twist_reason: str = ""
