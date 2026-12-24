from __future__ import annotations

import re

import httpx
import pytest
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command

from app.config import Settings
from app.constants import MAX_TEXT_EVIDENCE_BYTES
from app.graph.builder import build_court_graph
from app.i18n import MESSAGES, SPEAKER_NAMES
from app.main import create_app
from app.schemas.api import EvidenceInput
from app.tools.evidence_utils import validate_evidence_item
from tests.test_graph_flow import FakeLLMGateway, TINY_PNG_B64, _collect_updates, _initial_state

_CJK_RE = re.compile(r"[\u4e00-\u9fff]")
_LONG_ENGLISH_PHRASE_RE = re.compile(r"\b[A-Za-z]{4,}\s+[A-Za-z]{4,}\b")


def test_i18n_tables_have_matching_keys_across_zh_ja_en() -> None:
    zh_keys = set(MESSAGES["zh"].keys())
    assert set(MESSAGES["ja"].keys()) == zh_keys
    assert set(MESSAGES["en"].keys()) == zh_keys

    assert set(SPEAKER_NAMES["zh"].keys()) == set(SPEAKER_NAMES["ja"].keys()) == set(SPEAKER_NAMES["en"].keys())


def test_zh_messages_contain_chinese_and_no_english_sentences() -> None:
    allowed_technical_terms = {
        "OPENAI_API_KEY",
        "VISION_API_KEY",
    }
    for key, value in MESSAGES["zh"].items():
        assert _CJK_RE.search(value), f"zh key '{key}' should contain Chinese characters: {value}"
        cleaned = value
        for term in allowed_technical_terms:
            cleaned = cleaned.replace(term, "")
        assert not _LONG_ENGLISH_PHRASE_RE.search(cleaned), (
            f"zh key '{key}' leaked English phrase: {value}"
        )


def test_zh_evidence_validation_errors_are_localized() -> None:
    with pytest.raises(ValueError) as exc_info:
        validate_evidence_item(
            EvidenceInput(
                id="big",
                name="big.txt",
                kind="text",
                content="a" * (MAX_TEXT_EVIDENCE_BYTES + 1),
            ),
            ui_lang="zh",
        )
    assert "超过 50KB 大小限制" in str(exc_info.value)


@pytest.mark.asyncio
async def test_zh_fallback_graph_flow_has_zero_english_leakage() -> None:
    # Empty stub map forces EVERY node to use its fallback_factory!
    gateway = FakeLLMGateway({})
    graph = build_court_graph(gateway, checkpointer=MemorySaver())
    tid = "trial_zh_fallback"

    events1, interrupted1 = await _collect_updates(graph, _initial_state("帮我写一个接口", "zh"), tid)
    assert interrupted1 is True

    events2, _ = await _collect_updates(graph, Command(resume={"action": "hold_it", "message": ""}), tid)
    events3, _ = await _collect_updates(graph, Command(resume={"action": "present", "evidence_id": "badge", "message": ""}), tid)
    events4, interrupted4 = await _collect_updates(
        graph,
        Command(
            resume={
                "action": "present",
                "message": "这是需求截图",
                "evidence_id": "img_zh",
                "new_evidence": {
                    "id": "img_zh",
                    "name": "需求图.png",
                    "kind": "image",
                    "content": "",
                    "image_base64": TINY_PNG_B64,
                    "mime_type": "image/png",
                },
            }
        ),
        tid,
    )
    assert interrupted4 is False

    all_events = events1 + events2 + events3 + events4
    for ev in all_events:
        text = ev.get("text") or ""
        assert _CJK_RE.search(text), f"Expected Chinese dialogue in zh mode, got: {text!r}"
        assert not _LONG_ENGLISH_PHRASE_RE.search(text), f"English leaked in zh event text: {text!r}"


@pytest.mark.asyncio
async def test_zh_api_errors_are_localized() -> None:
    settings = Settings(openai_api_key="test-key")
    app = create_app(settings=settings, gateway=FakeLLMGateway({}))
    transport = httpx.ASGITransport(app=app)

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # 404 unknown session
        r404 = await client.get("/api/trial/trial_missing/stream")
        assert r404.status_code == 404
        assert _CJK_RE.search(r404.json()["detail"])
