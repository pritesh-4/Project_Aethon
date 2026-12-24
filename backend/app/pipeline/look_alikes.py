"""Search the whole file for other signals that drift like a candidate, or exactly opposite.

This is what explained blc1: Sheikh et al. (2021) found dozens of ground signals with its drift.
"""

from collections.abc import Callable
from math import ceil, hypot
from typing import Literal

import numpy as np
from pydantic import BaseModel, Field

from app.candidates.schemas import Candidate
from app.candidates.service import CandidateService
from app.ingestion.exceptions import ObservationNotFoundError
from app.ingestion.models import ObservationRecordInternal
from app.pipeline.cadence import latest_drift, measured_signal, pointing_grid
from app.pipeline.scan import MAX_TILE_ROWS, starts
from app.processing.dedoppler import (
    MIN_TIME_STEPS,
    DriftIntegrationConfig,
    DriftTrack,
    find_drift_tracks,
    normalise,
    path_snr,
    snr_threshold,
)
from app.representation.exceptions import RepresentationError
from app.representation.service import SliceService

MAX_LISTED: int = 50
FALSE_ALARMS_PER_FILE: float = 0.01
# Faster or slower tracks compared at each find, so that a crossing signal is not mistaken for it
OTHER_DRIFTS: int = 32
PADDING_CHANNELS: int = 64
# A standing carrier can come out as 1 channel, so signals that slow are left out
STEADY_CHANNELS: int = 1

Kind = Literal["same", "mirrored"]
ReadBand = Callable[[int, int], np.ndarray]


class LookAlike(BaseModel):
    """Another track in the same file with the candidate's drift or its opposite."""

    frequency_hz: float = Field(..., description="Frequency at the middle of the searched time")
    offset_hz: float = Field(..., description="Distance from the candidate at that time")
    drift_rate_hz_per_s: float
    kind: Kind
    integrated_snr: float
    candidate_id: str | None = Field(default=None, description="Saved candidate of this signal")


class LookAlikeSearch(BaseModel):
    """Result of the search. None means unknown."""

    candidate_id: str
    status: Literal["searched", "not_applicable", "unavailable"]
    drift_rate_hz_per_s: float | None = None
    tolerance_hz_per_s: float | None = None
    searched_from_hz: float | None = None
    searched_to_hz: float | None = None
    total_matches: int | None = Field(default=None, description="All matches, listed or not")
    matches: list[LookAlike] = Field(default_factory=list, description="Strongest first")
    explanation: str


class Match(BaseModel):
    """A matching track in channels, at the middle of the searched rows."""

    channel: float
    drift_channels: int
    half_width_channels: int
    snr: float


def find_matches(
    read: ReadBand,
    n_time: int,
    n_freq: int,
    drift: float,
    tolerance: float,
    max_cells: int,
    false_alarms: float = FALSE_ALARMS_PER_FILE,
) -> list[Match]:
    """Tracks whose drift, in channels over the rows, is within `tolerance` of +drift or -drift.

    Args:
        read: Returns all rows of the channels [start, stop).
        false_alarms: Expected matches in a file of pure noise; sets the threshold.
    """
    wanted = [
        d
        for d in range(ceil(abs(drift) - tolerance), int(abs(drift) + tolerance) + 1)
        # A track that could just as well stand still would match every ground carrier
        if d > STEADY_CHANNELS
    ]
    drifts = np.array([-d for d in reversed(wanted)] + wanted)
    if drifts.size == 0:
        return []
    n_paths = drifts.size * n_freq
    config = DriftIntegrationConfig(false_alarms_per_search=false_alarms, min_snr=3.0)
    fastest = wanted[-1] + OTHER_DRIFTS
    reach = fastest // 2 + PADDING_CHANNELS
    cols = min(n_freq, max_cells // n_time)

    found: list[Match] = []
    for first in starts(n_freq, cols, min(wanted[-1] + PADDING_CHANNELS // 2, cols // 2)):
        z = normalise(read(first, first + cols))
        threshold = snr_threshold(z, n_paths, config)
        snr = path_snr(z, drifts, threshold)[1]
        rows, begin = np.nonzero(snr >= threshold)
        middles = np.unique(begin + drifts[rows] / 2)
        if middles.size == 0:
            continue
        for group in np.split(middles, np.flatnonzero(np.diff(middles) > PADDING_CHANNELS) + 1):
            low = max(0, int(group[0]) - reach)
            high = min(cols, int(group[-1]) + reach + 1)
            # The same chance per path as above, times ten because the noise is measured again
            chance = 10 * false_alarms * (2 * fastest + 1) * (high - low) / n_paths
            local = DriftIntegrationConfig(
                max_drift_channels=min(1024, fastest),
                false_alarms_per_search=min(1.0, chance),
                min_snr=3.0,
                max_tracks=256,
            )
            for track in find_drift_tracks(z[:, low:high], config=local):
                if not track.is_lasting:
                    continue
                centre, track_drift = _follow_power(z[:, low:high], track)
                middle = low + centre
                near = np.min(np.abs(group - middle)) <= track.half_width_channels + 2
                if near and abs(track_drift) in wanted:
                    found.append(
                        Match(
                            channel=first + middle,
                            drift_channels=track_drift,
                            half_width_channels=track.half_width_channels,
                            snr=track.integrated_snr,
                        )
                    )
    return found


def _follow_power(z: np.ndarray, track: DriftTrack) -> tuple[float, int]:
    """Middle channel and drift of a track, moved to the centre of the signal's power.

    Inside a strong or wide signal many paths sum to the same clipped power, and the search returns
    any of them. How far the centre moves off the path between the two halves of the time gives the
    real drift. Weak signals keep the drift of the search, which is more precise for them.
    """
    n_t, n_f = z.shape
    side = np.arange(-track.half_width_channels - 2, track.half_width_channels + 3)
    middle, drift = track.start_channel + track.drift_channels / 2, float(track.drift_channels)
    for _ in range(8):
        path = middle + drift * (np.arange(n_t) / (n_t - 1) - 0.5)
        channels = np.rint(path).astype(int)[:, None] + side
        inside = (channels >= 0) & (channels < n_f)
        power = np.where(inside, z[np.arange(n_t)[:, None], np.clip(channels, 0, n_f - 1)], 0.0)
        halves = [part.sum(axis=0) for part in np.array_split(power, 2)]
        totals = [float(half.sum()) for half in halves]
        if min(totals) <= 0:
            break
        first, second = (float(h @ side) / t for h, t in zip(halves, totals, strict=True))
        error = 3 * 2 * float(np.sqrt(n_t * (side @ side))) / min(totals)
        if abs(2 * (second - first)) <= max(error, 0.5):
            break
        middle += (first + second) / 2
        drift += 2 * (second - first)
    return round(2 * middle) / 2, round(drift)


def drop_repeats(matches: list[Match], candidate: Match) -> list[Match]:
    """Leave out the candidate and, of every signal, all but its strongest track.

    A strong carrier leaks into parallel tracks beside it. The leakage of a spectrometer falls at
    least as fast as 1/(4 k^2) at k channels; 1/k^2 leaves room for a signal of varying strength.
    """

    def belongs_to(match: Match, stronger: Match) -> bool:
        distance = abs(match.channel - stronger.channel)
        if distance <= match.half_width_channels + stronger.half_width_channels + 2:
            return True
        parallel = match.drift_channels * stronger.drift_channels > 0
        return parallel and match.snr <= stronger.snr / distance**2

    at_candidate = [
        m.snr
        for m in matches
        if belongs_to(m.model_copy(update={"snr": 0.0}), candidate)
        and abs(m.channel - candidate.channel)
        <= m.half_width_channels + candidate.half_width_channels + 2
    ]
    kept = [candidate.model_copy(update={"snr": max([candidate.snr, *at_candidate])})]
    for match in sorted(matches, key=lambda m: m.snr, reverse=True):
        if not any(belongs_to(match, other) for other in kept):
            kept.append(match)
    return kept[1:]


def search_look_alikes(
    candidate: Candidate,
    record: ObservationRecordInternal | None,
    slice_service: SliceService,
    candidate_service: CandidateService,
) -> LookAlikeSearch:
    """Look through the candidate's whole file, over the time in which its drift was measured."""

    def without_result(
        status: Literal["not_applicable", "unavailable"], explanation: str
    ) -> LookAlikeSearch:
        return LookAlikeSearch(
            candidate_id=candidate.candidate_id,
            status=status,
            drift_rate_hz_per_s=drift_rate,
            tolerance_hz_per_s=tolerance,
            explanation=explanation,
        )

    measured = latest_drift(candidate)
    drift_rate: float | None = measured["drift_rate_hz_per_s"] if measured else None
    tolerance: float | None = None
    if record is None:
        return without_result(
            "unavailable", "The observation of this candidate is no longer stored."
        )
    if measured is None:
        return without_result(
            "not_applicable",
            "No drift was measured for this candidate, so there is nothing to look for.",
        )
    grid = pointing_grid(record)
    signal = measured_signal(candidate, grid)
    if isinstance(signal, str):
        return without_result("unavailable", signal)
    if not grid.step_s or not grid.channel_width_hz:
        return without_result("unavailable", "The file does not give its time or frequency steps.")
    n_time = min(grid.n_time, MAX_TILE_ROWS, round(signal.duration_s / grid.step_s))
    if n_time < MIN_TIME_STEPS:
        return without_result(
            "unavailable", f"The signal covers fewer than {MIN_TIME_STEPS} time samples."
        )

    per_channel = grid.channel_width_hz / ((n_time - 1) * grid.step_s)
    # Both drifts are rounded to channels. Such errors have a limit and do not average out, so they
    # add up: twice the candidate's uncertainty and one channel for the other track
    tolerance = round(2 * signal.drift_uncertainty_hz_per_s + per_channel, 6)
    if abs(signal.drift_hz_per_s) <= 2 * hypot(signal.drift_uncertainty_hz_per_s, per_channel / 2):
        return without_result(
            "not_applicable",
            "The drift of this candidate cannot be told from zero. Every steady transmitter on the "
            "ground would match it, so a search would say nothing.",
        )

    middle_row = (signal.time_s - grid.start_s) / grid.step_s
    t0 = min(max(0, round(middle_row - (n_time - 1) / 2)), grid.n_time - n_time)
    middle_s = grid.start_s + (t0 + (n_time - 1) / 2) * grid.step_s
    frequency = signal.frequency_hz + signal.drift_hz_per_s * (middle_s - signal.time_s)
    try:
        found = find_matches(
            lambda f0, f1: (
                slice_service.get_canonical_slice(record.id, t0, t0 + n_time, f0, f1).values
            ),
            n_time,
            grid.n_freq,
            signal.drift_hz_per_s / per_channel,
            tolerance / per_channel,
            slice_service.settings.max_slice_cells,
        )
    except (RepresentationError, ObservationNotFoundError, OSError):
        return without_result("unavailable", "The file of this observation cannot be read.")

    itself = Match(
        channel=(frequency - grid.first_channel_hz) / grid.channel_width_hz,
        drift_channels=round(signal.drift_hz_per_s / per_channel),
        half_width_channels=int(
            (candidate.physical_coordinates.get("bandwidth_hz") or 0.0) / grid.channel_width_hz / 2
        ),
        snr=signal.snr,
    )
    matches = drop_repeats(found, itself)

    others = [
        (other.candidate_id, known)
        for other in candidate_service.list_candidates(observation_id=record.id, limit=1000)[0]
        if other.candidate_id != candidate.candidate_id
        and not isinstance(known := measured_signal(other, grid), str)
    ]

    def saved_as(match: Match, match_hz: float, match_drift: float) -> str | None:
        reach = (match.half_width_channels + 2) * grid.channel_width_hz
        near = [
            (distance, candidate_id)
            for candidate_id, known in others
            if (
                distance := abs(
                    known.frequency_hz + known.drift_hz_per_s * (middle_s - known.time_s) - match_hz
                )
            )
            <= reach
            and abs(known.drift_hz_per_s - match_drift)
            <= 2 * known.drift_uncertainty_hz_per_s + per_channel
        ]
        return min(near)[1] if near else None

    listed = []
    for match in matches[:MAX_LISTED]:
        hz = grid.first_channel_hz + match.channel * grid.channel_width_hz
        rate = match.drift_channels * per_channel
        listed.append(
            LookAlike(
                frequency_hz=round(hz, 3),
                offset_hz=round(hz - frequency, 3),
                drift_rate_hz_per_s=round(rate, 6),
                kind="same" if rate * signal.drift_hz_per_s > 0 else "mirrored",
                integrated_snr=match.snr,
                candidate_id=saved_as(match, hz, rate),
            )
        )
    return LookAlikeSearch(
        candidate_id=candidate.candidate_id,
        status="searched",
        drift_rate_hz_per_s=signal.drift_hz_per_s,
        tolerance_hz_per_s=tolerance,
        searched_from_hz=grid.first_channel_hz - grid.channel_width_hz / 2,
        searched_to_hz=grid.first_channel_hz + (grid.n_freq - 0.5) * grid.channel_width_hz,
        total_matches=len(matches),
        matches=listed,
        explanation=_explain(len(matches)),
    )


def _explain(count: int) -> str:
    if count == 0:
        return (
            "No other signal in this file drifts like the candidate or exactly opposite. That does "
            "not rule out interference: a related signal can lie outside this file's band or be "
            "too weak."
        )
    signals = "1 other signal" if count == 1 else f"{count} other signals"
    return (
        f"{signals} in this file {'drifts' if count == 1 else 'drift'} like the candidate or "
        "exactly opposite. Equipment on the ground often makes such families of signals, so this "
        "points to interference, but a match can also be chance."
    )
