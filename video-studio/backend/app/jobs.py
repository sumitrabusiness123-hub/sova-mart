"""Persistent background job queue.

Jobs are rows in the database. A pool of worker threads claims queued jobs,
runs the registered handler and records progress / ETA / result / error.
Jobs left "running" by a crash are re-queued on startup, so work survives
restarts. Heavy work runs in FFmpeg subprocesses, so threads are sufficient
(no Redis/Celery needed for a single machine; see docs for scaling notes).
"""
from __future__ import annotations

import logging
import threading
import time
import traceback
from datetime import datetime
from typing import Any, Callable

from sqlalchemy import select, update

from .config import settings
from .db import session_scope
from .models import Job, utcnow

log = logging.getLogger("vs.jobs")


class JobCancelled(Exception):
    pass


class JobContext:
    """Passed to handlers so they can report progress and check for cancellation."""

    def __init__(self, job_id: int, owner_id: int, project_id: int | None, params: dict[str, Any]):
        self.job_id, self.owner_id, self.project_id, self.params = job_id, owner_id, project_id, params
        self._started = time.monotonic()
        self._last_write = 0.0
        self._span = (0.0, 1.0)

    def stage(self, start: float, end: float, message: str = "") -> None:
        """Map subsequent progress(0..1) calls into [start, end] of the overall job."""
        self._span = (start, end)
        self.progress(0.0, message, force=True)

    def progress(self, fraction: float, message: str = "", force: bool = False) -> None:
        fraction = max(0.0, min(1.0, fraction))
        a, b = self._span
        overall = a + (b - a) * fraction
        now = time.monotonic()
        if not force and now - self._last_write < 0.75:
            return
        self._last_write = now
        elapsed = now - self._started
        eta = (elapsed / overall - elapsed) if overall > 0.01 else None
        with session_scope() as db:
            vals: dict[str, Any] = {"progress": round(overall, 4), "eta_seconds": eta}
            if message:
                vals["message"] = message[:500]
            db.execute(update(Job).where(Job.id == self.job_id).values(**vals))
            cancelled = db.scalar(select(Job.cancel_requested).where(Job.id == self.job_id))
        if cancelled:
            raise JobCancelled()

    def check_cancel(self) -> None:
        with session_scope() as db:
            if db.scalar(select(Job.cancel_requested).where(Job.id == self.job_id)):
                raise JobCancelled()


Handler = Callable[[JobContext], dict[str, Any]]
HANDLERS: dict[str, Handler] = {}


def register(job_type: str):
    def deco(fn: Handler) -> Handler:
        HANDLERS[job_type] = fn
        return fn
    return deco


def enqueue(owner_id: int, job_type: str, params: dict[str, Any], project_id: int | None = None, title: str = "") -> Job:
    if job_type not in HANDLERS:
        raise ValueError(f"Unknown job type {job_type}")
    with session_scope() as db:
        job = Job(owner_id=owner_id, type=job_type, params=params, project_id=project_id, title=title or job_type)
        db.add(job)
        db.flush()
        db.refresh(job)
    _wake.set()
    return job


_wake = threading.Event()
_stop = threading.Event()
_threads: list[threading.Thread] = []


def _claim() -> Job | None:
    with session_scope() as db:
        job = db.scalars(select(Job).where(Job.status == "queued").order_by(Job.id).limit(1)).first()
        if not job:
            return None
        # optimistic claim: only succeeds if still queued
        res = db.execute(update(Job).where(Job.id == job.id, Job.status == "queued")
                         .values(status="running", started_at=utcnow(), attempts=Job.attempts + 1, message="Starting"))
        if res.rowcount != 1:
            return None
        db.refresh(job)
        return job


def run_job(job: Job) -> None:
    ctx = JobContext(job.id, job.owner_id, job.project_id, dict(job.params or {}))
    handler = HANDLERS.get(job.type)
    try:
        if handler is None:
            raise RuntimeError(f"No handler for job type {job.type}")
        result = handler(ctx) or {}
        with session_scope() as db:
            db.execute(update(Job).where(Job.id == job.id).values(
                status="done", progress=1.0, eta_seconds=0, result=result, finished_at=utcnow(), message="Completed"))
    except JobCancelled:
        with session_scope() as db:
            db.execute(update(Job).where(Job.id == job.id).values(status="cancelled", finished_at=utcnow(), message="Cancelled"))
    except Exception as exc:  # noqa: BLE001 - record any failure on the job
        log.exception("Job %s (%s) failed", job.id, job.type)
        with session_scope() as db:
            db.execute(update(Job).where(Job.id == job.id).values(
                status="failed", finished_at=utcnow(), message=str(exc)[:500],
                error="".join(traceback.format_exception(exc))[-8000:]))


def _worker() -> None:
    while not _stop.is_set():
        try:
            job = _claim()
        except Exception:  # pragma: no cover - db hiccup
            log.exception("claim failed")
            job = None
        if job is None:
            _wake.wait(timeout=1.0)
            _wake.clear()
            continue
        run_job(job)


def start_workers(n: int | None = None) -> None:
    with session_scope() as db:
        db.execute(update(Job).where(Job.status == "running").values(status="queued", message="Re-queued after restart"))
    _stop.clear()
    for i in range(n or settings.worker_threads):
        t = threading.Thread(target=_worker, name=f"vs-worker-{i}", daemon=True)
        t.start()
        _threads.append(t)


def stop_workers() -> None:
    _stop.set()
    _wake.set()


def job_to_dict(job: Job) -> dict[str, Any]:
    def iso(d: datetime | None) -> str | None:
        return d.isoformat() + "Z" if d else None
    return {
        "id": job.id, "type": job.type, "title": job.title, "status": job.status, "progress": job.progress,
        "eta_seconds": job.eta_seconds, "message": job.message, "params": job.params, "result": job.result,
        "error": job.error.splitlines()[-1] if job.error else None, "attempts": job.attempts,
        "project_id": job.project_id, "created_at": iso(job.created_at), "started_at": iso(job.started_at),
        "finished_at": iso(job.finished_at),
    }
