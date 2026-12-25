from __future__ import annotations

import asyncio
import json
import logging
import uuid
from dataclasses import dataclass, field
from typing import Any, AsyncGenerator, Literal, Optional

from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command

from app.config import Settings, get_settings
from app.constants import (
    BADGE_EVIDENCE_ID,
    COURT_NODE_MAX_TOKENS,
    DEFAULT_INITIAL_HP,
    DEFAULT_UI_LANG,
    SSE_EVENT_COURT,
    SSE_FIELD_DATA,
    SSE_FIELD_EVENT,
    SSE_FIELD_ID,
    SSE_FRAME_TERMINATOR,
    SSE_HEARTBEAT_FRAME,
    SSE_LINE_SEP,
)
from app.graph.builder import build_court_graph
from app.graph.nodes.common import make_event
from app.i18n import get_text
from app.llm.gateway import LLMGateway
from app.prompts.courtroom import (
    build_edgeworth_badge_prompts,
    build_edgeworth_press_prompts,
)
from app.schemas.agent_outputs import EdgeworthBadgeOutput, EdgeworthPressOutput
from app.schemas.api import (
    TrialRespondRequest,
    TrialRespondResponse,
    TrialStartRequest,
    TrialStartResponse,
)
from app.schemas.events import UiLang
from app.session.prefetch import PrefetchStore
from app.tools.evidence_utils import inject_badge_evidence, validate_evidence_item

logger = logging.getLogger(__name__)


class SessionNotFoundError(KeyError):
    """请求的庭审会话 thread_id 不存在时抛出。"""


class SessionConflictError(RuntimeError):
    """当前庭审状态不允许执行该操作时抛出。"""


def format_sse_event(
    *,
    event_id: int,
    event_name: str,
    data: dict[str, Any],
) -> str:
    """按 SSE 协议规范结构化拼装单条正式事件帧。"""
    payload = json.dumps(data, ensure_ascii=False)
    lines = (
        f"{SSE_FIELD_ID}: {event_id}",
        f"{SSE_FIELD_EVENT}: {event_name}",
        f"{SSE_FIELD_DATA}: {payload}",
    )
    return SSE_LINE_SEP.join(lines) + SSE_FRAME_TERMINATOR


@dataclass
class TrialSession:
    """单场庭审的内存态会话对象。"""

    thread_id: str
    ui_lang: UiLang
    task: str = ""
    current_objection: Optional[str] = None
    subscribers: set[asyncio.Event] = field(default_factory=set)
    history: list[dict[str, Any]] = field(default_factory=list)
    debate_history: list[dict[str, Any]] = field(default_factory=list)
    evidence: list[dict[str, Any]] = field(default_factory=list)
    next_seq: int = 1
    hp: int = DEFAULT_INITIAL_HP
    status: Literal["running", "waiting_user", "finished", "error"] = "running"
    verdict: Literal["pending", "not_guilty", "guilty"] = "pending"
    bg_task: Optional[asyncio.Task[Any]] = None
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class ThreadSessionManager:
    """内存态庭审会话总线：负责单调序号分配、历史缓冲补发、SSE 心跳保活与并发互斥。"""

    def __init__(
        self,
        *,
        gateway: Optional[LLMGateway] = None,
        settings: Optional[Settings] = None,
        graph: Any = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)
        self.prefetch_store = PrefetchStore()
        self.checkpointer = MemorySaver()
        self.graph = graph or build_court_graph(
            self.gateway,
            checkpointer=self.checkpointer,
            max_turns=self.settings.max_turns,
            prefetch_store=self.prefetch_store,
        )
        self._sessions: dict[str, TrialSession] = {}

    def get_session(
        self,
        thread_id: str,
        ui_lang: UiLang = DEFAULT_UI_LANG,
    ) -> TrialSession:
        """按 thread_id 获取会话，不存在则抛出本地化 SessionNotFoundError。"""
        session = self._sessions.get(thread_id)
        if session is None:
            raise SessionNotFoundError(
                get_text(ui_lang, "err_session_not_found", thread_id=thread_id)
            )
        return session

    def _publish_event(self, session: TrialSession, event: dict[str, Any]) -> dict[str, Any]:
        """为事件分配严格单调递增序号，写入历史缓冲并唤醒所有活跃订阅者。"""
        stamped = dict(event)
        stamped["seq"] = session.next_seq
        session.next_seq += 1
        if "hp" in stamped and isinstance(stamped["hp"], int):
            session.hp = stamped["hp"]
        session.history.append(stamped)
        for subscriber in session.subscribers:
            subscriber.set()
        if stamped.get("trial_finished"):
            session.status = "finished"
        return stamped

    async def start_trial(self, req: TrialStartRequest) -> TrialStartResponse:
        """创建庭审会话、注入常驻律师徽章并在后台启动 LangGraph 执行。"""
        ui_lang = req.ui_lang
        task_text = req.task.strip()
        if not task_text:
            raise ValueError(get_text(ui_lang, "err_task_empty"))

        for item in req.evidence:
            validate_evidence_item(item, ui_lang=ui_lang)

        full_evidence = inject_badge_evidence(req.evidence, ui_lang)
        evidence_dicts = [ev.model_dump() for ev in full_evidence]

        thread_id = f"trial_{uuid.uuid4().hex[:8]}"
        session = TrialSession(
            thread_id=thread_id,
            ui_lang=ui_lang,
            task=task_text,
            hp=self.settings.initial_hp,
            evidence=evidence_dicts,
        )
        self._sessions[thread_id] = session

        initial_state: dict[str, Any] = {
            "thread_id": thread_id,
            "ui_lang": ui_lang,
            "task": task_text,
            "plan": "",
            "hp": self.settings.initial_hp,
            "evidence": evidence_dicts,
            "latest_forensics": None,
            "debate_history": [],
            "current_objection": None,
            "objection_category": None,
            "turn_count": 0,
            "autopsy_twist_used": False,
            "user_action": None,
            "edgeworth_mode": "initial",
            "edgeworth_passed": False,
            "verdict": "pending",
            "events": [],
        }

        session.bg_task = asyncio.create_task(
            self._run_graph_stream(session, initial_state),
            name=f"trial-start-{thread_id}",
        )

        return TrialStartResponse(
            thread_id=thread_id,
            hp=self.settings.initial_hp,
            evidence=full_evidence,
        )

    async def respond_trial(
        self,
        thread_id: str,
        req: TrialRespondRequest,
    ) -> TrialRespondResponse:
        """校验并发锁与用户操作，通过 Command(resume=...) 恢复挂起的庭审状态机。"""
        session = self.get_session(thread_id)
        ui_lang = session.ui_lang

        async with session.lock:
            if session.status != "waiting_user":
                raise SessionConflictError(
                    get_text(
                        ui_lang,
                        "err_session_not_waiting",
                        thread_id=thread_id,
                        status=session.status,
                    )
                )

            evidence_id = req.evidence_id
            new_ev_dict: Optional[dict[str, Any]] = None
            if req.new_evidence is not None:
                validate_evidence_item(req.new_evidence, ui_lang=ui_lang)
                new_ev_dict = req.new_evidence.model_dump()
                if not evidence_id and req.action == "present":
                    evidence_id = req.new_evidence.id

            if req.action == "present" and not evidence_id:
                raise ValueError(get_text(ui_lang, "err_evidence_id_required"))

            if req.action == "present" and evidence_id:
                known_ids = {ev.get("id") for ev in session.evidence}
                if new_ev_dict is not None:
                    known_ids.add(new_ev_dict["id"])
                if evidence_id not in known_ids:
                    raise ValueError(
                        get_text(
                            ui_lang,
                            "err_evidence_not_found",
                            evidence_id=evidence_id,
                            thread_id=thread_id,
                        )
                    )

            if new_ev_dict is not None and not any(
                ev.get("id") == new_ev_dict["id"] for ev in session.evidence
            ):
                session.evidence.append(new_ev_dict)

            payload: dict[str, Any] = {
                "action": req.action,
                "message": req.message,
                "evidence_id": evidence_id,
                "new_evidence": new_ev_dict,
            }

            # 仅当用户触发空附言的「等等！」或「律师徽章」时保留当前轮静默预取；其他操作立即取消并清理旧预取
            is_prefetched_shortcut = not (req.message or "").strip() and (
                req.action == "hold_it"
                or (req.action == "present" and evidence_id == BADGE_EVIDENCE_ID)
            )
            if not is_prefetched_shortcut:
                self.prefetch_store.clear_thread(thread_id)

            session.status = "running"
            session.bg_task = asyncio.create_task(
                self._run_graph_stream(session, Command(resume=payload)),
                name=f"trial-resume-{thread_id}",
            )

        return TrialRespondResponse(status="resumed", thread_id=thread_id)

    def _schedule_speculative_prefetch(self, session: TrialSession) -> None:
        """会话挂起等待用户期间，后台静默并发预取默认「等等！」与「律师徽章」回复，实现 0 等待秒出。"""
        objection = (session.current_objection or "").strip()
        if not objection:
            return

        ui_lang = session.ui_lang
        task_text = session.task

        def _prefetch_press():
            sys_p, usr_p = build_edgeworth_press_prompts(
                ui_lang=ui_lang,
                task=task_text,
                current_objection=objection,
                user_press_msg="",
            )
            return self.gateway.structured_completion(
                messages=[
                    {"role": "system", "content": sys_p},
                    {"role": "user", "content": usr_p},
                ],
                response_model=EdgeworthPressOutput,
                temperature=0.4,
                max_tokens=COURT_NODE_MAX_TOKENS,
                ui_lang=ui_lang,
            )

        def _prefetch_badge():
            sys_p, usr_p = build_edgeworth_badge_prompts(
                ui_lang=ui_lang,
                current_objection=objection,
                user_badge_msg="",
            )
            return self.gateway.structured_completion(
                messages=[
                    {"role": "system", "content": sys_p},
                    {"role": "user", "content": usr_p},
                ],
                response_model=EdgeworthBadgeOutput,
                temperature=0.6,
                max_tokens=COURT_NODE_MAX_TOKENS,
                ui_lang=ui_lang,
            )

        self.prefetch_store.schedule(
            thread_id=session.thread_id,
            objection=objection,
            mode="hold_it",
            coro_factory=_prefetch_press,
        )
        self.prefetch_store.schedule(
            thread_id=session.thread_id,
            objection=objection,
            mode="badge",
            coro_factory=_prefetch_badge,
        )

    async def _run_graph_stream(self, session: TrialSession, graph_input: Any) -> None:
        """后台消费 LangGraph 节点完整输出，按序发布正式 court_event（绝不推送半截草稿）。"""
        config = {"configurable": {"thread_id": session.thread_id}}
        pending_prompt: Optional[dict[str, Any]] = None
        try:
            async for chunk in self.graph.astream(
                graph_input,
                config=config,
                stream_mode="updates",
            ):
                if not isinstance(chunk, dict):
                    continue
                if "__interrupt__" in chunk:
                    continue
                for _node_name, delta in chunk.items():
                    if not isinstance(delta, dict):
                        continue
                    if "current_objection" in delta:
                        session.current_objection = delta["current_objection"]
                    if "verdict" in delta and delta["verdict"] in ("pending", "not_guilty", "guilty"):
                        session.verdict = delta["verdict"]
                    if "evidence" in delta and isinstance(delta["evidence"], list):
                        session.evidence = list(delta["evidence"])
                    if "debate_history" in delta and isinstance(delta["debate_history"], list):
                        session.debate_history.extend(delta["debate_history"])
                    for ev in delta.get("events", []):
                        if ev.get("await_user"):
                            # 等 human_gate 挂起检查点完全就绪后再发布，防止前端提交抢跑触发 409 竞态
                            pending_prompt = ev
                        else:
                            self._publish_event(session, ev)

            if session.status == "running":
                if session.verdict in ("not_guilty", "guilty"):
                    session.status = "finished"
                    self.prefetch_store.clear_thread(session.thread_id)
                    for subscriber in session.subscribers:
                        subscriber.set()
                else:
                    session.status = "waiting_user"
                    if pending_prompt is not None:
                        self._publish_event(session, pending_prompt)
                    self._schedule_speculative_prefetch(session)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.exception("庭审状态机执行异常，会话=%s，错误=%s", session.thread_id, exc)
            session.status = "error"
            self.prefetch_store.clear_thread(session.thread_id)
            err_event = make_event(
                type="error",
                speaker="system",
                camera="overview",
                pose="normal",
                bgm="silence",
                hp=session.hp,
                text=get_text(session.ui_lang, "err_courtroom_engine_error", detail=str(exc)),
                trial_finished=True,
            )
            self._publish_event(session, err_event)

    async def stream_events(
        self,
        thread_id: str,
        after_seq: int = 0,
    ) -> AsyncGenerator[str, None]:
        """按序号严格递增推送正式 court_event SSE 帧，支持 after_seq 断线补发与定时心跳保活。"""
        session = self.get_session(thread_id)
        changed = asyncio.Event()
        session.subscribers.add(changed)
        cursor = after_seq
        try:
            while True:
                changed.clear()
                while cursor < len(session.history):
                    ev = session.history[cursor]
                    cursor = ev["seq"]
                    yield format_sse_event(
                        event_id=cursor,
                        event_name=SSE_EVENT_COURT,
                        data=ev,
                    )
                    if ev.get("trial_finished"):
                        return
                if session.status in ("finished", "error"):
                    return
                try:
                    await asyncio.wait_for(changed.wait(), timeout=self.settings.sse_ping_interval)
                except asyncio.TimeoutError:
                    yield SSE_HEARTBEAT_FRAME
        finally:
            session.subscribers.discard(changed)

    async def shutdown(self) -> None:
        """应用关闭时优雅取消所有仍在运行的后台庭审与静默预取任务。"""
        self.prefetch_store.clear_all()
        tasks = [
            s.bg_task
            for s in self._sessions.values()
            if s.bg_task is not None and not s.bg_task.done()
        ]
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
