from __future__ import annotations

from typing import Any

from langgraph.config import get_stream_writer
from pydantic import BaseModel
from pydantic_core import from_json

from app.llm.sanitizer import strip_leading_shout
from app.schemas.agent_outputs import (
    EdgeworthBadgeOutput,
    EdgeworthFollowupOutput,
    EdgeworthPressOutput,
    EdgeworthReviewOutput,
    ForensicsVisionOutput,
    JudgeVerdictOutput,
    PhoenixOpeningOutput,
    PhoenixRebuttalOutput,
)
from app.schemas.events import Speaker

# 只预览本节点下一条公开台词。判定、内部方案、证物分析和后续台词仍由正式事件驱动。
_FIRST_LINE: dict[type[BaseModel], tuple[Speaker, str]] = {
    PhoenixOpeningOutput: ("phoenix", "opening_line"),
    PhoenixRebuttalOutput: ("phoenix", "rebuttal_lines"),
    EdgeworthReviewOutput: ("edgeworth", "lines"),
    EdgeworthFollowupOutput: ("edgeworth", "lines"),
    EdgeworthPressOutput: ("phoenix", "phoenix_press_line"),
    EdgeworthBadgeOutput: ("phoenix", "phoenix_present_line"),
    JudgeVerdictOutput: ("judge", "judge_lines"),
    ForensicsVisionOutput: ("ema", "ema_line"),
}


class CourtPreview:
    """将分块 JSON 中的公开文字推给当前图运行实例，不写入图状态或检查点。"""

    def __init__(self, response_model: type[BaseModel]) -> None:
        self.line = _FIRST_LINE.get(response_model)
        self.last: dict[str, Any] | None = None
        try:
            self.writer = get_stream_writer() if self.line else None
        except RuntimeError:
            # 网关也可脱离 LangGraph 独立调用。
            self.writer = None

    def update(self, raw: str) -> None:
        if not self.writer or not self.line:
            return
        start = raw.find("{")
        if start < 0:
            return
        try:
            data = from_json(raw[start:], allow_partial="trailing-strings")
        except ValueError:
            return
        if not isinstance(data, dict):
            return
        speaker, field = self.line
        text = data.get(field)
        if isinstance(text, list):
            text = text[0] if text else None
        # 喊话单独演出，预览中也要去掉可能重复的前缀。
        line = strip_leading_shout(text, banner="OBJECTION") if isinstance(text, str) else ""
        if not line:
            return
        preview = {"speaker": speaker, "text": line}
        if self.last == preview:
            return
        self.last = preview
        self.writer(preview)

    def clear(self) -> None:
        """格式降级或重试时撤掉上一次尝试的草稿。"""
        if self.last and self.writer:
            self.writer({"speaker": self.last["speaker"], "text": ""})
            self.last = None
