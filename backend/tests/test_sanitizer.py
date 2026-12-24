from __future__ import annotations

import pytest

from app.llm.sanitizer import sanitize_dialogue_text, strip_leading_shout


@pytest.mark.parametrize(
    ("raw", "banner", "expected"),
    [
        ("异议！你连备份路径都没提供！", "OBJECTION", "你连备份路径都没提供！"),
        ("異議あり！その主張には矛盾がある！", "OBJECTION", "その主張には矛盾がある！"),
        ("Objection! That claim contradicts the evidence!", "OBJECTION", "That claim contradicts the evidence!"),
        ("等等！请把漏洞说清楚！", "HOLD_IT", "请把漏洞说清楚！"),
        ("待った！今の証言を詳しく聞かせろ！", "HOLD_IT", "今の証言を詳しく聞かせろ！"),
        ("Hold it! Explain what is missing!", "HOLD_IT", "Explain what is missing!"),
        ("看招！这是老板的授权截图！", "TAKE_THAT", "这是老板的授权截图！"),
        ("くらえ！これが決定的な証拠だ！", "TAKE_THAT", "これが決定的な証拠だ！"),
        ("Take that! Here is the signed approval!", "TAKE_THAT", "Here is the signed approval!"),
        ("「异议！」——你根本没做备份！", "OBJECTION", "你根本没做备份！"),
        ("Objection! Hold it! Answer the question.", "OBJECTION", "Answer the question."),
    ],
)
def test_strip_leading_shout_removes_prefix_for_shout_banners(raw: str, banner: str, expected: str) -> None:
    assert strip_leading_shout(raw, banner=banner) == expected


def test_strip_leading_shout_preserves_text_when_no_shout_banner() -> None:
    raw = "异议！这句话没有配喊话大字，应保留原样。"
    assert strip_leading_shout(raw, banner=None) == raw
    assert strip_leading_shout(raw, banner="NOT_GUILTY") == raw
    assert strip_leading_shout(raw, banner="GUILTY") == raw


def test_sanitize_dialogue_text_uses_fallback_if_only_shout_word() -> None:
    assert sanitize_dialogue_text("异议！", banner="OBJECTION", fallback="请看这份证据！") == "请看这份证据！"
    assert sanitize_dialogue_text("Objection!", banner="OBJECTION", fallback="Look at this!") == "Look at this!"
