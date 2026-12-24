"""One analysis run: scan, measure, apply interference rules, score, save candidates."""

import time
from collections.abc import Callable, Collection
from typing import Any

from app.analysis.rfi_rules import evaluate_terrestrial_rfi_rules
from app.analysis.schemas import AnalysisResult
from app.candidates.exceptions import IneligibleDetectionError
from app.candidates.schemas import Candidate
from app.candidates.scoring import CandidateScoringConfig
from app.candidates.service import CandidateService
from app.detection.service import DetectionService
from app.ingestion.exceptions import ObservationNotFoundError
from app.ingestion.models import ObservationRecordInternal
from app.pipeline.config import RunConfig
from app.pipeline.scan import (
    HIT_PADDING_CHANNELS,
    Hit,
    ScanCancelledError,
    measure_hit,
    scan_observation,
)
from app.processing.models import RfiAssessmentReport
from app.representation.axes import FrequencyAxisModel, TimeAxisModel
from app.representation.exceptions import (
    InvalidSliceBoundsError,
    RepresentationError,
    UnsupportedSliceLayoutError,
)
from app.representation.models import CanonicalSlice
from app.representation.service import SliceService
from app.schemas.observations import is_synthetic_source

SCAN_SHARE: float = 0.75
DISPLAY_ROWS: int = 1024
# Two sidebands around a carrier are how ordinary modulation looks, not a clock comb
MIN_CARRIERS_FOR_COMB: int = 3


def execute_run(
    observation: ObservationRecordInternal,
    run_id: str,
    config: RunConfig,
    slice_service: SliceService,
    candidate_service: CandidateService,
    on_progress: Callable[[str, float], None] = lambda stage, fraction: None,
    should_cancel: Callable[[], bool] = lambda: False,
) -> tuple[dict[str, Any], list[str], list[str]]:
    """Analyse one observation from file to scored candidates.

    Nothing is saved until every hit is measured, so a cancelled run leaves no candidates.

    Returns:
        (results summary, candidate ids, warnings)
    """
    started = time.monotonic()
    n_time = observation.metadata.time_sample_count or 0
    n_freq = observation.metadata.channel_count or 0
    if n_time < 2 or n_freq < 2:
        raise UnsupportedSliceLayoutError(
            f"Observation has {n_time} time samples and {n_freq} channels; nothing to analyse."
        )

    scan = scan_observation(
        slice_service,
        observation.id,
        n_time,
        n_freq,
        config=config.detection,
        on_progress=lambda f: on_progress("scanning", SCAN_SHARE * f),
        should_cancel=should_cancel,
    )
    promoted = scan.hits[: config.max_candidates]
    warnings = list(scan.warnings)
    if len(scan.hits) > len(promoted):
        warnings.append(
            f"{len(scan.hits)} signals were found; only the {len(promoted)} strongest became "
            "candidates. Raise max_candidates to keep more."
        )

    measured: list[tuple[Hit, AnalysisResult, RfiAssessmentReport]] = []
    for index, hit in enumerate(promoted):
        if should_cancel():
            raise ScanCancelledError
        analysis, quality = measure_hit(
            slice_service,
            observation.id,
            hit,
            scan.time_axis,
            scan.frequency_axis,
            config.analysis,
        )
        measured.append((hit, analysis, quality))
        on_progress("measuring", SCAN_SHARE + (0.95 - SCAN_SHARE) * (index + 1) / len(promoted))

    on_progress("scoring", 0.95)
    # All hits, not only the promoted ones, can reveal a comb
    carriers = [c for h in scan.hits if (c := _coordinates(h, scan.time_axis, scan.frequency_axis))]
    synthetic = is_synthetic_source(observation.metadata, observation.provenance)
    hits_summary: list[dict[str, Any]] = []
    candidate_ids: list[str] = []
    for hit, analysis, quality in measured:
        try:
            candidate = save_hit(
                candidate_service,
                observation.id,
                hit,
                analysis,
                quality,
                coordinates=_coordinates(hit, scan.time_axis, scan.frequency_axis),
                carriers_hz=[c["freq_center_hz"] for c in carriers],
                run_id=run_id,
                apply_rfi_rules=config.apply_rfi_rules,
                is_synthetic=synthetic,
                exclude_candidate_ids=candidate_ids,
            )
        except IneligibleDetectionError as exc:
            warnings.append(f"One signal did not become a candidate. {exc.message}")
            continue
        candidate_ids.append(candidate.candidate_id)
        drift = analysis.drift_estimate
        hits_summary.append(
            {
                "candidate_id": candidate.candidate_id,
                "region": hit.region,
                "strength": hit.strength,
                "integrated_snr": hit.track.integrated_snr if hit.track else None,
                "drift_rate_hz_per_s": drift.drift_rate_hz_per_s if hit.track else None,
                "drift_uncertainty_hz_per_s": drift.uncertainty_hz_per_s if hit.track else None,
                "temporal_persistence": analysis.temporal.temporal_persistence,
                "flagged_fraction": quality.flagged_fraction,
            }
        )

    summary: dict[str, Any] = {
        "tiles_scanned": scan.tiles_scanned,
        "cells_scanned": n_time * n_freq,
        "windows_evaluated": scan.windows_evaluated,
        "windows_flagged": scan.windows_flagged,
        "unconfirmed_windows": scan.unconfirmed_windows,
        "non_finite_fraction": scan.non_finite_fraction,
        "drift_range_searched": scan.drift_range_searched,
        "hits_found": len(scan.hits),
        "hits_not_promoted": len(scan.hits) - len(promoted),
        "candidates_saved": len(candidate_ids),
        "is_synthetic": synthetic,
        "duration_seconds": round(time.monotonic() - started, 2),
        "hits": hits_summary,
    }
    return summary, candidate_ids, warnings


def save_hit(
    candidate_service: CandidateService,
    observation_id: str,
    hit: Hit,
    analysis: AnalysisResult,
    quality: RfiAssessmentReport,
    coordinates: dict[str, float],
    carriers_hz: list[float],
    run_id: str | None,
    apply_rfi_rules: bool = True,
    is_synthetic: bool = False,
    scoring_config: CandidateScoringConfig | None = None,
    exclude_candidate_ids: Collection[str] = (),
) -> Candidate:
    """Turn one measured hit into a scored candidate with its full evidence."""
    rules = None
    if apply_rfi_rules:
        frequency = coordinates.get("freq_center_hz")
        others = [f for f in carriers_hz if f != frequency]
        rules = evaluate_terrestrial_rfi_rules(
            candidate_id=run_id or observation_id,
            frequency_hz=frequency,
            drift_rate_hz_per_s=analysis.drift_estimate.drift_rate_hz_per_s if hit.track else None,
            drift_uncertainty_hz_per_s=analysis.drift_estimate.uncertainty_hz_per_s,
            bandwidth_hz=coordinates.get("bandwidth_hz"),
            duration_s=coordinates.get("duration_s"),
            associated_carrier_frequencies_hz=others
            if len(others) >= MIN_CARRIERS_FOR_COMB
            else None,
        )
    candidate, _ = candidate_service.create_or_group_candidate(
        observation_id=observation_id,
        target_region=hit.region,
        detection=hit.detection,
        analysis_result=analysis,
        rfi_report=quality,
        rfi_rules=rules,
        physical_coordinates=dict(coordinates),
        scoring_config=scoring_config,
        is_synthetic=is_synthetic,
        run_id=run_id,
        exclude_candidate_ids=exclude_candidate_ids,
    )
    return candidate


def save_region(
    observation: ObservationRecordInternal | None,
    observation_id: str,
    region: dict[str, int],
    slice_service: SliceService,
    candidate_service: CandidateService,
    scoring_config: CandidateScoringConfig | None = None,
    is_synthetic: bool = False,
) -> Candidate:
    """Create a candidate for a region picked by hand, measuring its evidence from the file."""
    if observation is None:
        raise ObservationNotFoundError(observation_id=observation_id)
    n_time = observation.metadata.time_sample_count or 0
    n_freq = observation.metadata.channel_count or 0
    if region["time_stop"] > n_time or region["freq_stop"] > n_freq:
        raise InvalidSliceBoundsError(
            f"Region ends at time {region['time_stop']}, channel {region['freq_stop']}, outside "
            f"the observation ({n_time} samples, {n_freq} channels)."
        )

    strip = slice_service.get_canonical_slice(
        observation_id,
        region["time_start"],
        region["time_stop"],
        max(0, region["freq_start"] - HIT_PADDING_CHANNELS),
        min(n_freq, region["freq_stop"] + HIT_PADDING_CHANNELS),
    )
    result = DetectionService().analyze_canonical_slice(strip)

    def overlaps(freq_start: int, freq_stop: int) -> bool:
        return freq_start < region["freq_stop"] and freq_stop > region["freq_start"]

    hit = Hit(
        region=region,
        track=max(
            (
                t
                for t in result.tracks
                if t.is_lasting and overlaps(t.region()["freq_start"], t.region()["freq_stop"])
            ),
            key=lambda t: t.integrated_snr,
            default=None,
        ),
        detection=max(
            (
                r
                for r in result.anomalous_regions
                if overlaps(r.window.freq_start, r.window.freq_stop)
            ),
            key=lambda r: r.baseline_evidence.anomaly_score if r.baseline_evidence else 0.0,
            default=None,
        ),
        window_count=0,
        strength=0.0,
    )
    analysis, quality = measure_hit(
        slice_service, observation_id, hit, strip.time_axis, strip.frequency_axis
    )
    return save_hit(
        candidate_service,
        observation_id,
        hit,
        analysis,
        quality,
        coordinates=_coordinates(hit, strip.time_axis, strip.frequency_axis),
        carriers_hz=[],
        run_id=None,
        is_synthetic=is_synthetic
        or is_synthetic_source(observation.metadata, observation.provenance),
        scoring_config=scoring_config,
    )


def candidate_spectrogram(
    candidate: Candidate, slice_service: SliceService
) -> CanonicalSlice | None:
    """The data around a candidate for display, or None if its file cannot be read any more."""
    region = candidate.target_region
    try:
        record = slice_service.repository.get_internal_record(candidate.source_observation_ids[0])
        if record is None:
            return None
        n_time = record.metadata.time_sample_count or 0
        n_freq = record.metadata.channel_count or 0
        t0, t1 = region["time_start"], min(region["time_stop"], n_time)
        t1 = min(t1, t0 + DISPLAY_ROWS)
        width = region["freq_stop"] - region["freq_start"]
        half = min(
            max(HIT_PADDING_CHANNELS, width),
            slice_service.settings.max_slice_cells // max(1, t1 - t0) // 2,
        )
        centre = (region["freq_start"] + region["freq_stop"]) // 2
        return slice_service.get_canonical_slice(
            record.id, t0, t1, max(0, centre - half), min(n_freq, centre + half)
        )
    except RepresentationError:
        return None


def _coordinates(
    hit: Hit, time_axis: TimeAxisModel, frequency_axis: FrequencyAxisModel
) -> dict[str, float]:
    """Physical centre, width and duration of a hit; unknown axes leave their keys out.

    A signal longer than one tile is linked from several tracks. The centre frequency and time
    both belong to the measured one, because a drifting signal has that frequency only then.
    The duration is that of the whole signal.
    """
    region = hit.region
    out: dict[str, float] = {}
    spacing = frequency_axis.channel_spacing_hz
    if spacing is not None and frequency_axis.reference_frequency_hz is not None:
        centre = (region["freq_start"] + region["freq_stop"] - 1) / 2
        width = region["freq_stop"] - region["freq_start"]
        if hit.track:
            centre = hit.track.start_channel + hit.track.drift_channels / 2
            width = 2 * hit.track.half_width_channels + 1
        out["freq_center_hz"] = round(frequency_axis.reference_frequency_hz + centre * spacing, 3)
        out["bandwidth_hz"] = round(width * spacing, 3)
    step = time_axis.sampling_interval_seconds
    if step is not None:
        middle = (region["time_start"] + region["time_stop"]) / 2
        if hit.track:
            middle = (hit.track.time_start + hit.track.time_stop - 1) / 2
        out["time_center_s"] = round(middle * step, 6)
        out["duration_s"] = round((region["time_stop"] - region["time_start"]) * step, 6)
    return out
