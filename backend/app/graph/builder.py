from __future__ import annotations

from typing import Any, Literal, Optional

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

from app.constants import BADGE_EVIDENCE_ID, DEFAULT_INITIAL_HP, DEFAULT_MAX_TURNS
from app.graph.nodes.common import find_evidence_by_id, make_history_entry, t
from app.graph.nodes.edgeworth import make_edgeworth_node
from app.graph.nodes.forensics import make_forensics_node
from app.graph.nodes.judge import make_judge_node
from app.graph.nodes.phoenix import make_phoenix_node, open_court
from app.graph.state import CourtState
from app.llm.gateway import LLMGateway


def _human_gate_node(state: CourtState) -> dict[str, Any]:
    """显式 LangGraph interrupt 挂起节点，确保恢复时不会重复重放御剑的拦截台词。"""
    payload = interrupt(
        {
            "type": "await_user",
            "current_objection": state.get("current_objection"),
            "objection_category": state.get("objection_category"),
            "hp": state.get("hp", DEFAULT_INITIAL_HP),
        }
    )

    action_dict: dict[str, Any] = (
        dict(payload) if isinstance(payload, dict) else {"action": "rebut", "message": str(payload)}
    )
    evidence = list(state.get("evidence", []))

    new_ev = action_dict.get("new_evidence")
    if isinstance(new_ev, dict) and new_ev.get("id"):
        if not any(ev.get("id") == new_ev["id"] for ev in evidence):
            evidence.append(new_ev)
        if not action_dict.get("evidence_id") and action_dict.get("action") == "present":
            action_dict["evidence_id"] = new_ev["id"]

    action = action_dict.get("action", "rebut")
    evidence_id = action_dict.get("evidence_id")

    updates: dict[str, Any] = {
        "evidence": evidence,
        "user_action": action_dict,
    }

    if action == "hold_it":
        updates["edgeworth_mode"] = "hold_it"
    elif action == "present" and evidence_id == BADGE_EVIDENCE_ID:
        updates["edgeworth_mode"] = "badge"
    else:
        # 前端已播放玩家发言，先记入历史，确保它排在图片指证和辩方分析之前。
        target_ev = find_evidence_by_id(evidence, evidence_id)
        statement = (action_dict.get("message") or "").strip()
        if not statement and action == "present":
            statement = t(state["ui_lang"], "phoenix_present")
        updates["debate_history"] = [
            make_history_entry(
                speaker="phoenix",
                text=statement,
                pose="pointing",
                banner="TAKE_THAT" if action == "present" else "OBJECTION",
                evidence_name=target_ev.get("name") if target_ev else None,
            )
        ]
        if not (action == "present" and target_ev and target_ev.get("kind") == "image"):
            updates["latest_forensics"] = None

    return updates


def _route_after_phoenix(state: CourtState) -> Literal["edgeworth", "judge"]:
    """成步堂首回合后进入御剑审查，反驳回合后在后台核验回应。"""
    return "edgeworth" if state.get("user_action") is None else "judge"


def _route_after_edgeworth(state: CourtState) -> Literal["judge", "human_gate"]:
    """御剑放行则直达裁判长宣判，拦截则进入人工挂起节点。"""
    return "judge" if state.get("edgeworth_passed") else "human_gate"


def _route_after_human_gate(state: CourtState) -> Literal["edgeworth", "forensics", "phoenix"]:
    """根据用户恢复操作分流至御剑（威慑/徽章）、视觉分析（图片证物）或成步堂（反驳/文本证物）。"""
    user_action = state.get("user_action") or {}
    action = user_action.get("action", "rebut")
    evidence_id = user_action.get("evidence_id")

    if action == "hold_it":
        return "edgeworth"
    if action == "present" and evidence_id == BADGE_EVIDENCE_ID:
        return "edgeworth"
    if action == "present" and evidence_id:
        target_ev = find_evidence_by_id(state.get("evidence", []), evidence_id)
        if target_ev and target_ev.get("kind") == "image":
            return "forensics"
    return "phoenix"


def _route_after_judge(state: CourtState) -> Literal["edgeworth", "__end__"]:
    """两种判决都直接结案，尚未裁定时继续质证。"""
    return END if state.get("verdict") in ("not_guilty", "guilty") else "edgeworth"


def build_court_graph(
    gateway: LLMGateway,
    *,
    checkpointer: Optional[MemorySaver] = None,
    max_turns: int = DEFAULT_MAX_TURNS,
    prefetch_store: Any = None,
):
    """构建并编译包含开庭、图片视觉定位与显式 human_gate 的 LangGraph 庭审状态机。"""
    builder = StateGraph(CourtState)

    builder.add_node("open_court", open_court)
    builder.add_node("phoenix", make_phoenix_node(gateway))
    builder.add_node("edgeworth", make_edgeworth_node(gateway, prefetch_store=prefetch_store))
    builder.add_node("human_gate", _human_gate_node)
    builder.add_node("forensics", make_forensics_node(gateway))
    builder.add_node("judge", make_judge_node(gateway, max_turns=max_turns))

    builder.add_edge(START, "open_court")
    builder.add_edge("open_court", "phoenix")
    builder.add_conditional_edges(
        "phoenix",
        _route_after_phoenix,
        {"edgeworth": "edgeworth", "judge": "judge"},
    )
    builder.add_conditional_edges(
        "edgeworth",
        _route_after_edgeworth,
        {"judge": "judge", "human_gate": "human_gate"},
    )
    builder.add_conditional_edges(
        "human_gate",
        _route_after_human_gate,
        {
            "edgeworth": "edgeworth",
            "forensics": "forensics",
            "phoenix": "phoenix",
        },
    )
    builder.add_edge("forensics", "phoenix")
    builder.add_conditional_edges(
        "judge",
        _route_after_judge,
        {"edgeworth": "edgeworth", END: END},
    )

    memory = checkpointer or MemorySaver()
    return builder.compile(checkpointer=memory)
