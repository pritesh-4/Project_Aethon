"""Drift integration: calibrated on noise, sensitive to faint tones, robust to glitches."""

import numpy as np
import pytest

from app.analysis.service import AnalysisService
from app.processing.dedoppler import DriftIntegrationConfig, find_drift_tracks
from app.representation.axes import FrequencyAxisModel, TimeAxisModel

N_T, N_F = 64, 512


def _with_tone(seed: int, start: int, drift: int, sigmas: float, n_t: int = N_T) -> np.ndarray:
    data = np.random.default_rng(seed).normal(100.0, 5.0, (n_t, N_F))
    path = start + np.rint(drift * np.arange(n_t) / (n_t - 1)).astype(int)
    data[np.arange(n_t), path] += sigmas * 5.0
    return data


@pytest.mark.parametrize("family", ["gaussian", "chi2_2dof", "chi2_8dof", "8bit"])
def test_noise_yields_no_tracks(family: str) -> None:
    for seed in range(8):
        rng = np.random.default_rng(seed)
        noise = {
            "gaussian": lambda r: r.normal(100, 5, (N_T, N_F)),
            "chi2_2dof": lambda r: r.chisquare(2, (N_T, N_F)),
            "chi2_8dof": lambda r: r.chisquare(8, (N_T, N_F)),
            "8bit": lambda r: np.clip(np.rint(r.normal(96, 16, (N_T, N_F))), 0, 255),
        }[family](rng)
        assert find_drift_tracks(noise) == []


@pytest.mark.parametrize("drift", [-90, -7, 0, 40])
def test_faint_tone_is_recovered_with_its_drift(drift: int) -> None:
    """1.5 sigma per cell is invisible in any single row but clear along the path."""
    tracks = find_drift_tracks(_with_tone(3, start=200, drift=drift, sigmas=1.5))
    assert len(tracks) == 1
    assert abs(tracks[0].start_channel - 200) <= 1
    assert abs(tracks[0].drift_channels - drift) <= 1
    assert tracks[0].temporal_persistence >= 0.8


@pytest.mark.parametrize("channel", [0, 1, N_F - 1])
def test_tone_at_band_edge_is_found(channel: int) -> None:
    tracks = find_drift_tracks(_with_tone(4, start=channel, drift=0, sigmas=4.0))
    assert [t.start_channel for t in tracks] == [channel]


def test_sloping_band_is_not_a_signal() -> None:
    """Regression: the steep band of the bundled GBT sample was reported as a 14.5 sigma track."""
    slope = np.linspace(1.5, 1.0, 96)
    data = np.random.default_rng(5).normal(100.0, 2.0, (32, 96)) * slope
    assert find_drift_tracks(data) == []


def test_two_signals_are_separate_tracks() -> None:
    data = _with_tone(5, start=100, drift=30, sigmas=4.0)
    data[:, 400] += 20.0
    found = {(t.start_channel, t.drift_channels) for t in find_drift_tracks(data)}
    assert found == {(100, 30), (400, 0)}


def test_glitches_and_broadband_rows_are_not_tracks() -> None:
    data = np.random.default_rng(6).normal(100.0, 5.0, (N_T, N_F))
    data[20, 77] += 1e5  # single corrupted cell
    data[40, :] += 200.0  # broadband burst
    assert find_drift_tracks(data) == []


def test_flagged_cells_are_ignored_and_input_is_untouched() -> None:
    data = _with_tone(7, start=250, drift=0, sigmas=5.0)
    data[3, 5] = np.nan
    before = data.copy()
    mask = np.zeros(data.shape, dtype=bool)
    mask[:, 245:256] = True
    assert find_drift_tracks(data, mask=mask) == []
    assert np.array_equal(data, before, equal_nan=True)


def test_offsets_make_track_coordinates_absolute() -> None:
    track = find_drift_tracks(
        _with_tone(8, start=50, drift=10, sigmas=3.0), time_offset=640, frequency_offset=4096
    )[0]
    assert (track.time_start, track.time_stop, track.start_channel) == (640, 704, 4146)
    assert track.region()["freq_start"] <= 4146 < track.region()["freq_stop"]


@pytest.mark.parametrize(
    "data", [np.ones((4, 4)), np.full((32, 32), np.nan), np.full((32, 32), 7.0)]
)
def test_degenerate_input_returns_nothing(data: np.ndarray) -> None:
    assert find_drift_tracks(data) == []


def test_track_limit_is_respected() -> None:
    data = np.random.default_rng(9).normal(100.0, 5.0, (N_T, N_F))
    data[:, 20:500:40] += 30.0
    assert len(find_drift_tracks(data, config=DriftIntegrationConfig(max_tracks=3))) == 3


def test_analysis_follows_the_signal_not_noise_peaks() -> None:
    """Drift and persistence describe the track even when most row maxima are noise."""
    axes = (
        TimeAxisModel(sample_count=N_T, sampling_interval_seconds=2.0),
        FrequencyAxisModel(
            channel_count=N_F, reference_frequency_hz=8.4e9, channel_spacing_hz=10.0
        ),
    )
    result = AnalysisService().analyze_array(_with_tone(10, 150, 60, 2.5), "obs", *axes)
    true_rate = 60 * 10.0 / (63 * 2.0)
    assert result.track is not None
    assert result.drift_estimate.drift_rate_hz_per_s == pytest.approx(true_rate, abs=0.15)
    assert result.temporal.temporal_persistence >= 0.8

    noise = np.random.default_rng(11).normal(100.0, 5.0, (N_T, N_F))
    quiet = AnalysisService().analyze_array(noise, "obs", *axes)
    assert quiet.track is None
    assert (quiet.drift_estimate.r_squared or 0.0) < 0.3
