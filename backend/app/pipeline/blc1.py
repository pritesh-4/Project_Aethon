"""blc1 walkthrough: the published story next to AETHON's own tools run on a simulation of it.

The telescope data are not included. Every array here is simulated from published parameters.
"""

from datetime import UTC, datetime, timedelta
from functools import lru_cache

import numpy as np
from pydantic import BaseModel, Field

from app.analysis.cadence import CadenceAnalysisResult, CadenceHit, CadencePointing
from app.analysis.rfi_rules import evaluate_terrestrial_rfi_rules
from app.pipeline.cadence import (
    SECONDS_PER_DAY,
    PointingGrid,
    ReadSlice,
    Signal,
    compare_signal,
    look_for,
)
from app.processing.dedoppler import DriftTrack, find_drift_tracks

SMITH = "Smith et al. 2021, Nature Astronomy (arXiv:2111.08007)"
SHEIKH = "Sheikh et al. 2021, Nature Astronomy (arXiv:2111.06350)"

FREQUENCY_HZ: float = 982.002571e6
DRIFT_HZ_PER_S: float = 0.038
MEAN_SNR: float = 17.956
CHANNEL_HZ: float = 3.81
STEP_S: float = 16.78
ON_S: float = 1800.0
OFF_S: float = 300.0
FIRST_SEEN = datetime(2019, 4, 29, 13, 17, 35, tzinfo=UTC)
MJD_EPOCH = datetime(1858, 11, 17, tzinfo=UTC)

N_PAIRS: int = 4
N_FREQ: int = 512
START_CHANNEL: int = 200
DISPLAY_CHANNELS: tuple[int, int] = (170, 314)
DISPLAY_TIME_AVERAGE: int = 4


class PublishedFact(BaseModel):
    """One published value and the paper that states it."""

    label: str
    value: str
    source: str


class WalkthroughBlock(BaseModel):
    """One pointing inside a stacked spectrogram, as rows [row_start, row_stop)."""

    pointing: CadencePointing
    row_start: int
    row_stop: int


class SimulatedCadence(BaseModel):
    """A simulated cadence and what AETHON measured in it."""

    blocks: list[WalkthroughBlock]
    values: list[list[float]] = Field(..., description="Stacked power [row][offset], averaged")
    offsets_hz: list[float] = Field(..., description="Offset from the first detection per column")
    signal: Signal
    hits: list[CadenceHit]
    result: CadenceAnalysisResult


class Blc1Walkthrough(BaseModel):
    """Everything the walkthrough page shows."""

    is_simulated: bool = True
    simulation_note: str
    facts: list[PublishedFact]
    signal_cadence: SimulatedCadence
    lookalike_cadence: SimulatedCadence
    band_rule: str = Field(..., description="AETHON's interference rules at the blc1 frequency")
    sources: list[PublishedFact]


@lru_cache(maxsize=1)
def blc1_walkthrough() -> Blc1Walkthrough:
    """Simulate both cadences and measure them with the same code real observations go through."""
    rules = evaluate_terrestrial_rfi_rules("blc1", FREQUENCY_HZ, DRIFT_HZ_PER_S)
    return Blc1Walkthrough(
        simulation_note=(
            "Simulated data. Frequency, drift, average signal strength, resolution and pointing "
            "lengths are the published values. The drift is a constant here and slews are left "
            "out; the real drift changed slowly over the five hours."
        ),
        facts=[
            PublishedFact(label="Frequency", value="982.002571 MHz", source=SMITH),
            PublishedFact(label="Drift rate", value="0.038 Hz/s", source=SMITH),
            PublishedFact(label="Average signal-to-noise", value="17.956", source=SHEIKH),
            PublishedFact(label="First seen", value="29 April 2019, 13:17:35 UTC", source=SHEIKH),
            PublishedFact(label="Telescope", value="Parkes (Murriyang)", source=SMITH),
            PublishedFact(
                label="Pointings",
                value="30 min on Proxima Centauri, 5 min on calibrators",
                source=SHEIKH,
            ),
            PublishedFact(label="Look-alikes found", value="36", source=SHEIKH),
        ],
        signal_cadence=_simulate("blc1", in_off=False, seed=1),
        lookalike_cadence=_simulate("lookalike", in_off=True, seed=2),
        band_rule=" ".join(rules.explanations),
        sources=[
            PublishedFact(
                label="A radio technosignature search towards Proxima Centauri resulting in a "
                "signal-of-interest",
                value="https://arxiv.org/abs/2111.08007",
                source=SMITH,
            ),
            PublishedFact(
                label="Analysis of the Breakthrough Listen signal of interest blc1 with a "
                "technosignature verification framework",
                value="https://arxiv.org/abs/2111.06350",
                source=SHEIKH,
            ),
        ],
    )


def _simulate(name: str, in_off: bool, seed: int) -> SimulatedCadence:
    """Build an ABABABAB cadence with one drifting tone and run the ON/OFF test on it."""
    rng = np.random.default_rng(seed)
    first_channel_hz = FREQUENCY_HZ - START_CHANNEL * CHANNEL_HZ
    epoch_s = (FIRST_SEEN - MJD_EPOCH) / timedelta(days=1) * SECONDS_PER_DAY

    pointings: list[CadencePointing] = []
    grids: list[PointingGrid] = []
    arrays: list[np.ndarray] = []
    elapsed = 0.0
    # The published average is over 30 minutes, so this is the power it needs in one sample
    amplitude = MEAN_SNR / np.sqrt(int(ON_S / STEP_S))
    for index in range(2 * N_PAIRS):
        is_on = index % 2 == 0
        n_time = int((ON_S if is_on else OFF_S) / STEP_S)
        values = rng.normal(10.0, 1.0, size=(n_time, N_FREQ))
        if is_on or in_off:
            times = elapsed + np.arange(n_time) * STEP_S
            channels = np.rint(START_CHANNEL + DRIFT_HZ_PER_S * times / CHANNEL_HZ).astype(int)
            values[np.arange(n_time), channels] += amplitude
        start = FIRST_SEEN + timedelta(seconds=elapsed)
        pointings.append(
            CadencePointing(
                observation_id=f"{name}-{index + 1}",
                pointing_type="ON" if is_on else "OFF",
                source_name="Proxima Centauri" if is_on else "Calibrator",
                start_mjd=(epoch_s + elapsed) / SECONDS_PER_DAY,
                start_time_utc=start.isoformat(),
            )
        )
        grids.append(
            PointingGrid(
                start_s=epoch_s + elapsed,
                step_s=STEP_S,
                n_time=n_time,
                first_channel_hz=first_channel_hz,
                channel_width_hz=CHANNEL_HZ,
                n_freq=N_FREQ,
            )
        )
        arrays.append(values)
        elapsed += ON_S if is_on else OFF_S

    signal = _measure(find_drift_tracks(arrays[0])[0], grids[0])
    hits = [
        CadenceHit(
            observation_id=pointings[0].observation_id,
            is_detected=True,
            snr=signal.snr,
            drift_rate_hz_per_s=signal.drift_hz_per_s,
            center_freq_hz=signal.frequency_hz,
        )
    ]
    for pointing, grid, values in zip(pointings[1:], grids[1:], arrays[1:], strict=True):
        hits.append(look_for(signal, pointing.observation_id, grid, _reader(values), values.size))

    rows: list[np.ndarray] = []
    blocks: list[WalkthroughBlock] = []
    lo, hi = DISPLAY_CHANNELS
    for pointing, values in zip(pointings, arrays, strict=True):
        whole = values.shape[0] // DISPLAY_TIME_AVERAGE * DISPLAY_TIME_AVERAGE
        shown = values[:whole, lo:hi].reshape(-1, DISPLAY_TIME_AVERAGE, hi - lo).mean(axis=1)
        blocks.append(
            WalkthroughBlock(
                pointing=pointing, row_start=len(rows), row_stop=len(rows) + len(shown)
            )
        )
        rows.extend(shown)
    return SimulatedCadence(
        blocks=blocks,
        values=np.round(np.array(rows), 2).tolist(),
        offsets_hz=[round((c - START_CHANNEL) * CHANNEL_HZ, 2) for c in range(lo, hi)],
        signal=signal,
        hits=hits,
        result=compare_signal(name, pointings, hits),
    )


def _measure(track: DriftTrack, grid: PointingGrid) -> Signal:
    span_s = (grid.n_time - 1) * grid.step_s
    middle = track.start_channel + track.drift_channels / 2
    return Signal(
        frequency_hz=round(grid.first_channel_hz + middle * grid.channel_width_hz, 3),
        time_s=grid.start_s + span_s / 2,
        drift_hz_per_s=round(track.drift_channels * grid.channel_width_hz / span_s, 6),
        snr=track.integrated_snr,
        duration_s=grid.n_time * grid.step_s,
        channel_width_hz=grid.channel_width_hz,
    )


def _reader(values: np.ndarray) -> ReadSlice:
    return lambda t0, t1, f0, f1: values[t0:t1, f0:f1]
