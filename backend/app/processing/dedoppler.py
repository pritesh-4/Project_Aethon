"""Drift integration: find narrowband signals by summing power along every straight drift path.

A drifting carrier too weak to see in any single cell adds up coherently along its own path.
This is the search the 16x16 window detectors cannot do, and the standard SETI approach.
"""

from itertools import pairwise
from math import ceil

import numpy as np
from pydantic import BaseModel, Field
from scipy.ndimage import median_filter
from scipy.stats import gamma

from app.processing.statistics import NORMAL_CONSISTENCY_FACTOR, dither_quantised

MIN_TIME_STEPS: int = 8
MIN_CONTRIBUTING_ROWS: int = 4
PERSISTENCE_BLOCKS: int = 8
MIN_NOISE_SHAPE: float = 0.1
MIN_TRACK_PERSISTENCE: float = 0.5
# Significance a track must keep without its strongest stretch, this fraction of the time span.
# Leaves 0 to 5% of bursts and nearly every signal that blinks or switches on halfway.
MIN_SPREAD_SNR: float = 4.0
BURST_FRACTION: float = 1 / 6


class DriftIntegrationConfig(BaseModel):
    """Configuration for the drift integration detector."""

    enabled: bool = Field(default=True, description="Enable the drift integration detector")
    max_drift_channels: int = Field(
        default=128,
        ge=0,
        le=1024,
        description="Largest drift searched, in channels over the analysed time span",
    )
    false_alarms_per_search: float = Field(
        default=1e-3,
        gt=0.0,
        le=1.0,
        description="Expected noise tracks per searched array; sets the SNR threshold",
    )
    min_snr: float = Field(default=6.0, ge=3.0, le=100.0, description="Lowest SNR ever accepted")
    max_tracks: int = Field(default=16, ge=1, le=256, description="Most tracks kept per array")


class DriftTrack(BaseModel):
    """A straight path through time-frequency space whose summed power exceeds the noise."""

    time_start: int = Field(..., description="Absolute first time index")
    time_stop: int = Field(..., description="Absolute exclusive last time index")
    start_channel: int = Field(..., description="Absolute channel at time_start")
    drift_channels: int = Field(..., description="Channels moved by the last time step")
    half_width_channels: int = Field(..., description="Measured half width in channels")
    integrated_snr: float = Field(..., description="Summed power along the path, in noise sigmas")
    snr_threshold: float = Field(..., description="Threshold for the configured false-alarm rate")
    temporal_persistence: float = Field(
        ..., description="Fraction of equal time blocks in which the path itself is elevated"
    )
    spread_snr: float = Field(
        ..., description="SNR left without the strongest sixth of the time; low for a burst"
    )

    @property
    def is_lasting(self) -> bool:
        """False if a few rows hold the power: many paths cross a burst, so none is its drift."""
        return (
            self.temporal_persistence >= MIN_TRACK_PERSISTENCE and self.spread_snr >= MIN_SPREAD_SNR
        )

    def channels(self) -> np.ndarray:
        """Absolute channel occupied at each time step."""
        offsets = _offsets(self.time_stop - self.time_start, self.drift_channels)
        channels: np.ndarray = self.start_channel + offsets
        return channels

    def region(self) -> dict[str, int]:
        """Bounding box of the track as half-open index ranges."""
        ends = (self.start_channel, self.start_channel + self.drift_channels)
        return {
            "time_start": self.time_start,
            "time_stop": self.time_stop,
            "freq_start": max(0, min(ends) - self.half_width_channels),
            "freq_stop": max(ends) + self.half_width_channels + 1,
        }


def _offsets(n_time: int, drift: int) -> np.ndarray:
    return np.rint(drift * np.arange(n_time) / max(1, n_time - 1)).astype(np.int64)


def _band_shape(profile: np.ndarray) -> np.ndarray:
    """Running median that follows a slope up to both ends of the band.

    Mirroring the profile at the ends instead would flatten the slope there, and the difference
    adds up over time to a strong track that does not exist.
    """
    size = min(65, profile.size)
    half = min(size // 2, profile.size - 1)
    left, right = np.median(profile[:9]), np.median(profile[-9:])
    extended = np.concatenate(
        [2 * left - profile[half:0:-1], profile, 2 * right - profile[-2 : -half - 2 : -1]]
    )
    smooth: np.ndarray = median_filter(extended, size=size, mode="nearest")
    return smooth[half : half + profile.size]


def _noise_shape(residual: np.ndarray, bad: np.ndarray) -> np.ndarray:
    """Relative noise level of each channel, smooth across the band, 1 for a typical channel.

    Receiver noise grows with gain, so one level for the whole band turns noise in its sensitive
    part into signals. Differences between successive samples see the noise but not a carrier,
    even one that drifts or switches on. The wide median then hides single noisy channels and
    steadies the estimate for observations with few time samples.
    """
    steps = np.abs(np.diff(residual, axis=0))
    unusable = bad[1:] | bad[:-1]
    used = np.flatnonzero(~unusable.all(axis=0))
    if used.size == 0:
        return np.ones(residual.shape[1])
    if unusable.any():
        level = np.nanmedian(np.where(unusable, np.nan, steps)[:, used], axis=0)
        level = np.interp(np.arange(residual.shape[1]), used, level)
    else:
        level = np.median(steps, axis=0)
    typical = float(np.median(level))
    if typical < 1e-12:
        return np.ones(residual.shape[1])
    # The floor keeps dead channels from being blown up into noise
    shape: np.ndarray = np.maximum(_band_shape(level) / typical, MIN_NOISE_SHAPE)
    return shape


def normalise(values: np.ndarray, mask: np.ndarray | None = None) -> np.ndarray:
    """Return noise-normalised power with band shape, noise shape and per-row gain removed.

    Both shapes come from a wide running median, so stationary narrow carriers survive.
    Flagged and non-finite cells become 0, which adds nothing to a path sum.
    """
    bad = ~np.isfinite(values)
    if mask is not None:
        bad |= mask
    data = np.where(bad, np.nan, dither_quantised(values).astype(np.float64))
    if bad.all():
        return np.zeros(values.shape)

    filled = np.where(bad, np.nanmedian(data), data)
    band = _band_shape(np.median(filled, axis=0))
    residual = filled - band
    row_level = np.median(residual, axis=1, keepdims=True)
    residual /= _noise_shape(residual - row_level, bad)
    residual -= np.median(residual, axis=1, keepdims=True)
    sigma = np.median(np.abs(residual)) * NORMAL_CONSISTENCY_FACTOR
    if sigma < 1e-12:
        # Mostly constant data (idealised or heavily quantised): fall back to the spread itself
        sigma = float(residual.std())
        if sigma < 1e-12:
            return np.zeros(values.shape)
    return np.where(bad, 0.0, residual / sigma)


def snr_threshold(z: np.ndarray, n_paths: int, config: DriftIntegrationConfig) -> float:
    """SNR exceeded by noise at the configured rate, allowing for skewed detector power.

    Raw power is chi-squared, not Gaussian, so its sums have a heavier upper tail. The skew is
    read from quantiles, which signals barely move, and the sum is modelled as a gamma variable.
    """
    low, mid, high = np.percentile(z, [5, 50, 95])
    asymmetry = (high + low - 2 * mid) / max(1e-12, high - low)
    skew = float(np.clip(asymmetry / 0.28, 0.02, 2.0))  # 0.28 maps gamma asymmetry to skewness
    shape = z.shape[0] * 4.0 / skew**2
    tail = gamma.isf(config.false_alarms_per_search / max(1, n_paths), shape)
    return max(config.min_snr, float((tail - shape) / np.sqrt(shape)))


def _integrate(z: np.ndarray, drifts: np.ndarray) -> np.ndarray:
    """Sum z along every path; result is (n_drifts, n_channels) indexed by starting channel.

    A slow path stays in one channel for many rows. Running totals over time give the sum of such
    a stretch in two steps, whatever its length.
    """
    n_t, n_f = z.shape
    out = np.zeros((len(drifts), n_f))
    totals = np.vstack([np.zeros(n_f), np.cumsum(z, axis=0)])
    negated = -totals

    def add(row: np.ndarray, values: np.ndarray, off: int) -> None:
        if off >= 0:
            row[: n_f - off] += values[off:]
        else:
            row[-off:] += values[:off]

    for row, drift in zip(out, drifts, strict=True):
        offsets = _offsets(n_t, int(drift))
        if 2 * (abs(int(drift)) + 1) >= n_t:
            for t, off in enumerate(offsets.tolist()):
                add(row, z[t], off)
            continue
        edges = [0, *(np.flatnonzero(np.diff(offsets)) + 1).tolist(), n_t]
        for start, stop in pairwise(edges):
            off = int(offsets[start])
            add(row, totals[stop], off)
            if start:
                add(row, negated[start], off)
    return out


def path_snr(
    z: np.ndarray, drifts: np.ndarray, threshold: float
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Clipped power, SNR of every path as (n_drifts, start channel), and noise of each drift."""
    n_t = z.shape[0]
    # No fewer than MIN_CONTRIBUTING_ROWS rows can make a track, so one glitch never does
    clipped = np.minimum(z, threshold * np.sqrt(n_t) / MIN_CONTRIBUTING_ROWS)
    sums = _integrate(clipped, drifts)
    centre = np.median(sums, axis=1, keepdims=True)
    scatter = np.median(np.abs(sums - centre), axis=1, keepdims=True) * NORMAL_CONSISTENCY_FACTOR
    # Each drift's own robust scatter, never below that of white noise
    scale = np.maximum(scatter, np.sqrt(n_t))
    return clipped, (sums - centre) / scale, scale


def _climb_to_peak(
    z: np.ndarray, clipped: np.ndarray, offsets: np.ndarray, d: int, start: int
) -> tuple[int, int]:
    """Drift index and start of the path along the real peak of a very strong signal.

    Such a signal and its leakage are clipped to one flat top, where many paths sum to the same.
    The logarithm keeps the shape of the peak and still lets no single glitch decide. Small steps
    keep the path on this signal instead of jumping to another one that crosses it.
    """
    n_t, n_f = z.shape
    rows = np.arange(n_t)
    path = np.clip(start + offsets[d], 0, n_f - 1)
    if np.count_nonzero(z[rows, path] > clipped[rows, path]) < n_t // 4:
        return d, start

    def level(d: int, start: int) -> float:
        channels = start + offsets[d]
        inside = (channels >= 0) & (channels < n_f)
        return float(np.log1p(np.maximum(z[rows[inside], channels[inside]], 0.0)).sum())

    best = level(d, start)
    while True:
        steps = [
            (level(d + end - first, start + first), d + end - first, start + first)
            for first in range(-2, 3)
            for end in range(-2, 3)
            if 0 <= d + end - first < len(offsets) and 0 <= start + first < n_f
        ]
        top = max(steps)
        if top[0] <= best:
            return d, start
        best, d, start = top


def find_drift_tracks(
    values: np.ndarray,
    mask: np.ndarray | None = None,
    config: DriftIntegrationConfig | None = None,
    time_offset: int = 0,
    frequency_offset: int = 0,
) -> list[DriftTrack]:
    """Return significant drifting (or stationary) narrowband tracks, strongest first.

    Args:
        values: 2D array [time_index, freq_index].
        mask: Optional boolean mask; True cells are ignored.
        config: Search limits and false-alarm rate.
        time_offset: Index of values[0] within the full observation.
        frequency_offset: Index of values[:, 0] within the full observation.
    """
    cfg = config or DriftIntegrationConfig()
    n_t, n_f = values.shape
    if n_t < MIN_TIME_STEPS or n_f < MIN_TIME_STEPS:
        return []

    z = normalise(values, mask)
    max_drift = min(cfg.max_drift_channels, n_f - 1)
    drifts = np.arange(-max_drift, max_drift + 1)
    threshold = snr_threshold(z, len(drifts) * n_f, cfg)
    clipped, snr, scale = path_snr(z, drifts, threshold)
    remaining = z.copy()

    tracks: list[DriftTrack] = []
    rows = np.arange(n_t)
    offsets = np.array([_offsets(n_t, int(d)) for d in drifts])
    while len(tracks) < cfg.max_tracks:
        top_d, top_start = np.unravel_index(int(np.argmax(snr)), snr.shape)
        if snr[top_d, top_start] < threshold:
            break
        best_d, start = _climb_to_peak(remaining, clipped, offsets, int(top_d), int(top_start))
        path = start + offsets[best_d]
        inside = (path >= 0) & (path < n_f)
        half_width = _half_width(clipped, path, inside)
        persistence, spread_snr = _time_spread(z, path, inside)
        tracks.append(
            DriftTrack(
                time_start=time_offset,
                time_stop=time_offset + n_t,
                start_channel=frequency_offset + start,
                drift_channels=int(drifts[best_d]),
                half_width_channels=half_width,
                integrated_snr=round(float(z[rows[inside], path[inside]].sum() / np.sqrt(n_t)), 3),
                snr_threshold=round(threshold, 3),
                temporal_persistence=persistence,
                spread_snr=spread_snr,
            )
        )
        # Remove the track, then search again: strong signals leak into neighbouring paths
        for delta in range(-half_width - 1, half_width + 2):
            cols = path + delta
            ok = (cols >= 0) & (cols < n_f)
            removed = clipped[rows[ok], cols[ok]]
            clipped[rows[ok], cols[ok]] = 0.0
            remaining[rows[ok], cols[ok]] = 0.0
            # Only the paths through the removed cells change; take the cells out of their sums
            starts = cols[ok] - offsets[:, ok]
            valid = (starts >= 0) & (starts < n_f)
            np.subtract.at(
                snr.reshape(-1),
                (starts + np.arange(len(drifts))[:, None] * n_f)[valid],
                (removed / scale)[valid],
            )
    return sorted(tracks, key=lambda t: t.integrated_snr, reverse=True)


def _half_width(z: np.ndarray, path: np.ndarray, inside: np.ndarray, limit: int = 32) -> int:
    """Walk outwards until the de-drifted profile falls to 10% of its peak or into the noise."""
    n_t, n_f = z.shape
    rows = np.arange(n_t)

    def level(delta: int) -> float:
        cols = path + delta
        ok = inside & (cols >= 0) & (cols < n_f)
        return float(z[rows[ok], cols[ok]].sum() / np.sqrt(n_t))

    floor = max(3.0, 0.1 * level(0))
    width = 0
    while width < limit and max(level(width + 1), level(-width - 1)) > floor:
        width += 1
    return width


def _time_spread(z: np.ndarray, path: np.ndarray, inside: np.ndarray) -> tuple[float, float]:
    """Fraction of time blocks with clear on-path power, and the SNR without the best stretch.

    The search picks the path that looks best, so chance alone lifts several blocks of a path
    through a burst. What is left without the burst itself tells such a path from a real track.
    """
    n_t = z.shape[0]
    on_path = np.where(inside, z[np.arange(n_t), np.clip(path, 0, z.shape[1] - 1)], 0.0)
    blocks = np.array_split(on_path, min(PERSISTENCE_BLOCKS, n_t // 2))
    levels = np.array([b.sum() / np.sqrt(b.size) for b in blocks])
    expected = max(0.0, on_path.sum() / np.sqrt(n_t)) / np.sqrt(len(blocks))
    stretch = ceil(BURST_FRACTION * n_t)
    totals = np.concatenate([[0.0], np.cumsum(on_path)])
    rest = totals[-1] - np.max(totals[stretch:] - totals[:-stretch])
    return (
        round(float(np.mean(levels >= max(1.5, 0.3 * expected))), 4),
        round(float(rest / np.sqrt(n_t - stretch)), 3),
    )
