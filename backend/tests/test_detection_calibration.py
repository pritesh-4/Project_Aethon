"""Detector calibration: noise must stay quiet, and coordinates must be absolute."""

import numpy as np
import pytest

from app.detection.baseline import StatisticalBaselineDetector
from app.detection.features import (
    FEATURE_NAMES,
    extract_features_batch,
    extract_window_features,
    feature_dict_to_array,
)
from app.detection.isolation_forest import IsolationForestDetector
from app.detection.service import DetectionService
from app.representation.axes import FrequencyAxisModel, TimeAxisModel
from app.representation.models import CanonicalSlice


def test_pure_noise_flags_under_one_percent_of_windows() -> None:
    fractions = []
    for seed in range(12):
        rng = np.random.default_rng(seed)
        noise = rng.normal(100, 5, (64, 256)) if seed % 2 else rng.chisquare(8, (64, 256))
        fractions.append(DetectionService().analyze_array(noise, "noise").anomalous_fraction)
    assert np.mean(fractions) < 0.01
    assert max(fractions) < 0.03


def test_batch_features_equal_scalar_features() -> None:
    windows = np.random.default_rng(1).chisquare(4, (20, 16, 16))
    windows[3] = 7.0  # constant window: zero spread and zero energy
    windows[4, :, 5] += 50.0
    expected = np.array([feature_dict_to_array(extract_window_features(w)) for w in windows])
    np.testing.assert_allclose(extract_features_batch(windows), expected, atol=1e-6)


def test_feature_with_zero_mad_does_not_explode() -> None:
    """Regression: one 1/16 step in temporal_persistence used to score z = 62.5."""
    rows = [dict.fromkeys(FEATURE_NAMES, 1.0) for _ in range(100)]
    for row in rows[:20]:
        row["temporal_persistence"] = 1.0625
    top = StatisticalBaselineDetector().fit_and_score(rows)[0]
    assert top.parameters["top_feature_deviation"] < 6.0
    assert not top.is_anomalous


def test_isolation_forest_has_no_fixed_quota() -> None:
    clean = np.random.default_rng(2).normal(size=(400, len(FEATURE_NAMES)))
    detector = IsolationForestDetector().fit(clean)
    flagged = detector.score_matrix(clean) >= detector.calibrated_threshold
    assert flagged.mean() < 0.02
    outlier = np.full((1, len(FEATURE_NAMES)), 15.0)
    assert detector.score_matrix(outlier)[0] >= detector.calibrated_threshold


def test_windows_of_an_offset_slice_use_absolute_coordinates() -> None:
    """Regression: window frequencies were computed as if every slice began at channel 0."""
    data = np.random.default_rng(3).normal(100, 5, (32, 128))
    data[:, 40] += 60.0
    result = DetectionService().analyze_canonical_slice(
        CanonicalSlice(
            observation_id="obs",
            source_format="fil",
            values=data,
            time_axis=TimeAxisModel(sample_count=500, sampling_interval_seconds=1.0),
            frequency_axis=FrequencyAxisModel(
                channel_count=4096, reference_frequency_hz=1.0e9, channel_spacing_hz=100.0
            ),
            time_start=200,
            time_stop=232,
            frequency_start=1000,
            frequency_stop=1128,
        )
    )
    assert result.tracks[0].start_channel == 1040
    window = result.anomalous_regions[0].window
    assert window.time_start >= 200 and window.freq_start >= 1000
    assert window.freq_center_hz == pytest.approx(
        1.0e9 + (window.freq_start + window.freq_stop) / 2 * 100.0
    )


def test_coarsely_quantised_noise_stays_quiet() -> None:
    """Regression: 8-bit noise spanning a few levels scored 40 times the threshold."""
    noise = np.rint(np.random.default_rng(4).normal(20.0, 2.0, (64, 512)))
    before = noise.copy()
    result = DetectionService().analyze_array(noise, "noise")
    assert result.anomalous_fraction < 0.02
    assert result.tracks == []
    assert np.array_equal(noise, before)
