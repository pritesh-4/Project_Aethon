"""Whole-observation scan: full coverage, no seam losses, one hit per signal."""

import asyncio
from pathlib import Path

import numpy as np
import pytest
from fastapi import UploadFile

from app.core.config import Settings
from app.detection.config import DetectionPipelineConfig
from app.ingestion.service import IngestionService
from app.pipeline.scan import (
    ScanCancelledError,
    ScanResult,
    measure_hit,
    plan_tiles,
    scan_observation,
)
from app.representation.service import SliceService
from app.storage.repository import ObservationRepository
from tests.helpers import create_synthetic_filterbank

DF_HZ = 2.8
DT_S = 1.0


def _scan(
    tmp_path: Path, values: np.ndarray, max_cells: int = 40_000
) -> tuple[SliceService, str, ScanResult]:
    path = create_synthetic_filterbank(
        tmp_path / "scan.fil", fch1=8420.0, foff=-DF_HZ / 1e6, tsamp=DT_S, values=values
    )
    settings = Settings(max_slice_cells=max_cells)
    repo = ObservationRepository(Path(settings.db_path), Path(settings.observations_dir))
    with path.open("rb") as handle:
        upload = UploadFile(handle, filename="scan.fil")
        record = asyncio.run(IngestionService(settings, repo).ingest_file(upload))
    service = SliceService(repo, settings)
    return service, record.id, scan_observation(service, record.id, *values.shape)


def _noise(n_time: int, n_freq: int, seed: int = 0) -> np.ndarray:
    return np.random.default_rng(seed).normal(100.0, 5.0, (n_time, n_freq))


def _add_tone(data: np.ndarray, start: int, drift_per_step: float, sigmas: float) -> None:
    rows = np.arange(data.shape[0])
    data[rows, start + np.rint(drift_per_step * rows).astype(int)] += sigmas * 5.0


@pytest.mark.parametrize("shape", [(16, 16), (16, 5000), (40, 700), (1300, 90), (9, 33)])
def test_tiles_cover_every_cell_within_the_limit(shape: tuple[int, int]) -> None:
    covered = np.zeros(shape, dtype=bool)
    for t0, t1, f0, f1 in plan_tiles(*shape, 40_000, DetectionPipelineConfig()):
        assert (t1 - t0) * (f1 - f0) <= 40_000
        covered[t0:t1, f0:f1] = True
    assert covered.all()


def test_noise_only_file_yields_no_hits(tmp_path: Path) -> None:
    _, _, result = _scan(tmp_path, _noise(64, 4096))
    assert result.tiles_scanned > 1
    assert result.hits == []


def test_signals_far_from_the_first_slice_are_found_once_each(tmp_path: Path) -> None:
    """Regression: only the first 64x256 cells used to be examined."""
    data = _noise(64, 4096, seed=1)
    expected = {3000: 0.5, 1500: -0.3, 624: 0.0}  # 624 sits exactly on a tile seam
    for start, drift in expected.items():
        _add_tone(data, start, drift, sigmas=3.0)
    service, obs_id, result = _scan(tmp_path, data)

    found = {hit.track.start_channel: hit for hit in result.hits if hit.track}
    assert len(result.hits) == 3
    for start, drift in expected.items():
        nearest = min(found, key=lambda channel: abs(channel - start))
        assert abs(nearest - start) <= 1
        analysis, quality = measure_hit(
            service, obs_id, found[nearest], result.time_axis, result.frequency_axis
        )
        assert analysis.drift_estimate.drift_rate_hz_per_s == pytest.approx(
            drift * DF_HZ / DT_S, abs=0.05
        )
        assert analysis.temporal.temporal_persistence >= 0.8
        assert quality.flagged_fraction < 0.2


def test_signal_spanning_time_blocks_is_one_hit(tmp_path: Path) -> None:
    data = _noise(1100, 128, seed=2)
    _add_tone(data, 40, 0.05, sigmas=2.0)
    _, _, result = _scan(tmp_path, data, max_cells=70_000)
    assert len(result.hits) == 1
    assert result.hits[0].region["time_start"] == 0
    assert result.hits[0].region["time_stop"] == 1100


def test_short_burst_is_reported_without_a_track(tmp_path: Path) -> None:
    data = _noise(128, 512, seed=3)
    data[60:66, 300:306] += 40.0
    _, _, result = _scan(tmp_path, data)
    assert len(result.hits) == 1
    region = result.hits[0].region
    assert region["time_start"] <= 60 < 66 <= region["time_stop"]
    assert region["freq_start"] <= 300 < 306 <= region["freq_stop"]


def test_scan_reports_progress_and_can_be_cancelled(tmp_path: Path) -> None:
    service, obs_id, _ = _scan(tmp_path, _noise(32, 4096))
    seen: list[float] = []
    with pytest.raises(ScanCancelledError):
        scan_observation(
            service, obs_id, 32, 4096, on_progress=seen.append, should_cancel=lambda: len(seen) >= 2
        )
    assert seen == sorted(seen) and len(seen) == 2


def test_receiver_dc_spikes_are_left_out_and_reported(tmp_path: Path) -> None:
    """Regression: on a real Green Bank file the 64 strongest hits were DC spikes."""
    data = _noise(32, 2048, seed=4)
    data[:, 128::256] += 200.0
    _add_tone(data, 700, 0.6, sigmas=4.0)
    _, _, result = _scan(tmp_path, data)
    assert [h.track.start_channel for h in result.hits if h.track] == [700]
    assert any("8 evenly spaced spikes" in w for w in result.warnings)
