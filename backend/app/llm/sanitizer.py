from __future__ import annotations

from typing import Optional

from app.constants import LEADING_SHOUT_PATTERN, SHOUT_BANNERS
from app.schemas.events import Banner


def strip_leading_shout(text: str, banner: Optional[Banner] = None) -> str:
    """当事件携带喊话大字时，强制剥离台词正文开头的重复喊话前缀。

    覆盖中/日/英三语的「异议/等等/看招」等前缀，确保大字与对话框小字严格分离。
    """
    if not text:
        return ""

    cleaned = text.strip()
    if banner not in SHOUT_BANNERS:
        return cleaned

    previous: Optional[str] = None
    while cleaned and cleaned != previous:
        previous = cleaned
        match = LEADING_SHOUT_PATTERN.match(cleaned)
        if not match:
            break
        cleaned = cleaned[match.end() :].lstrip()

    return cleaned


def sanitize_dialogue_text(
    text: str,
    banner: Optional[Banner] = None,
    fallback: str = "",
) -> str:
    """清洗 CourtEvent 对白文本；若剥离喊话词后为空则优先回退到指定保底文案。"""
    cleaned = strip_leading_shout(text, banner=banner)
    if cleaned:
        return cleaned
    return fallback.strip() if fallback else text.strip()
