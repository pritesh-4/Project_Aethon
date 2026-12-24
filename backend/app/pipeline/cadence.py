"""ON/OFF comparison: look for each signal of the target pointings in every other pointing.

A transmitter on the ground reaches the receiver wherever the dish points, so a signal that
also appears while the telescope looks away from the target does not come from the target.
"""

import uuid
from collections.abc import Callable
from math import ceil, sqrt
from typing import Any

import numpy as np
from pydantic import BaseModel, Field

from app.analysis.cadence import (
    CadenceAnalysisResult,
    CadenceHit,
    CadencePointing,
    evaluate_cadence_sequence,
)
from app.analysis.exceptions import CadenceInputError
from app.candidates.schemas import Candidate, EvidenceItem, EvidenceType
from app.candidates.service import CandidateService
from app.ingestion.exceptions import ObservationNotFoundError
from app.ingestion.models import ObservationRecordInternal
from app.pipeline.scan import MAX_TILE_ROWS
from app.processing.dedoppler import (
    MIN_TIME_STEPS,
    DriftIntegrationConfig,
    find_drift_tracks,
    normalise,
    snr_threshold,
)
from app.representation.service import SliceService

SECONDS_PER_DAY: float = 86400.0
MAX_ROWS: int = 512
MAX_DRIFT_CHANNELS: int = 512
MARGIN_CHANNELS: int = 16
PADDING_CHANNELS: int = 48
# A non-detection only counts if the signal would have stood this far above the threshold
SENSITIVITY_MARGIN: float = 2.0

ReadSlice = Callable[[int, int, int, int], np.ndarray]


class Signal(BaseModel):
    """A measured signal, in absolute time and frequency."""

    frequency_hz: float
    time_s: float = Field(..., description="MJD in seconds at which it had that frequency")
    drift_hz_per_s: float
    drift_uncertainty_hz_per_s: float = 0.0
    snr: float
    duration_s: float = Field(..., description="Time over which that SNR was integrated")
    channel_width_hz: float


class PointingGrid(BaseModel):
    """Time and frequency axes of one pointing (ascending frequency)."""

    start_s: float = Field(..., description="MJD of the first sample, in seconds")
    step_s: float
    n_time: int
    first_channel_hz: float
    channel_width_hz: float
    n_freq: int


class CadenceComparison(BaseModel):
    """ON/OFF result of one candidate, with what was measured in every pointing."""

    candidate_id: str
    observation_id: str
    frequency_hz: float
    drift_rate_hz_per_s: float
    result: CadenceAnalysisResult
    hits: list[CadenceHit]
    score_before: float | None
    score_after: float | None


class CadenceReport(BaseModel):
    """ON/OFF comparison of a whole group of observations."""

    cadence_id: str
    pointings: list[CadencePointing]
    comparisons: list[CadenceComparison]
    not_compared: dict[str, str] = Field(
        default_factory=dict, description="Reason by candidate ID for signals left out"
    )


def look_for(
    signal: Signal, observation_id: str, grid: PointingGrid, read: ReadSlice, max_cells: int
) -> CadenceHit:
    """Search one pointing for a signal at the place where its drift would have taken it.

    shortcut: searches the first MAX_ROWS samples only; stack time blocks if pointings with
    faster sampling need full sensitivity.
    """

    def unusable(reason: str, **measured: float) -> CadenceHit:
        return CadenceHit(
            observation_id=observation_id, is_detected=False, unusable_reason=reason, **measured
        )

    n_t = min(grid.n_time, MAX_ROWS)
    if n_t < MIN_TIME_STEPS:
        return unusable(f"It has only {n_t} time samples; at least {MIN_TIME_STEPS} are needed.")
    df = grid.channel_width_hz
    drift = signal.drift_hz_per_s
    span_s = (n_t - 1) * grid.step_s
    gap_s = grid.start_s + span_s / 2 - signal.time_s
    middle_hz = signal.frequency_hz + drift * gap_s
    # Real drifts are not perfectly constant, so the window widens with the time between pointings
    reach = (0.5 * abs(drift) + signal.drift_uncertainty_hz_per_s) * abs(gap_s)
    margin = MARGIN_CHANNELS + ceil(reach / df)
    centre = round((middle_hz - grid.first_channel_hz) / df)
    half_path = ceil(abs(drift) * span_s / df / 2)
    max_drift = 3 * half_path + 4
    if max_drift > MAX_DRIFT_CHANNELS:
        return unusable("The signal drifts too fast to follow across this pointing.")
    if centre - half_path < 0 or centre + half_path >= grid.n_freq:
        return unusable("The signal would lie outside its frequency range.")
    half = margin + 2 * half_path + PADDING_CHANNELS
    first, last = max(0, centre - half), min(grid.n_freq, centre + half + 1)
    if (last - first) * n_t > max_cells:
        return unusable("It is too far away in time to predict where the signal would be.")

    values = read(0, n_t, first, last)
    config = DriftIntegrationConfig(
        max_drift_channels=max_drift, false_alarms_per_search=0.01, min_snr=5.0
    )
    threshold = snr_threshold(normalise(values), (2 * max_drift + 1) * (last - first), config)
    expected = signal.snr * sqrt(
        n_t * grid.step_s / signal.duration_s * signal.channel_width_hz / df
    )

    drift_tolerance = (
        0.5 * abs(drift) + signal.drift_uncertainty_hz_per_s + 2 * df / max(span_s, grid.step_s)
    )
    for track in find_drift_tracks(values, config=config, frequency_offset=first):
        track_drift = track.drift_channels * df / span_s
        track_middle = track.start_channel + track.drift_channels / 2
        if abs(track_middle - centre) <= margin and abs(track_drift - drift) <= drift_tolerance:
            return CadenceHit(
                observation_id=observation_id,
                is_detected=True,
                snr=track.integrated_snr,
                drift_rate_hz_per_s=round(track_drift, 6),
                center_freq_hz=round(grid.first_channel_hz + track_middle * df, 3),
                expected_snr=round(expected, 2),
                snr_threshold=round(threshold, 2),
            )
    if expected < threshold + SENSITIVITY_MARGIN:
        return unusable(
            f"It is not sensitive enough: the signal would reach only {expected:.1f} sigma here, "
            f"with a threshold of {threshold:.1f}.",
            expected_snr=round(expected, 2),
            snr_threshold=round(threshold, 2),
        )
    return CadenceHit(
        observation_id=observation_id,
        is_detected=False,
        expected_snr=round(expected, 2),
        snr_threshold=round(threshold, 2),
    )


def compare_signal(
    cadence_id: str,
    pointings: list[CadencePointing],
    hits: list[CadenceHit],
) -> CadenceAnalysisResult:
    """Evaluate a cadence, leaving out pointings that could not have shown the signal."""
    usable = {h.observation_id for h in hits if h.unusable_reason is None}
    result = evaluate_cadence_sequence(
        cadence_id, [p for p in pointings if p.observation_id in usable], hits
    )
    left_out = len(pointings) - len(usable)
    if left_out:
        result.explanations.append(
            f"{left_out} of {len(pointings)} pointings could not show the signal and were not "
            "counted for or against it."
        )
    return result


def run_cadence(
    on_ids: list[str],
    off_ids: list[str],
    slice_service: SliceService,
    candidate_service: CandidateService,
) -> CadenceReport:
    """Compare every candidate of the ON pointings with all other pointings and re-score it."""
    records = _load(on_ids, off_ids, slice_service)
    pointings = [
        CadencePointing(
            observation_id=r.id,
            pointing_type="ON" if r.id in on_ids else "OFF",
            source_name=r.metadata.source_name or r.original_filename,
            start_mjd=r.metadata.start_mjd or 0.0,
            start_time_utc=r.metadata.start_time_utc,
            ra_deg=r.metadata.ra_deg,
            dec_deg=r.metadata.dec_deg,
        )
        for r in records
    ]
    grids = {r.id: pointing_grid(r) for r in records}
    cadence_id = f"cad_{uuid.uuid4().hex[:12]}"
    report = CadenceReport(cadence_id=cadence_id, pointings=pointings, comparisons=[])

    for observation_id in (r.id for r in records if r.id in on_ids):
        candidates, _ = candidate_service.list_candidates(observation_id=observation_id, limit=1000)
        for candidate in candidates:
            signal = measured_signal(candidate, grids[observation_id])
            if isinstance(signal, str):
                report.not_compared[candidate.candidate_id] = signal
                continue
            hits = [
                CadenceHit(
                    observation_id=p.observation_id,
                    is_detected=True,
                    snr=signal.snr,
                    drift_rate_hz_per_s=signal.drift_hz_per_s,
                    center_freq_hz=signal.frequency_hz,
                )
                if p.observation_id == observation_id
                else look_for(
                    signal,
                    p.observation_id,
                    grids[p.observation_id],
                    _reader(slice_service, p.observation_id),
                    slice_service.settings.max_slice_cells,
                )
                for p in pointings
            ]
            result = compare_signal(cadence_id, pointings, hits)
            before = candidate.current_assessment
            after = candidate_service.set_cadence_evidence(
                candidate.candidate_id, _evidence(result, pointings, hits, observation_id)
            )
            report.comparisons.append(
                CadenceComparison(
                    candidate_id=candidate.candidate_id,
                    observation_id=observation_id,
                    frequency_hz=signal.frequency_hz,
                    drift_rate_hz_per_s=signal.drift_hz_per_s,
                    result=result,
                    hits=hits,
                    score_before=before.overall_score if before else None,
                    score_after=after.overall_score,
                )
            )
    return report


def _load(
    on_ids: list[str], off_ids: list[str], slice_service: SliceService
) -> list[ObservationRecordInternal]:
    """Fetch the observations in time order, or explain what makes the group unusable."""
    ids = [*on_ids, *off_ids]
    if len(set(ids)) != len(ids):
        raise CadenceInputError("Each observation can be used once, either as ON or as OFF.")
    records: list[ObservationRecordInternal] = []
    for observation_id in ids:
        record = slice_service.repository.get_internal_record(observation_id)
        if record is None:
            raise ObservationNotFoundError(observation_id=observation_id)
        m = record.metadata
        if None in (
            m.start_mjd,
            m.time_step_seconds,
            m.frequency_reference_mhz,
            m.channel_spacing_mhz,
            m.time_sample_count,
            m.channel_count,
        ):
            raise CadenceInputError(
                f"'{record.original_filename}' lacks a start time or a time or frequency axis, "
                "so it cannot be lined up with the others."
            )
        if observation_id in on_ids and record.last_analyzed_at is None:
            raise CadenceInputError(
                f"Analyse '{record.original_filename}' first: the comparison starts from the "
                "signals found in the ON pointings."
            )
        records.append(record)
    return sorted(records, key=lambda r: r.metadata.start_mjd or 0.0)


def pointing_grid(record: ObservationRecordInternal) -> PointingGrid:
    """Axes of an observation; a step that the file does not give is 0."""
    m = record.metadata
    n_freq = m.channel_count or 0
    first = (m.frequency_reference_mhz or 0.0) * 1e6
    step = (m.channel_spacing_mhz or 0.0) * 1e6
    return PointingGrid(
        start_s=(m.start_mjd or 0.0) * SECONDS_PER_DAY,
        step_s=m.time_step_seconds or 0.0,
        n_time=m.time_sample_count or 0,
        first_channel_hz=min(first, first + (n_freq - 1) * step),
        channel_width_hz=abs(step),
        n_freq=n_freq,
    )


def latest_drift(candidate: Candidate) -> dict[str, Any] | None:
    """What the last analysis measured along the candidate's drift track; None without a track."""
    drift = next(
        (
            e.scores_or_parameters
            for e in reversed(candidate.evidence_items)
            if e.evidence_type is EvidenceType.DRIFT
        ),
        None,
    )
    if not drift or not drift.get("integrated_snr") or drift.get("drift_rate_hz_per_s") is None:
        return None
    return drift


def measured_signal(candidate: Candidate, grid: PointingGrid) -> Signal | str:
    """The drift track last measured in the candidate's own pointing, or why there is none."""
    no_track = "It has no measured drift track; a short burst cannot be expected to repeat."
    coords = candidate.physical_coordinates
    drift = latest_drift(candidate)
    if drift is None:
        return no_track
    if any(coords.get(k) is None for k in ("freq_center_hz", "time_center_s", "duration_s")):
        return no_track
    integration_s = drift.get("integration_time_s")
    if integration_s is None:
        # Saved before this field existed. Within one tile the signal and its track are the same;
        # beyond it the saved frequency and time belong to different moments.
        if coords["duration_s"] > MAX_TILE_ROWS * grid.step_s * 1.001:
            return "An older version measured this long signal. Analyse its observation again."
        integration_s = coords["duration_s"]
    return Signal(
        frequency_hz=coords["freq_center_hz"],
        time_s=grid.start_s + coords["time_center_s"],
        drift_hz_per_s=drift["drift_rate_hz_per_s"],
        drift_uncertainty_hz_per_s=drift.get("uncertainty_hz_per_s") or 0.0,
        snr=drift["integrated_snr"],
        duration_s=integration_s,
        channel_width_hz=grid.channel_width_hz,
    )


def _reader(slice_service: SliceService, observation_id: str) -> ReadSlice:
    return lambda *bounds: slice_service.get_canonical_slice(observation_id, *bounds).values


def _evidence(
    result: CadenceAnalysisResult,
    pointings: list[CadencePointing],
    hits: list[CadenceHit],
    observation_id: str,
) -> EvidenceItem:
    return EvidenceItem(
        evidence_id=f"ev_cad_{uuid.uuid4().hex[:8]}",
        evidence_type=EvidenceType.CADENCE,
        source_observation_id=observation_id,
        producing_module="pipeline",
        method_and_version="on_off_comparison_v1",
        scores_or_parameters={
            **result.model_dump(),
            "pointings": [p.model_dump() for p in pointings],
            "hits": [h.model_dump() for h in hits],
        },
        is_supportive=result.disposition_recommendation == "ON_TARGET_ONLY",
        quality_or_limitations=" ".join(result.explanations),
    )
