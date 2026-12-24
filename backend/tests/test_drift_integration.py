"""Drift integration: calibrated on noise, sensitive to faint tones, robust to glitches."""

import numpy as np
import pytest

from app.analysis.service import AnalysisService
from app.detection.config import DetectionPipelineConfig
from app.detection.service import DetectionService
from app.pipeline.scan import Hit, link_hits, plan_tiles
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


def _receiver_noise(seed: int, n_t: int, n_f: int, kind: str) -> np.ndarray:
    """Signal-free power whose noise grows with the receiver's gain."""
    x = np.linspace(0, 1, n_f)
    gain = {"rolloff": 0.2 + 0.8 * np.exp(-(((x - 0.5) / 0.28) ** 4)), "slope": 1 + 2 * x}[kind]
    return np.random.default_rng(seed).chisquare(20, (n_t, n_f)) * gain


@pytest.mark.parametrize("kind", ["rolloff", "slope"])
@pytest.mark.parametrize("n_t", [16, 128])
def test_uneven_receiver_gain_makes_no_tracks(kind: str, n_t: int) -> None:
    for seed in range(5):
        assert find_drift_tracks(_receiver_noise(seed, n_t, 1024, kind)) == []


@pytest.mark.parametrize("n_t", [8, 12, 16])
def test_few_time_samples_make_no_noisy_tracks(n_t: int) -> None:
    for seed in range(20):
        assert find_drift_tracks(np.random.default_rng(seed).normal(0, 1, (n_t, 1024))) == []


def test_signals_do_not_raise_their_own_noise_level() -> None:
    noise = np.random.default_rng(12).normal(100.0, 5.0, (64, 1024))
    carrier, noisy_carrier, comb = noise.copy(), noise.copy(), noise.copy()
    carrier[:, 500] += 15.0
    noisy_carrier[:, 500:505] *= 1.2  # power that fluctuates more, not only stands higher
    comb[:, 400:640:12] += 15.0
    # A constant offset of 3 sigma over 64 rows sums to 24 sigma
    assert find_drift_tracks(carrier)[0].integrated_snr == pytest.approx(24, abs=2.5)
    assert find_drift_tracks(noisy_carrier)[0].integrated_snr > 25
    assert find_drift_tracks(comb)[-1].integrated_snr > 20


def test_a_masked_block_does_not_disturb_the_noise_level_beside_it() -> None:
    data = _receiver_noise(3, 64, 1024, "slope")
    data[:, 480:600] = np.nan
    assert find_drift_tracks(data) == []


@pytest.mark.parametrize("width", [3, 15])
def test_a_burst_has_no_lasting_track(width: int) -> None:
    lasting = 0
    for seed in range(25):
        data = np.random.default_rng(seed).normal(10.0, 1.0, (64, 512))
        data[30:36, 200 : 200 + width] += 90.0 / width
        lasting += any(t.is_lasting for t in find_drift_tracks(data))
    assert lasting <= 1


@pytest.mark.parametrize("pattern", ["steady", "second half", "blink"])
def test_intermittent_signals_keep_their_track(pattern: str) -> None:
    rows = np.arange(64)
    on = {"steady": rows >= 0, "second half": rows >= 32, "blink": (rows // 8) % 2 == 0}[pattern]
    kept = 0
    for seed in range(20):
        data = np.random.default_rng(seed).normal(10.0, 1.0, (64, 512))
        data[rows, 200 + np.rint(20 * rows / 63).astype(int)] += 2.5 * on
        tracks = [t for t in find_drift_tracks(data) if t.is_lasting]
        kept += any(abs(t.drift_channels - 20) <= 3 for t in tracks)
    assert kept >= 19


def test_a_burst_has_no_measured_drift() -> None:
    data = np.random.default_rng(1).normal(10.0, 1.0, (64, 512))
    data[30:36, 200:215] += 6.0
    result = AnalysisService().analyze_array(
        data, "burst", TimeAxisModel(64, 1.0), FrequencyAxisModel(512, 1.42e9, 1000.0)
    )
    fit = result.drift_estimate
    assert result.track is None
    assert fit.drift_rate_hz_per_s is None
    assert fit.drift_rate_index_slope is None
    assert fit.uncertainty_hz_per_s is None


@pytest.mark.parametrize("n_t", [16, 64])
def test_quoted_drift_uncertainty_covers_the_real_error(n_t: int) -> None:
    """Regression: a slow drift that stayed in few channels was quoted as exact."""
    rows, width_hz, covered = np.arange(n_t), 3.0, 0
    axes = TimeAxisModel(n_t, 1.0), FrequencyAxisModel(256, 1.42e9, width_hz)
    for seed in range(60):
        rng = np.random.default_rng(seed)
        rate, start = rng.uniform(-0.2, 0.2), 100 + rng.uniform(-0.5, 0.5)
        data = rng.normal(0.0, 1.0, (n_t, 256))
        data[rows, np.rint(start + rate * rows / width_hz).astype(int)] += 12.0
        fit = AnalysisService().analyze_array(data, "slow", *axes).drift_estimate
        assert fit.drift_rate_hz_per_s is not None and fit.uncertainty_hz_per_s is not None
        assert fit.uncertainty_hz_per_s > 0
        covered += abs(fit.drift_rate_hz_per_s - rate) <= 2 * fit.uncertainty_hz_per_s
    assert covered >= 57  # 95% within two standard errors


@pytest.mark.parametrize("n_time", [16, 64])
@pytest.mark.parametrize("drift", [0, 8, 20, 60])
@pytest.mark.parametrize("height", [200.0, 2000.0, 20000.0])
def test_very_strong_signals_keep_their_drift(n_time: int, drift: int, height: float) -> None:
    """Regression: clipping gave a strong steady carrier with leakage a drift, or no track."""
    rows = np.arange(n_time)
    path = 200 + np.rint(drift * rows / (n_time - 1)).astype(int)
    for seed in range(2):
        data = np.random.default_rng(seed).normal(100.0, 1.0, (n_time, 488))
        for k in range(-60, 61):
            data[rows, path + k] += height / (1 + (np.pi * k) ** 2)
        strongest = find_drift_tracks(data)[0]
        assert strongest.is_lasting
        assert abs(strongest.drift_channels - drift) <= 1
        assert abs(strongest.start_channel - 200) <= 1


def test_very_strong_crossing_signals_are_both_found_once() -> None:
    data = _with_tone(5, start=200, drift=0, sigmas=400.0)
    rows = np.arange(N_T)
    data[rows, 180 + np.rint(40 * rows / (N_T - 1)).astype(int)] += 1500.0
    tracks = find_drift_tracks(data)
    assert sorted((t.start_channel, t.drift_channels) for t in tracks) == [(180, 40), (200, 0)]


def _steep_edge_hits(data: np.ndarray) -> list[Hit]:
    gain = 1.0 - 0.95 * np.linspace(-1.0, 1.0, data.shape[1]) ** 8
    config = DetectionPipelineConfig(merge_overlapping_regions=False)
    result = DetectionService().analyze_array(data * gain, "edges", config=config)
    return link_hits(result.anomalous_regions, result.tracks, config)[0]


def test_steep_band_edges_are_not_hits_but_signals_there_are() -> None:
    """Regression: 32 of 40 noise files with steep edges had hits in their outer channels."""
    found = 0
    for seed in range(8):
        data = np.random.default_rng(seed).normal(100.0, 5.0, (64, 1024))
        assert _steep_edge_hits(data) == []
        burst = data.copy()
        burst[4:10, 20:35] += 20.0  # 4 sigma
        found += any(h.region["freq_start"] < 35 for h in _steep_edge_hits(burst))
        # Still dimmer than the middle of the band, but it switches on
        data[32:, 8:48] += 20.0
        assert any(h.region["freq_start"] < 48 for h in _steep_edge_hits(data))
    assert found >= 6


def test_short_files_keep_faint_signals_at_the_band_edges() -> None:
    """With 16 rows the edge rule would drop most of these, so it must not decide there."""
    found = 0
    for seed in range(20):
        data = np.random.default_rng(seed).normal(100.0, 5.0, (16, 1024))
        data[:, 20:40] += 10.0  # 2 sigma
        found += any(h.region["freq_start"] < 40 for h in _steep_edge_hits(data))
    assert found >= 10


def test_the_last_tile_of_a_long_file_is_as_long_as_the_others() -> None:
    tiles = plan_tiles(520, 256, 250_000, DetectionPipelineConfig())
    assert {t1 - t0 for t0, t1, _, _ in tiles} == {512}
