"""Shared services, built once per application and reused by every request."""

from pathlib import Path
from typing import cast

from fastapi import FastAPI, Request
from starlette.datastructures import State

from app.candidates.repository import CandidateRepository
from app.candidates.service import CandidateService
from app.core.config import Settings
from app.pipeline.runner import RunManager
from app.representation.service import SliceService
from app.storage.repository import ObservationRepository


def init_services(app: FastAPI, settings: Settings) -> None:
    """Create the storage-backed services and attach them to the application state."""
    app.state.repository = ObservationRepository(
        db_path=Path(settings.db_path), observations_dir=Path(settings.observations_dir)
    )
    app.state.slice_service = SliceService(repository=app.state.repository, settings=settings)
    app.state.candidate_service = CandidateService(
        repository=CandidateRepository(db_path=Path(settings.db_path)),
        dossiers_dir=Path(settings.data_dir) / "dossiers",
    )
    app.state.run_manager = RunManager(settings, app.state.repository, app.state.candidate_service)


def _state(request: Request) -> State:
    """Application state; builds the services if the app runs without its startup phase."""
    state = request.app.state
    if not hasattr(state, "run_manager"):
        init_services(request.app, state.settings)
    return cast(State, state)


def get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_repository(request: Request) -> ObservationRepository:
    repository: ObservationRepository = _state(request).repository
    return repository


def get_slice_service(request: Request) -> SliceService:
    service: SliceService = _state(request).slice_service
    return service


def get_candidate_service(request: Request) -> CandidateService:
    service: CandidateService = _state(request).candidate_service
    return service


def get_run_manager(request: Request) -> RunManager:
    manager: RunManager = _state(request).run_manager
    return manager
