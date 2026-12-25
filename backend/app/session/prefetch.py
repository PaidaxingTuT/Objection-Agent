from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any, Optional

logger = logging.getLogger(__name__)

PrefetchKey = tuple[str, str, str]


class PrefetchStore:
    """庭审挂起期间的静默预取缓存：管理并发预取任务、0ms 命中与自动取消清理。"""

    def __init__(self) -> None:
        self._tasks: dict[PrefetchKey, asyncio.Task[Any]] = {}
        self._results: dict[PrefetchKey, Any] = {}
        self._scheduled_keys: set[PrefetchKey] = set()

    def schedule(
        self,
        *,
        thread_id: str,
        objection: str,
        mode: str,
        coro_factory: Callable[[], Awaitable[Any]],
    ) -> None:
        """在后台静默启动单条预取任务；同轮同质疑已调度过则跳过，异常静默吞掉不影响主流程。"""
        if not objection:
            return
        key: PrefetchKey = (thread_id, objection, mode)
        if key in self._scheduled_keys:
            return
        self._scheduled_keys.add(key)

        async def _runner() -> None:
            try:
                result = await coro_factory()
                self._results[key] = result
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.debug("后台静默预取失败（已忽略），键=%s，原因=%s", key, exc)
            finally:
                if self._tasks.get(key) is asyncio.current_task():
                    self._tasks.pop(key, None)

        self._tasks[key] = asyncio.create_task(
            _runner(),
            name=f"trial-prefetch-{thread_id}-{mode}",
        )

    async def consume(
        self,
        *,
        thread_id: str,
        objection: str,
        mode: str,
    ) -> Optional[Any]:
        """消费预取结果：已完成则 0ms 直接返回，仍在途则复用等待，未命中返回 None。"""
        if not objection:
            return None
        key: PrefetchKey = (thread_id, objection, mode)
        if key in self._results:
            return self._results.pop(key)

        task = self._tasks.get(key)
        if task is not None:
            try:
                await task
            except asyncio.CancelledError:
                return None
            except Exception:
                return None
            return self._results.pop(key, None)

        return None

    def clear_thread(self, thread_id: str) -> None:
        """取消并清空指定会话的全部在途预取任务与缓存结果，防止跨轮串话与泄漏。"""
        for key in [k for k in self._tasks if k[0] == thread_id]:
            task = self._tasks.pop(key, None)
            if task is not None and not task.done():
                task.cancel()
        for key in [k for k in self._results if k[0] == thread_id]:
            self._results.pop(key, None)
        self._scheduled_keys = {k for k in self._scheduled_keys if k[0] != thread_id}

    def clear_all(self) -> None:
        """应用关闭时取消并清空全部会话的预取任务与缓存。"""
        for task in list(self._tasks.values()):
            if not task.done():
                task.cancel()
        self._tasks.clear()
        self._results.clear()
        self._scheduled_keys.clear()

    def has_pending_or_cached(self, thread_id: str) -> bool:
        """检查指定会话是否存在尚未清理的预取任务或缓存（供测试与诊断使用）。"""
        return any(k[0] == thread_id for k in self._tasks) or any(
            k[0] == thread_id for k in self._results
        )
