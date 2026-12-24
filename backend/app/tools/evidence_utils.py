from __future__ import annotations

import base64
from typing import Optional

from app.constants import (
    ALLOWED_IMAGE_MIMES,
    BADGE_EVIDENCE_ID,
    DEFAULT_IMAGE_MIME,
    DEFAULT_UI_LANG,
    MAX_IMAGE_EVIDENCE_BYTES,
    MAX_TEXT_EVIDENCE_BYTES,
    PROMPT_INJECTION_PATTERNS,
)
from app.i18n import get_text
from app.schemas.api import EvidenceInput
from app.schemas.events import UiLang


def make_badge_evidence(ui_lang: UiLang = DEFAULT_UI_LANG) -> EvidenceInput:
    """构造按界面语言本地化的常驻「律师徽章」彩蛋证物。"""
    return EvidenceInput(
        id=BADGE_EVIDENCE_ID,
        name=get_text(ui_lang, "badge_name"),
        kind="badge",
        content=get_text(ui_lang, "badge_content"),
    )


def inject_badge_evidence(
    evidence_list: list[EvidenceInput],
    ui_lang: UiLang = DEFAULT_UI_LANG,
) -> list[EvidenceInput]:
    """确保证物列表头部自动注入常驻「律师徽章」证物。"""
    has_badge = any(
        ev.id == BADGE_EVIDENCE_ID or ev.kind == "badge" for ev in evidence_list
    )
    if has_badge:
        return list(evidence_list)
    return [make_badge_evidence(ui_lang), *evidence_list]


def normalize_data_url(image_base64: str, mime_type: Optional[str] = None) -> str:
    """将纯 Base64 字符串规范化为标准 Data URL。"""
    raw = (image_base64 or "").strip()
    if raw.startswith("data:"):
        return raw
    mime = (mime_type or DEFAULT_IMAGE_MIME).strip()
    return f"data:{mime};base64,{raw}"


def _estimate_base64_bytes(
    image_base64: str,
    *,
    name: str,
    ui_lang: UiLang,
) -> int:
    """解码并估算 Base64 图片载荷的真实字节大小。"""
    raw = image_base64.strip()
    if "," in raw and raw.startswith("data:"):
        raw = raw.split(",", 1)[1]
    raw = "".join(raw.split())
    try:
        decoded = base64.b64decode(raw, validate=False)
        return len(decoded)
    except Exception as exc:
        raise ValueError(
            get_text(ui_lang, "err_evidence_image_invalid_base64", name=name)
        ) from exc


def detect_prompt_injection(text: str) -> bool:
    """检测文本中是否包含中/英/日常见提示词注入或模型控制标记特征。"""
    if not text or not text.strip():
        return False
    return any(pattern.search(text) for pattern in PROMPT_INJECTION_PATTERNS)


def validate_evidence_item(
    item: EvidenceInput,
    ui_lang: UiLang = DEFAULT_UI_LANG,
) -> None:
    """校验证物载荷的安全性（防提示词注入）、大小限制、MIME 类型与必填字段。"""
    if item.kind != "badge":
        if detect_prompt_injection(item.name) or detect_prompt_injection(item.content):
            raise ValueError(
                get_text(ui_lang, "err_evidence_prompt_injection", name=item.name)
            )

    if item.kind in ("text", "file"):
        byte_len = len(item.content.encode("utf-8"))
        if byte_len > MAX_TEXT_EVIDENCE_BYTES:
            raise ValueError(
                get_text(
                    ui_lang,
                    "err_evidence_text_too_large",
                    name=item.name,
                    size=byte_len,
                )
            )
    elif item.kind == "image":
        if not item.image_base64 or not item.image_base64.strip():
            raise ValueError(
                get_text(ui_lang, "err_evidence_image_missing", name=item.name)
            )
        if item.mime_type and item.mime_type.lower() not in ALLOWED_IMAGE_MIMES:
            raise ValueError(
                get_text(
                    ui_lang,
                    "err_evidence_image_mime_unsupported",
                    name=item.name,
                    mime=item.mime_type,
                )
            )
        img_bytes = _estimate_base64_bytes(
            item.image_base64,
            name=item.name,
            ui_lang=ui_lang,
        )
        if img_bytes > MAX_IMAGE_EVIDENCE_BYTES:
            raise ValueError(
                get_text(
                    ui_lang,
                    "err_evidence_image_too_large",
                    name=item.name,
                    size=img_bytes,
                )
            )
