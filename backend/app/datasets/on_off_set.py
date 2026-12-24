"""Simulated ON/OFF set in which every check of the app decides something.

Six files, alternately on and off a made-up target, shaped like Breakthrough Listen's fine
resolution product. What was planted is known here only: the files do not say it, and nothing in
the analysis reads this module.
"""

from pathlib import Path
from typing import Literal, NamedTuple

import astropy.units as u
import numpy as np
from astropy.coordinates import Angle
from blimpy import Waterfall

SEED = 42
N_FREQ, N_TIME = 65_536, 16
CHANNEL_HZ, STEP_S = 2.7939677238464355, 18.253611008
FIRST_CHANNEL_HZ = 1476.2e6
POINTING_S = N_TIME * STEP_S
SLEW_S = 30.0
START_MJD = 60000.3833
RA_DEG, DEC_DEG = 210.0, 20.0
# Each value averages this many spectra, which sets its noise to 1/sqrt(51) of the mean
SPECTRA_PER_VALUE = 51
ROLES: tuple[Literal["ON", "OFF"], ...] = ("ON", "OFF") * 3


class PlantedTone(NamedTuple):
    """A tone that keeps its drift over the whole set; a slew does not interrupt it."""

    label: str
    start_channel: float
    drift_hz_per_s: float
    is_in_off: bool
    snr: float


# The drift of A is what earth_drift() gives for this position and time; a test compares them.
# Irregular spacings, because evenly spaced tones would count as a comb. C and its look-alikes
# start on channel centres and move 6 whole channels in a file: a fraction would round differently
# for each tone, and their equal drifts would be measured as different.
TONES = (
    PlantedTone("A", 43450.7, -0.141, False, 28.0),
    PlantedTone("B", 49893.2, 0.03, True, 32.0),
    PlantedTone("C", 13349.7, 0.0612, False, 45.0),
    PlantedTone("look-alike of C, same drift", 21653.7, 0.0612, False, 40.0),
    PlantedTone("look-alike of C, opposite drift", 7766.3, -0.0612, False, 40.0),
)


def filename(index: int) -> str:
    """The guide of the frontend finds the set by these names (src/lib/guide.ts)."""
    return f"synthetic_on_off_set_{index + 1}_{ROLES[index].lower()}.fil"


def frequency_hz(tone: PlantedTone, time_s: float) -> float:
    """Frequency of a tone, with the time counted from the start of the set."""
    return FIRST_CHANNEL_HZ + tone.start_channel * CHANNEL_HZ + tone.drift_hz_per_s * time_s


def write_pointing(path: Path, index: int, seed: int = SEED) -> None:
    """Generate one file of the set. Each has its own seed, so any one can be made again."""
    is_on = ROLES[index] == "ON"
    start_s = index * (POINTING_S + SLEW_S)
    rng = np.random.default_rng([seed, index])
    values = rng.gamma(SPECTRA_PER_VALUE, 1 / SPECTRA_PER_VALUE, (N_TIME, N_FREQ))
    rows = np.arange(N_TIME)
    for tone in TONES:
        if is_on or tone.is_in_off:
            elapsed_s = start_s + (rows + 0.5) * STEP_S
            channel = tone.start_channel + tone.drift_hz_per_s * elapsed_s / CHANNEL_HZ
            left = np.floor(channel).astype(int)
            power = tone.snr / np.sqrt(N_TIME * SPECTRA_PER_VALUE)
            values[rows, left] += power * (left + 1 - channel)
            values[rows, left + 1] += power * (channel - left)

    header = {
        "fch1": (FIRST_CHANNEL_HZ + (N_FREQ - 1) * CHANNEL_HZ) / 1e6,
        "foff": -CHANNEL_HZ / 1e6,
        "nchans": N_FREQ,
        "tsamp": STEP_S,
        "nbits": 32,
        "nifs": 1,
        "tstart": START_MJD + start_s / 86400,
        # "SYNTH" is what marks an observation as synthetic everywhere in the app
        "source_name": "SYNTH-TARGET" if is_on else f"SYNTH-OFF-{index // 2 + 1}",
        "telescope_id": 6,
        "src_raj": Angle(RA_DEG * u.deg).to(u.hourangle),
        "src_dej": Angle((DEC_DEG if is_on else DEC_DEG + 1 + index / 2) * u.deg),
    }
    data = values[:, None, ::-1].astype(np.float32)
    Waterfall(header_dict=header, data_array=data).write_to_fil(str(path))
