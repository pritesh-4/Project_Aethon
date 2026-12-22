"""Background execution of analysis runs: queue, progress, cancel, restart recovery."""

import threading
import time
from concurrent.futures import ThreadPoolExecutor

from app.candidates.service import CandidateService
from app.core.config import Settings
from app.core.logging import get_logger
from app.ingestion.exceptions import ObservationNotFoundError, RunConflictError
from app.pipeline.config import RunConfig
from app.pipeline.run import execute_run
from app.pipeline.scan import ScanCancelledError
from app.representation.service import SliceService
from app.schemas.observations import AnalysisRunRecord
from app.storage.repository import ObservationRepository

logger = get_logger("pipeline.runner")

PROGRESS_INTERVAL_S: float = 0.5
MAX_RESTARTS: int = 2
RESTART_NOTE: str = (
    "The server stopped during this run, so it was started again from the beginning."
)


class RunManager:
    """Executes runs one at a time on a worker thread; SQLite holds their state.

    shortcut: assumes one server process, since startup re-queues every unfinished run.
    Add a run owner column before using several uvicorn workers.
    """

    def __init__(
        self,
        settings: Settings,
        repository: ObservationRepository,
        candidate_service: CandidateService,
    ) -> None:
        self.repository = repository
        self.candidate_service = candidate_service
        self.slice_service = SliceService(repository=repository, settings=settings)
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="aethon-run")
        self._cancel_events: dict[str, threading.Event] = {}
        self._lock = threading.Lock()
        self._stopping = False

    def start(
        self, observation_id: str, config: RunConfig, run_id: str | None = None
    ) -> tuple[AnalysisRunRecord, bool]:
        """Queue a run, or return the one that already does the same work.

        Returns:
            (run record, True if a new run was queued)
        """
        if self.repository.get_internal_record(observation_id) is None:
            raise ObservationNotFoundError(observation_id=observation_id)
        saved_config = config.model_dump(mode="json")
        with self._lock:
            if run_id and (known := self.repository.get_analysis_run(run_id)):
                if known.observation_id != observation_id:
                    raise RunConflictError(f"Run '{run_id}' belongs to another observation.")
                return known, False
            for active in self.repository.list_active_runs(observation_id):
                if active.config == saved_config:
                    return active, False
            record = self.repository.create_analysis_run(observation_id, run_id, saved_config)
            self._enqueue(record.run_id)
        return record, True

    def cancel(self, run_id: str) -> None:
        """Stop a run at its next checkpoint, or at once if it has not started."""
        with self._lock:
            event = self._cancel_events.get(run_id)
            if event is not None:
                event.set()
            record = self.repository.get_analysis_run(run_id)
            if event is None or (record and record.status == "pending"):
                self.repository.cancel_analysis_run(run_id)

    def delete_observation(self, observation_id: str) -> None:
        """Delete an observation with its file, runs and candidates, unless a run is using it."""
        with self._lock:  # no run can start in between
            if self.repository.get_internal_record(observation_id) is None:
                raise ObservationNotFoundError(observation_id=observation_id)
            if self.repository.list_active_runs(observation_id):
                raise RunConflictError(
                    "This observation is being analysed. Cancel the run before deleting it."
                )
            try:
                self.repository.delete_observation(observation_id)
            except PermissionError as exc:
                raise RunConflictError(
                    "The observation file is in use. Try again in a moment."
                ) from exc
            self.candidate_service.delete_for_observation(observation_id)

    def recover(self) -> int:
        """Re-queue runs that a previous server process left unfinished."""
        with self._lock:
            unfinished = [
                r for r in self.repository.list_active_runs() if r.run_id not in self._cancel_events
            ]
            for record in unfinished:
                if record.warnings.count(RESTART_NOTE) >= MAX_RESTARTS:
                    self.repository.fail_analysis_run(
                        record.run_id,
                        f"The server stopped {MAX_RESTARTS + 1} times during this run, "
                        "so it was not started again.",
                        stage=record.stage,
                    )
                    continue
                # A run that was still waiting lost nothing
                note = RESTART_NOTE if record.status == "running" else None
                self.repository.requeue_analysis_run(record.run_id, note)
                self._enqueue(record.run_id)
        if unfinished:
            logger.info("Recovered %d unfinished analysis run(s)", len(unfinished))
        return len(unfinished)

    def shutdown(self) -> None:
        """Stop working; unfinished runs go back to the queue for the next start."""
        self._stopping = True
        with self._lock:
            for event in self._cancel_events.values():
                event.set()
        self._executor.shutdown(wait=True, cancel_futures=True)

    def _enqueue(self, run_id: str) -> None:
        self._cancel_events[run_id] = threading.Event()
        self._executor.submit(self._execute, run_id)

    def _execute(self, run_id: str) -> None:
        event = self._cancel_events[run_id]
        stage = "scanning"
        last_write = 0.0

        def on_progress(new_stage: str, fraction: float) -> None:
            nonlocal stage, last_write
            now = time.monotonic()
            if new_stage != stage or now - last_write >= PROGRESS_INTERVAL_S:
                stage, last_write = new_stage, now
                self.repository.update_analysis_run_progress(run_id, new_stage, fraction)

        try:
            record = self.repository.get_analysis_run(run_id)
            if event.is_set() or record is None or record.status != "pending":
                return
            observation = self.repository.get_internal_record(record.observation_id)
            if observation is None:
                raise ObservationNotFoundError(observation_id=record.observation_id)
            self.repository.update_analysis_run_progress(run_id, stage, 0.0)
            summary, candidate_ids, warnings = execute_run(
                observation,
                run_id,
                RunConfig.model_validate(record.config),
                self.slice_service,
                self.candidate_service,
                on_progress=on_progress,
                should_cancel=event.is_set,
            )
            self.repository.complete_analysis_run(run_id, summary, candidate_ids, warnings)
        except ScanCancelledError:
            if self._stopping:
                self.repository.requeue_analysis_run(run_id)
            else:
                self.repository.cancel_analysis_run(run_id)
        except Exception as exc:
            logger.exception("Analysis run %s failed during %s", run_id, stage)
            # Domain errors carry a message written for the user; others may leak internals
            message = getattr(exc, "message", None) or (
                f"Unexpected {type(exc).__name__}; the server log has the details."
            )
            self.repository.fail_analysis_run(run_id, message, stage=stage)
        finally:
            with self._lock:
                self._cancel_events.pop(run_id, None)
