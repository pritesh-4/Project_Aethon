"""Observation ingestion and querying API endpoints."""

import numpy as np
from fastapi import (
    APIRouter,
    File,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi import (
    Path as PathParam,
)

from app.analysis.service import AnalysisService
from app.api.deps import get_repository, get_run_manager, get_settings, get_slice_service
from app.detection.service import DetectionService
from app.ingestion.exceptions import AnalysisRunNotFoundError, ObservationNotFoundError
from app.ingestion.service import IngestionService
from app.pipeline.config import RunConfig
from app.processing.pipeline import ProcessingService
from app.schemas.analysis import AnalysisRequestPayload, AnalysisResponse
from app.schemas.detection import DetectionRequestPayload, DetectionResponse
from app.schemas.error import ApiErrorResponse
from app.schemas.observations import (
    AnalysisRunListResponse,
    AnalysisRunRecord,
    ObservationListResponse,
    ObservationRecordResponse,
)
from app.schemas.processing import (
    ProcessedObservationResponse,
    ProcessingRequestPayload,
)
from app.schemas.runs import CreateAnalysisRunRequest
from app.schemas.slice import SpectralSliceResponse

router = APIRouter(prefix="/observations", tags=["Observations"])


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ObservationRecordResponse,
    summary="Ingest astronomical observation file",
    description=(
        "Upload a scientific radio observation file in SIGPROC Filterbank (.fil), "
        "filterbank HDF5 (.h5, .hdf5) or supported radio FITS (.fits, .fit) format. "
        "The server validates the format and content structure, streams the file safely with "
        "size and checksum checks, extracts "
        "scientific coordinate/frequency/time metadata, persists the raw bytes safely, "
        "and indexes the observation record."
    ),
    responses={
        200: {
            "description": "The same file was ingested before; its observation is returned",
            "model": ObservationRecordResponse,
        },
        201: {
            "description": "Observation successfully ingested and indexed",
            "model": ObservationRecordResponse,
        },
        400: {
            "description": "Unsupported file format or empty upload",
            "model": ApiErrorResponse,
        },
        413: {
            "description": "File size exceeds configured upload limit",
            "model": ApiErrorResponse,
        },
        422: {
            "description": "Corrupted file content or unsupported FITS layout",
            "model": ApiErrorResponse,
        },
    },
)
async def ingest_observation(
    request: Request,
    response: Response,
    file: UploadFile = File(
        ...,
        description="Raw scientific observation file (.fil, .h5, .hdf5, .fits, or .fit)",
    ),
) -> ObservationRecordResponse:
    """Handle multipart file upload, validate scientific content, and persist observation."""
    service = IngestionService(settings=get_settings(request), repository=get_repository(request))
    record = await service.ingest_file(file)
    if record.is_duplicate:
        response.status_code = status.HTTP_200_OK
    return record


@router.get(
    "",
    status_code=status.HTTP_200_OK,
    response_model=ObservationListResponse,
    summary="List ingested observations",
    description="Retrieve a paginated listing of persisted astronomical observations.",
    responses={
        200: {
            "description": "Paginated list of observation records",
            "model": ObservationListResponse,
        },
    },
)
def list_observations(
    request: Request,
    limit: int = Query(
        default=20,
        ge=1,
        le=100,
        description="Maximum number of observations to return per page (1-100)",
    ),
    offset: int = Query(
        default=0,
        ge=0,
        description="Zero-indexed pagination offset",
    ),
) -> ObservationListResponse:
    """Retrieve persisted observations with pagination."""
    repository = get_repository(request)
    items, total = repository.list_observations(limit=limit, offset=offset)
    return ObservationListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{observation_id}",
    status_code=status.HTTP_200_OK,
    response_model=ObservationRecordResponse,
    summary="Get observation details by ID",
    description="Retrieve scientific metadata, provenance, and status for a specific observation.",
    responses={
        200: {
            "description": "Observation details and extracted scientific metadata",
            "model": ObservationRecordResponse,
        },
        404: {
            "description": "Observation identifier was not found",
            "model": ApiErrorResponse,
        },
    },
)
def get_observation(
    request: Request,
    observation_id: str = PathParam(
        ...,
        description="Unique observation identifier UUID",
        examples=["550e8400-e29b-41d4-a716-446655440000"],
    ),
) -> ObservationRecordResponse:
    """Retrieve an observation record by its UUID."""
    repository = get_repository(request)
    record = repository.get_observation(observation_id)
    if record is None:
        raise ObservationNotFoundError(observation_id=observation_id)
    return record


@router.delete(
    "/{observation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an observation",
    description=(
        "Removes the stored file, its analysis runs and its candidates with their reviews. "
        "This cannot be undone."
    ),
    responses={
        404: {"description": "Observation identifier was not found", "model": ApiErrorResponse},
        409: {"description": "A run is still using the observation", "model": ApiErrorResponse},
    },
)
def delete_observation(request: Request, observation_id: str) -> None:
    """Delete an observation and everything derived from it."""
    get_run_manager(request).delete_observation(observation_id)


@router.get(
    "/{observation_id}/slice",
    status_code=status.HTTP_200_OK,
    response_model=SpectralSliceResponse,
    summary="Get bounded canonical spectral slice",
    description=(
        "Retrieve a bounded 2D numerical spectral data matrix from an ingested observation "
        "conforming to AETHON's canonical scientific representation: "
        "values[time_index][frequency_index] with ascending frequency columns. "
        "Queries are indexed using half-open ranges [start, stop). Bounded reads are "
        "streamed directly from disk without loading full raw observations into memory. "
        "Maximum matrix cell volume is bounded by MAX_SLICE_CELLS configuration."
    ),
    responses={
        200: {
            "description": "Canonical spectral slice matrix and physical coordinate arrays",
            "model": SpectralSliceResponse,
        },
        404: {
            "description": "Observation or source file not found",
            "model": ApiErrorResponse,
        },
        422: {
            "description": "Invalid slice bounds, limit exceeded, or unsupported layout",
            "model": ApiErrorResponse,
        },
    },
)
def get_observation_slice(
    request: Request,
    observation_id: str = PathParam(
        ...,
        description="Unique observation identifier UUID",
        examples=["550e8400-e29b-41d4-a716-446655440000"],
    ),
    time_start: int | None = Query(
        default=None,
        ge=0,
        description="Inclusive 0-based time index start. Defaults to 0.",
    ),
    time_stop: int | None = Query(
        default=None,
        ge=0,
        description="Exclusive 0-based time index stop. Defaults to min(total_time, 64).",
    ),
    frequency_start: int | None = Query(
        default=None,
        ge=0,
        description="Inclusive 0-based canonical frequency index start. Defaults to 0.",
    ),
    frequency_stop: int | None = Query(
        default=None,
        ge=0,
        description=(
            "Exclusive 0-based canonical frequency index stop. Defaults to min(channel_count, 256)."
        ),
    ),
) -> SpectralSliceResponse:
    """Extract bounded spectral slice adhering to AETHON canonical data contract."""
    service = get_slice_service(request)
    return service.get_slice(
        observation_id=observation_id,
        time_start=time_start,
        time_stop=time_stop,
        frequency_start=frequency_start,
        frequency_stop=frequency_stop,
    )


@router.post(
    "/{observation_id}/process",
    status_code=status.HTTP_200_OK,
    response_model=ProcessedObservationResponse,
    summary="Process observation slice with quality assessment and RFI indicators",
    description=(
        "Executes robust statistical characterization, frequency-channel and time-sample "
        "RFI indicators, background estimation, and optional reproducible transformations on "
        "a bounded canonical observation slice. The raw source observation remains immutable."
    ),
    responses={
        status.HTTP_404_NOT_FOUND: {"model": ApiErrorResponse},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"model": ApiErrorResponse},
    },
)
def process_observation(
    request: Request,
    observation_id: str = PathParam(
        ...,
        description="Unique observation identifier UUID",
        examples=["550e8400-e29b-41d4-a716-446655440000"],
    ),
    payload: ProcessingRequestPayload | None = None,
) -> ProcessedObservationResponse:
    """Run processing pipeline on a bounded observation slice."""
    req_payload = payload or ProcessingRequestPayload()
    slice_service = get_slice_service(request)

    canonical_slice = slice_service.get_canonical_slice(
        observation_id=observation_id,
        time_start=req_payload.time_start,
        time_stop=req_payload.time_stop,
        frequency_start=req_payload.frequency_start,
        frequency_stop=req_payload.frequency_stop,
    )

    proc_service = ProcessingService()
    result = proc_service.process_slice(canonical_slice, config=req_payload.config)

    # Format transformed values if present
    transformed_list = None
    if result.transformed_values is not None:
        transformed_list = [
            [float(v) if np.isfinite(v) else None for v in row] for row in result.transformed_values
        ]

    reason_counts = {
        reason: int(np.count_nonzero(mask))
        for reason, mask in result.quality_mask.reason_masks.items()
    }

    return ProcessedObservationResponse(
        observation_id=observation_id,
        matrix_shape=list(result.raw_values.shape),
        statistics=result.statistics,
        rfi_report=result.rfi_report,
        primary_mask_flagged_count=result.quality_mask.flagged_count,
        primary_mask_flagged_fraction=round(result.quality_mask.flagged_fraction, 6),
        reason_flag_counts=reason_counts,
        sample_value_semantics=result.sample_value_semantics,
        sample_value_unit=result.sample_value_unit,
        has_transformed_values=result.transformed_values is not None,
        transformed_values=transformed_list,
        transformation_history=result.transformation_history,
        pipeline_version=result.pipeline_version,
        warnings=result.warnings,
    )


@router.post(
    "/{observation_id}/detect",
    status_code=status.HTTP_200_OK,
    response_model=DetectionResponse,
    summary="Detect anomalous time-frequency regions in observation slice",
    description=(
        "Executes Phase 5 scientific anomaly detection (robust statistical baseline "
        "and unsupervised Isolation Forest) on a bounded canonical observation slice. "
        "Returns traceable evidence, anomaly scores, and bounding boxes. "
        "Raw source observations remain strictly immutable."
    ),
    responses={
        status.HTTP_404_NOT_FOUND: {"model": ApiErrorResponse},
        status.HTTP_413_CONTENT_TOO_LARGE: {"model": ApiErrorResponse},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"model": ApiErrorResponse},
    },
)
def detect_observation_anomalies(
    request: Request,
    observation_id: str = PathParam(
        ...,
        description="Unique observation identifier UUID",
        examples=["550e8400-e29b-41d4-a716-446655440000"],
    ),
    payload: DetectionRequestPayload | None = None,
) -> DetectionResponse:
    """Run anomaly detection pipeline on a bounded observation slice."""
    req_payload = payload or DetectionRequestPayload()
    slice_service = get_slice_service(request)

    canonical_slice = slice_service.get_canonical_slice(
        observation_id=observation_id,
        time_start=req_payload.time_start,
        time_stop=req_payload.time_stop,
        frequency_start=req_payload.frequency_start,
        frequency_stop=req_payload.frequency_stop,
    )

    det_service = DetectionService()
    result = det_service.analyze_canonical_slice(
        slice_obj=canonical_slice,
        config=req_payload.config,
    )

    return DetectionResponse(**result.model_dump())


@router.post(
    "/{observation_id}/analyze-drift",
    status_code=status.HTTP_200_OK,
    response_model=AnalysisResponse,
    summary="Estimate Doppler frequency drift and temporal profile in observation slice",
    description=(
        "Executes Phase 6 Doppler drift trajectory extraction, linear regression fitting, "
        "uncertainty estimation, temporal characterization, and optional hypothesis search / "
        "de-drift transformation on a bounded canonical observation slice. "
        "Raw source observations remain strictly immutable."
    ),
    responses={
        status.HTTP_404_NOT_FOUND: {"model": ApiErrorResponse},
        status.HTTP_413_CONTENT_TOO_LARGE: {"model": ApiErrorResponse},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"model": ApiErrorResponse},
    },
)
def analyze_observation_drift(
    request: Request,
    observation_id: str = PathParam(
        ...,
        description="Unique observation identifier UUID",
        examples=["550e8400-e29b-41d4-a716-446655440000"],
    ),
    payload: AnalysisRequestPayload | None = None,
) -> AnalysisResponse:
    """Run Doppler drift and temporal analysis on a bounded observation slice."""
    req_payload = payload or AnalysisRequestPayload()
    slice_service = get_slice_service(request)

    canonical_slice = slice_service.get_canonical_slice(
        observation_id=observation_id,
        time_start=req_payload.time_start,
        time_stop=req_payload.time_stop,
        frequency_start=req_payload.frequency_start,
        frequency_stop=req_payload.frequency_stop,
    )

    analysis_service = AnalysisService()
    result = analysis_service.analyze_canonical_slice(
        slice_obj=canonical_slice,
        config=req_payload.config,
        historical_events=req_payload.historical_events,
    )

    return AnalysisResponse(**result.model_dump())


# -----------------------------------------------------------------------------
# ARCH-001: Durable Analysis Run Execution Endpoints
# -----------------------------------------------------------------------------


@router.post(
    "/{observation_id}/runs",
    status_code=status.HTTP_201_CREATED,
    response_model=AnalysisRunRecord,
    summary="Analyse the whole observation in the background",
    description=(
        "Queues one run that scans every channel and time sample, measures drift and data quality "
        "of each signal, applies the interference rules and saves scored candidates. Poll the "
        "returned run for progress. Repeating a request returns the run that is already active."
    ),
    responses={
        status.HTTP_200_OK: {"model": AnalysisRunRecord, "description": "Existing run returned"},
        status.HTTP_404_NOT_FOUND: {"model": ApiErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ApiErrorResponse},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"model": ApiErrorResponse},
    },
)
def create_observation_analysis_run(
    request: Request,
    response: Response,
    observation_id: str = PathParam(..., description="Target observation UUID"),
    payload: CreateAnalysisRunRequest | None = None,
) -> AnalysisRunRecord:
    """Start a background run for this observation."""
    record, is_new = get_run_manager(request).start(
        observation_id,
        payload.config if payload else RunConfig(),
        payload.run_id if payload else None,
    )
    if not is_new:
        response.status_code = status.HTTP_200_OK
    return record


@router.post(
    "/{observation_id}/runs/{run_id}/cancel",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=AnalysisRunRecord,
    summary="Cancel an analysis run",
    description=(
        "Asks a run to stop. A running scan stops within about a second and saves no candidates; "
        "a finished run is returned unchanged."
    ),
    responses={status.HTTP_404_NOT_FOUND: {"model": ApiErrorResponse}},
)
def cancel_observation_analysis_run(
    request: Request,
    observation_id: str = PathParam(..., description="Target observation UUID"),
    run_id: str = PathParam(..., description="Target run UUID"),
) -> AnalysisRunRecord:
    """Request cancellation and return the current state of the run."""
    get_observation_analysis_run(request, observation_id, run_id)
    get_run_manager(request).cancel(run_id)
    return get_observation_analysis_run(request, observation_id, run_id)


@router.get(
    "/{observation_id}/runs",
    status_code=status.HTTP_200_OK,
    response_model=AnalysisRunListResponse,
    summary="List analysis execution runs for observation",
    description="Lists all durable execution runs associated with this observation.",
)
def list_observation_analysis_runs(
    request: Request,
    observation_id: str = PathParam(..., description="Target observation UUID"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> AnalysisRunListResponse:
    """List durable execution runs for observation."""
    repo = get_repository(request)
    items, total = repo.list_analysis_runs(
        observation_id=observation_id,
        limit=limit,
        offset=offset,
    )
    return AnalysisRunListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{observation_id}/runs/{run_id}",
    status_code=status.HTTP_200_OK,
    response_model=AnalysisRunRecord,
    summary="Get durable analysis execution run status",
    description="Retrieves durable execution run status, stage, and results by UUID.",
    responses={
        status.HTTP_404_NOT_FOUND: {"model": ApiErrorResponse},
    },
)
def get_observation_analysis_run(
    request: Request,
    observation_id: str = PathParam(..., description="Target observation UUID"),
    run_id: str = PathParam(..., description="Target run UUID"),
) -> AnalysisRunRecord:
    """Retrieve execution record status and lifecycle stage."""
    repo = get_repository(request)
    run_record = repo.get_analysis_run(run_id)
    if not run_record or run_record.observation_id != observation_id:
        raise AnalysisRunNotFoundError(run_id)
    return run_record
