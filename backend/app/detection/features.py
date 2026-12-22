"""Interpretable numerical feature extraction for time-frequency analysis windows."""

import numpy as np

from app.detection.exceptions import EmptyAnalysisRegionError
from app.processing.models import GlobalStatistics
from app.processing.statistics import compute_mad

FEATURE_SCHEMA_VERSION: str = "1.0.0"

FEATURE_NAMES: tuple[str, ...] = (
    "median_level",
    "mad_dispersion",
    "robust_sigma",
    "iqr_range",
    "upper_quantile_contrast",
    "peak_snr",
    "elevated_sample_fraction",
    "channel_peak_contrast",
    "narrowband_concentration",
    "temporal_persistence",
    "temporal_variability",
)

NORMAL_CONSISTENCY_FACTOR: float = 1.482602218505602


def extract_window_features(
    window_data: np.ndarray,
    window_mask: np.ndarray | None = None,
    global_stats: GlobalStatistics | None = None,
) -> dict[str, float]:
    """Extract 11 interpretable, distribution-free numerical features from a window.

    Args:
        window_data: 2D numpy array of shape (n_time, n_freq).
        window_mask: Optional 2D boolean mask where True indicates excluded / flagged cells.
        global_stats: Optional pre-computed global observation statistics for reference.

    Returns:
        dict[str, float]: Mapping of feature names in FEATURE_NAMES to finite float values.

    Raises:
        EmptyAnalysisRegionError: If the window contains no finite unmasked samples.
    """
    finite_mask = np.isfinite(window_data)
    if window_mask is not None:
        valid_mask = finite_mask & (~window_mask)
    else:
        valid_mask = finite_mask

    valid_samples = window_data[valid_mask]
    if valid_samples.size == 0:
        raise EmptyAnalysisRegionError(
            "Window contains zero valid finite samples for feature extraction."
        )

    n_t, n_f = window_data.shape

    # 1. Intensity moments
    med_val = float(np.median(valid_samples))
    mad_val = compute_mad(valid_samples, median=med_val)
    robust_sigma = mad_val * NORMAL_CONSISTENCY_FACTOR
    denom_sigma = max(1e-12, robust_sigma)

    p25 = float(np.percentile(valid_samples, 25))
    p75 = float(np.percentile(valid_samples, 75))
    p95 = float(np.percentile(valid_samples, 95))
    max_val = float(np.max(valid_samples))

    iqr_range = max(0.0, p75 - p25)
    upper_quantile_contrast = max(0.0, (p95 - med_val) / denom_sigma)
    peak_snr = max(0.0, (max_val - med_val) / denom_sigma)

    elevated_count = np.count_nonzero(valid_samples > (med_val + 3.0 * denom_sigma))
    elevated_sample_fraction = float(elevated_count / valid_samples.size)

    # 2. Frequency distribution moments
    # Compute per-channel medians across finite valid time steps
    sanitized_2d = np.copy(window_data)
    sanitized_2d[~valid_mask] = med_val

    chan_medians = np.median(sanitized_2d, axis=0)
    max_chan_med = float(np.max(chan_medians))
    channel_peak_contrast = max(0.0, (max_chan_med - med_val) / denom_sigma)

    # Narrowband concentration: power in peak channel divided by total window power
    # Use positive energy relative to window median
    pos_energy = np.maximum(0.0, sanitized_2d - med_val)
    chan_energy = np.sum(pos_energy, axis=0)
    total_energy = float(np.sum(chan_energy))
    if total_energy > 1e-12:
        narrowband_concentration = float(np.max(chan_energy) / total_energy)
    else:
        narrowband_concentration = 1.0 / max(1, n_f)

    # 3. Temporal moments
    # Persistence: in peak frequency channel, fraction of time steps elevated
    peak_chan_idx = int(np.argmax(chan_medians))
    peak_col = sanitized_2d[:, peak_chan_idx]
    elevated_t_count = np.count_nonzero(peak_col > (med_val + 2.0 * denom_sigma))
    temporal_persistence = float(elevated_t_count / max(1, n_t))

    # Temporal variability: MAD of time-integration profile normalized by robust noise floor
    time_profile = np.median(sanitized_2d, axis=1)
    time_profile_med = float(np.median(time_profile))
    time_profile_mad = compute_mad(time_profile, median=time_profile_med)
    temporal_variability = float(time_profile_mad / denom_sigma)

    features = {
        "median_level": round(med_val, 6),
        "mad_dispersion": round(mad_val, 6),
        "robust_sigma": round(robust_sigma, 6),
        "iqr_range": round(iqr_range, 6),
        "upper_quantile_contrast": round(upper_quantile_contrast, 6),
        "peak_snr": round(peak_snr, 6),
        "elevated_sample_fraction": round(elevated_sample_fraction, 6),
        "channel_peak_contrast": round(channel_peak_contrast, 6),
        "narrowband_concentration": round(narrowband_concentration, 6),
        "temporal_persistence": round(temporal_persistence, 6),
        "temporal_variability": round(temporal_variability, 6),
    }

    return features


def extract_features_batch(windows: np.ndarray) -> np.ndarray:
    """Vectorised `extract_window_features` for equally sized, finite, unmasked windows.

    Args:
        windows: Array of shape (n_windows, n_time, n_freq).

    Returns:
        Matrix (n_windows, n_features) ordered by FEATURE_NAMES, equal to the scalar path.
    """
    w = np.asarray(windows, dtype=np.float64)
    n_w, n_t, _ = w.shape
    flat = w.reshape(n_w, -1)

    med = np.median(flat, axis=1)
    mad = np.median(np.abs(flat - med[:, None]), axis=1)
    sigma = mad * NORMAL_CONSISTENCY_FACTOR
    denom = np.maximum(1e-12, sigma)
    p25, p75, p95 = np.percentile(flat, [25, 75, 95], axis=1)

    chan_medians = np.median(w, axis=1)
    chan_energy = np.maximum(0.0, w - med[:, None, None]).sum(axis=1)
    total_energy = chan_energy.sum(axis=1)
    has_energy = total_energy > 1e-12
    concentration = np.where(
        has_energy,
        chan_energy.max(axis=1) / np.where(has_energy, total_energy, 1.0),
        1.0 / w.shape[2],
    )
    peak_col = np.take_along_axis(w, chan_medians.argmax(axis=1)[:, None, None], axis=2)[:, :, 0]
    time_profile = np.median(w, axis=2)
    profile_mad = np.median(np.abs(time_profile - np.median(time_profile, axis=1)[:, None]), axis=1)

    columns = {
        "median_level": med,
        "mad_dispersion": mad,
        "robust_sigma": sigma,
        "iqr_range": np.maximum(0.0, p75 - p25),
        "upper_quantile_contrast": np.maximum(0.0, (p95 - med) / denom),
        "peak_snr": np.maximum(0.0, (flat.max(axis=1) - med) / denom),
        "elevated_sample_fraction": (flat > (med + 3.0 * denom)[:, None]).mean(axis=1),
        "channel_peak_contrast": np.maximum(0.0, (chan_medians.max(axis=1) - med) / denom),
        "narrowband_concentration": concentration,
        "temporal_persistence": (peak_col > (med + 2.0 * denom)[:, None]).sum(axis=1) / n_t,
        "temporal_variability": profile_mad / denom,
    }
    return np.round(np.column_stack([columns[name] for name in FEATURE_NAMES]), 6)


def feature_dict_to_array(feature_dict: dict[str, float]) -> np.ndarray:
    """Convert feature dictionary to ordered 1D numpy vector according to FEATURE_NAMES."""
    return np.array([feature_dict[name] for name in FEATURE_NAMES], dtype=np.float64)
