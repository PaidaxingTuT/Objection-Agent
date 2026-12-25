from __future__ import annotations

from typing import Any, Optional

from app.constants import PROMPT_EVIDENCE_SNIPPET_CHARS
from app.graph.state import CourtState
from app.i18n import get_text
from app.llm.sanitizer import sanitize_dialogue_text, strip_leading_shout
from app.schemas.events import (
    Banner,
    Bgm,
    Camera,
    CourtEvent,
    EventType,
    EvidenceCloseup,
    Pose,
    Sfx,
    Speaker,
    UiLang,
)


def t(ui_lang: UiLang, key: str, **kwargs: Any) -> str:
    """便捷获取指定界面语言的本地化文案。"""
    return get_text(ui_lang, key, **kwargs)


def current_exchange(state: CourtState) -> list[dict[str, Any]]:
    """取本轮玩家发言和随后的指证、控辩对话，避免跨回合去重。"""
    history = state.get("debate_history", [])
    for index in range(len(history) - 1, -1, -1):
        entry = history[index]
        if entry["speaker"] == "phoenix" and entry.get("banner") in ("OBJECTION", "TAKE_THAT"):
            return history[index:]
    return []


def new_phoenix_lines(lines: list[str], exchange: list[dict[str, Any]]) -> list[str]:
    """喊话已在前端播放，只保留本轮尚未说过的有效台词。"""

    def line_key(text: str) -> str:
        return text.rstrip("。！？.!?… ").casefold()

    seen = {line_key(entry["text"]) for entry in exchange}
    result = []
    for line in lines:
        text = strip_leading_shout(line, banner="OBJECTION")
        key = line_key(text)
        if key and key not in seen:
            result.append(text)
            seen.add(key)
    return result


def format_evidence_for_prompt(evidence: list[dict[str, Any]]) -> str:
    """将证物列表格式化为提示词上下文文本（超长正文按常量截断）。"""
    if not evidence:
        return "（无）"
    lines: list[str] = []
    for ev in evidence:
        ev_id = ev.get("id", "")
        name = ev.get("name", "")
        kind = ev.get("kind", "text")
        if kind == "image":
            lines.append(f"- [编号={ev_id}]（图片证物）{name}：<已附图片>")
        else:
            snippet = (ev.get("content") or "").strip()[:PROMPT_EVIDENCE_SNIPPET_CHARS]
            lines.append(f"- [编号={ev_id}]（{kind}）{name}：{snippet}")
    return "\n".join(lines)


def find_evidence_by_id(
    evidence: list[dict[str, Any]],
    evidence_id: Optional[str],
) -> Optional[dict[str, Any]]:
    """按证物 ID 查找对应证物字典。"""
    if not evidence_id:
        return None
    return next((ev for ev in evidence if ev.get("id") == evidence_id), None)


def make_event(
    *,
    speaker: Speaker,
    camera: Camera,
    text: str,
    hp: int,
    pose: Pose = "normal",
    type: EventType = "dialogue",
    banner: Optional[Banner] = None,
    sfx: Optional[Sfx] = None,
    bgm: Bgm = "keep",
    shake: bool = False,
    flash: bool = False,
    evidence_closeup: Optional[EvidenceCloseup] = None,
    await_user: bool = False,
    trial_finished: bool = False,
    fallback_text: str = "",
) -> dict[str, Any]:
    """构造单条标准 CourtEvent 演出事件，并自动执行喊话前缀清洗。"""
    clean_text = sanitize_dialogue_text(text, banner=banner, fallback=fallback_text)
    event = CourtEvent(
        seq=0,
        type=type,
        speaker=speaker,
        camera=camera,
        pose=pose,
        banner=banner,
        sfx=sfx,
        bgm=bgm,
        shake=shake,
        flash=flash,
        hp=hp,
        text=clean_text,
        evidence_closeup=evidence_closeup,
        await_user=await_user,
        trial_finished=trial_finished,
    )
    return event.model_dump()


def make_history_entry(
    *,
    speaker: Speaker,
    text: str,
    pose: Pose = "normal",
    banner: Optional[Banner] = None,
    evidence_name: Optional[str] = None,
) -> dict[str, Any]:
    """构造写入 debate_history 的精简发言记录。"""
    return {
        "speaker": speaker,
        "text": sanitize_dialogue_text(text, banner=banner),
        "pose": pose,
        "banner": banner,
        "evidence_name": evidence_name,
    }


def build_dialogue_sequence(
    lines: list[str],
    *,
    speaker: Speaker,
    camera: Camera,
    hp: int,
    first_pose: Pose = "normal",
    rest_pose: Optional[Pose] = None,
    first_banner: Optional[Banner] = None,
    first_sfx: Optional[Sfx] = None,
    first_bgm: Bgm = "keep",
    first_shake: bool = False,
    first_flash: bool = False,
    await_user_on_last: bool = False,
    evidence_name: Optional[str] = None,
    fallback_line: str = "",
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """批量生成多句角色发言对应的 (events, debate_history) 同步序列（空列表自动兜底，确保 await_user 稳定下发）。"""
    cleaned_lines = [line.strip() for line in lines if isinstance(line, str) and line.strip()]
    if not cleaned_lines:
        cleaned_lines = [fallback_line.strip() or "……"]

    events: list[dict[str, Any]] = []
    history: list[dict[str, Any]] = []
    follow_pose = rest_pose or first_pose
    last_idx = len(cleaned_lines) - 1

    for idx, line in enumerate(cleaned_lines):
        is_first = idx == 0
        is_last = idx == last_idx
        pose = first_pose if is_first else follow_pose
        banner = first_banner if is_first else None
        events.append(
            make_event(
                speaker=speaker,
                camera=camera,
                pose=pose,
                banner=banner,
                sfx=first_sfx if is_first else None,
                bgm=first_bgm if is_first else "keep",
                shake=first_shake if is_first else False,
                flash=first_flash if is_first else False,
                hp=hp,
                text=line,
                await_user=await_user_on_last and is_last,
                fallback_text=fallback_line if is_first else "",
            )
        )
        history.append(
            make_history_entry(
                speaker=speaker,
                text=line,
                pose=pose,
                banner=banner,
                evidence_name=evidence_name if is_first else None,
            )
        )

    return events, history
