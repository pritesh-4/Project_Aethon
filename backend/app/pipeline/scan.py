"""Whole-observation scan: overlapping tiles, linked hits, one measurement per hit."""

from collections.abc import Callable, Iterable

import numpy as np
from pydantic import BaseModel, Field, model_validator

from app.analysis.config import AnalysisPipelineConfig
from app.analysis.schemas import AnalysisResult
from app.analysis.service import AnalysisService
from app.detection.config import DetectionPipelineConfig
from app.detection.regions import merge_anomalous_windows
from app.detection.schemas import AnomalousRegion
from app.detection.service import DetectionService
from app.processing.dedoppler import DriftTrack
from app.processing.models import RfiAssessmentReport
from app.processing.pipeline import run_processing_pipeline
from app.representation.axes import FrequencyAxisModel, TimeAxisModel
from app.representation.service import SliceService

MAX_TILE_ROWS: int = 512
HIT_PADDING_CHANNELS: int = 64
# Whole files hold 10^5 windows; pure noise reached 1.6 x the single-window threshold
MIN_BURST_STRENGTH: float = 1.75

Tile = tuple[int, int, int, int]


class ScanCancelledError(Exception):
    """Raised between tiles when the caller asks the scan to stop."""


class Hit(BaseModel):
    """One distinct signal found in the observation, before any candidate exists."""

    region: dict[str, int] = Field(..., description="Half-open index bounds of the whole signal")
    track: DriftTrack | None = Field(
        default=None, description="Strongest drift track; None for bursts and broadband events"
    )
    detection: AnomalousRegion | None = Field(
        default=None,
        description="Most anomalous window; None if a region picked by hand passed every detector",
    )
    window_count: int = Field(..., description="Flagged windows that belong to the signal")
    strength: float = Field(..., description="Detection statistic divided by its threshold")

    @model_validator(mode="after")
    def _drop_chance_path(self) -> "Hit":
        """Without a track, the paths that happen to cross the window say nothing about drift."""
        if self.track is None and self.detection is not None:
            self.detection = self.detection.model_copy(update={"drift_integration_evidence": None})
        return self


class ScanResult(BaseModel):
    """Everything the scan found, including what it did not turn into hits."""

    hits: list[Hit] = Field(default_factory=list, description="Hits, strongest first")
    time_axis: TimeAxisModel
    frequency_axis: FrequencyAxisModel
    tiles_scanned: int = 0
    windows_evaluated: int = 0
    windows_flagged: int = 0
    unconfirmed_windows: int = Field(
        default=0, description="Flagged windows too weakly supported to become hits"
    )
    non_finite_fraction: float = 0.0
    drift_range_searched: dict[str, float] | None = Field(
        default=None, description="Drift rates in Hz/s the search covered, if it ran on known axes"
    )
    warnings: list[str] = Field(default_factory=list)


def starts(length: int, size: int, overlap: int) -> list[int]:
    """Start indices of overlapping blocks that together cover [0, length)."""
    if size >= length:
        return [0]
    return [*range(0, length - size, size - overlap), length - size]


def plan_tiles(
    n_time: int, n_freq: int, max_cells: int, config: DetectionPipelineConfig
) -> list[Tile]:
    """Cover the observation with tiles that overlap enough to lose nothing at the seams."""
    window = config.window
    rows = min(n_time, MAX_TILE_ROWS)
    cols = min(n_freq, max(window.freq_size, max_cells // rows))
    time_overlap = min(window.time_size - window.time_stride, rows - 1)
    # A path may move max_drift_channels within a tile, so that is the overlap that keeps it whole
    freq_overlap = min(config.drift_integration.max_drift_channels, cols // 2)
    return [
        (t, min(n_time, t + rows), f, min(n_freq, f + cols))
        for t in starts(n_time, rows, time_overlap)
        for f in starts(n_freq, cols, freq_overlap)
    ]


def _drift_range(
    tile: Tile, config: DetectionPipelineConfig, step_s: float | None, width_hz: float | None
) -> dict[str, float] | None:
    """Fastest drift searched, and the fastest one whose power is not smeared over channels."""
    drift = config.drift_integration
    rows, cols = tile[1] - tile[0], tile[3] - tile[2]
    if not drift.enabled or not step_s or not width_hz or rows < 2:
        return None
    per_step = abs(width_hz) / step_s
    fastest = min(drift.max_drift_channels, cols - 1) / (rows - 1) * per_step
    return {
        "max_hz_per_s": round(fastest, 6),
        "full_strength_up_to_hz_per_s": round(min(fastest, per_step), 6),
    }


def scan_observation(
    slice_service: SliceService,
    observation_id: str,
    n_time: int,
    n_freq: int,
    config: DetectionPipelineConfig | None = None,
    on_progress: Callable[[float], None] = lambda fraction: None,
    should_cancel: Callable[[], bool] = lambda: False,
) -> ScanResult:
    """Run every detector over the whole observation and link the results into hits."""
    cfg = (config or DetectionPipelineConfig()).model_copy(
        update={"merge_overlapping_regions": False}
    )
    detector = DetectionService()
    tiles = plan_tiles(n_time, n_freq, slice_service.settings.max_slice_cells, cfg)

    regions: dict[str, AnomalousRegion] = {}
    tracks: list[DriftTrack] = []
    evaluated = non_finite = cells = full_tiles = 0
    warnings: list[str] = []
    for done, (t0, t1, f0, f1) in enumerate(tiles):
        if should_cancel():
            raise ScanCancelledError
        tile = slice_service.get_canonical_slice(observation_id, t0, t1, f0, f1)
        cells += tile.values.size
        non_finite += int(np.count_nonzero(~np.isfinite(tile.values)))
        result = detector.analyze_canonical_slice(tile, config=cfg)
        evaluated += result.total_windows_evaluated
        tracks += result.tracks
        full_tiles += len(result.tracks) >= cfg.drift_integration.max_tracks
        for region in result.anomalous_regions:
            regions.setdefault(region.window.window_id, region)
        warnings += [w for w in tile.warnings if w not in warnings]
        on_progress((done + 1) / len(tiles))

    if full_tiles:
        warnings.append(
            f"{full_tiles} of {len(tiles)} tiles reached the limit of "
            f"{cfg.drift_integration.max_tracks} tracks; weaker signals there may be missing."
        )
    hits, single = link_hits(list(regions.values()), tracks, cfg)
    spikes = _dc_spikes(hits, n_freq)
    if spikes:
        hits = [h for h in hits if id(h) not in spikes]
        warnings.append(
            f"{len(spikes)} evenly spaced spikes at the centres of the receiver's coarse channels "
            "were left out: they come from the instrument, not the sky."
        )
    return ScanResult(
        hits=sorted(hits, key=lambda h: h.strength, reverse=True),
        time_axis=tile.time_axis,
        frequency_axis=tile.frequency_axis,
        tiles_scanned=len(tiles),
        windows_evaluated=evaluated,
        windows_flagged=len(regions),
        unconfirmed_windows=single,
        non_finite_fraction=round(non_finite / max(1, cells), 6),
        drift_range_searched=_drift_range(
            tiles[0],
            cfg,
            tile.time_axis.sampling_interval_seconds,
            tile.frequency_axis.channel_spacing_hz,
        ),
        warnings=warnings,
    )


def link_hits(
    regions: list[AnomalousRegion], tracks: list[DriftTrack], cfg: DetectionPipelineConfig
) -> tuple[list[Hit], int]:
    """Group tile-level results into distinct signals."""
    hits: list[Hit] = []
    on_track: set[str] = set()
    # Power confined to a few rows is a burst: many different paths cross it equally well
    lasting = [t for t in tracks if t.is_lasting]
    for group in _group_tracks(lasting):
        members = [r for r in regions if any(_is_near(r, t, margin=0) for t in group)]
        on_track.update(
            r.window.window_id
            for r in regions
            if any(_is_near(r, t, margin=cfg.window.freq_stride) for t in group)
        )
        if not members:
            continue  # every window the track crosses was unusable
        best = max(group, key=lambda t: t.integrated_snr)
        boxes = [t.region() for t in group]
        hits.append(
            Hit(
                region={
                    "time_start": min(b["time_start"] for b in boxes),
                    "time_stop": max(b["time_stop"] for b in boxes),
                    "freq_start": min(b["freq_start"] for b in boxes),
                    "freq_stop": max(b["freq_stop"] for b in boxes),
                },
                track=best,
                detection=_strongest(members),
                window_count=len(members),
                strength=round(best.integrated_snr / best.snr_threshold, 4),
            )
        )

    rest = [r for r in regions if r.window.window_id not in on_track]
    agreed = {r.window.window_id: r for r in rest if _is_burst(r)}
    for merged in merge_anomalous_windows(list(agreed.values())):
        best_window = _strongest(agreed[w] for w in merged.contributing_window_ids)
        evidence = best_window.baseline_evidence
        assert evidence is not None
        hits.append(
            Hit(
                region={
                    "time_start": merged.time_start,
                    "time_stop": merged.time_stop,
                    "freq_start": merged.freq_start,
                    "freq_stop": merged.freq_stop,
                },
                detection=best_window,
                window_count=len(merged.contributing_window_ids),
                strength=round(evidence.anomaly_score / evidence.threshold_used, 4),
            )
        )
    return hits, len(rest) - len(agreed)


def _dc_spikes(hits: list[Hit], n_freq: int) -> set[int]:
    """Ids of hits that are DC offsets of a power-of-two coarse channelisation.

    Such a spectrometer leaves one stationary spike in the middle of every coarse channel.
    """
    stationary = [h for h in hits if h.track and abs(h.track.drift_channels) <= 1]
    for power in range(6, 24):
        width = 2**power
        if width * 3 > n_freq:
            break
        centred = [
            h
            for h in stationary
            if h.track and h.track.start_channel % width in (width // 2 - 1, width // 2)
        ]
        if len(centred) >= max(3, n_freq // width // 2):
            return {id(h) for h in centred}
    return set()


def _is_burst(region: AnomalousRegion) -> bool:
    """A window without a lasting track needs strong or independently confirmed evidence."""
    baseline, forest = region.baseline_evidence, region.isolation_forest_evidence
    if baseline is None or not baseline.is_anomalous or region.is_dim_and_constant:
        return False
    if region.drift_integration_evidence is not None:
        return True
    strength = baseline.anomaly_score / baseline.threshold_used
    return forest is not None and forest.is_anomalous and strength >= MIN_BURST_STRENGTH


def _strongest(regions: Iterable[AnomalousRegion]) -> AnomalousRegion:
    return max(
        regions, key=lambda r: r.baseline_evidence.anomaly_score if r.baseline_evidence else 0.0
    )


def _is_near(region: AnomalousRegion, track: DriftTrack, margin: int) -> bool:
    """True if the track passes within `margin` channels of the window."""
    w = region.window
    first = max(w.time_start, track.time_start)
    last = min(w.time_stop, track.time_stop) - 1
    if last < first:
        return False
    ends = (_channel_at(track, first), _channel_at(track, last))
    reach = track.half_width_channels + margin
    return min(ends) - reach < w.freq_stop and max(ends) + reach >= w.freq_start


def _channel_at(track: DriftTrack, time_index: int) -> float:
    span = max(1, track.time_stop - track.time_start - 1)
    return track.start_channel + track.drift_channels * (time_index - track.time_start) / span


def _group_tracks(tracks: list[DriftTrack]) -> list[list[DriftTrack]]:
    """Join the same signal seen twice in a tile overlap or continuing in the next time block."""
    groups: list[list[DriftTrack]] = []
    for track in sorted(tracks, key=lambda t: (t.time_start, t.start_channel)):
        matches = [g for g in groups if any(_is_same_signal(track, other) for other in g)]
        groups = [g for g in groups if g not in matches]
        groups.append([track, *(t for g in matches for t in g)])
    return groups


def _is_same_signal(a: DriftTrack, b: DriftTrack) -> bool:
    first = max(a.time_start, b.time_start)
    last = min(a.time_stop, b.time_stop)
    if last < first:
        return False
    tolerance = a.half_width_channels + b.half_width_channels + 2
    return all(
        abs(_channel_at(a, t) - _channel_at(b, t)) <= tolerance
        for t in (first, max(first, last - 1))
    )


def measure_hit(
    slice_service: SliceService,
    observation_id: str,
    hit: Hit,
    time_axis: TimeAxisModel,
    frequency_axis: FrequencyAxisModel,
    config: AnalysisPipelineConfig | None = None,
) -> tuple[AnalysisResult, RfiAssessmentReport]:
    """Measure drift, persistence and data quality in a strip around one hit."""
    cfg = config or AnalysisPipelineConfig()
    box = hit.track.region() if hit.track else hit.region
    t0 = box["time_start"]
    t1 = min(box["time_stop"], t0 + cfg.max_time_steps)
    max_cols = min(cfg.max_channels, slice_service.settings.max_slice_cells // (t1 - t0))
    centre = (box["freq_start"] + box["freq_stop"]) // 2
    half = min(
        max_cols // 2, (box["freq_stop"] - box["freq_start"] + 1) // 2 + HIT_PADDING_CHANNELS
    )
    strip = slice_service.get_canonical_slice(
        observation_id,
        t0,
        t1,
        max(0, centre - half),
        min(frequency_axis.channel_count, centre + half),
    )
    quality = run_processing_pipeline(strip.values, observation_id, time_axis, frequency_axis)
    analysis = AnalysisService().analyze_canonical_slice(
        strip, config=cfg, track=hit.track, search_track=False
    )
    return analysis, quality.rfi_report
