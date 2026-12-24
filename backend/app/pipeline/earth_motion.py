"""Drift that the Earth's own motion gives to a distant transmitter, next to the measured one.

A transmitter of constant frequency far outside the solar system still drifts for us, because the
telescope accelerates: the Earth turns and moves around the Sun.
"""

import re
from math import ceil, floor, hypot, log10, radians
from typing import Literal

import astropy.units as u
from astropy.constants import c
from astropy.coordinates import EarthLocation, SkyCoord, get_body_barycentric_posvel
from astropy.time import Time
from astropy.utils import iers
from pydantic import BaseModel, Field

from app.candidates.schemas import Candidate
from app.ingestion.models import ObservationRecordInternal
from app.pipeline.cadence import latest_drift
from app.pipeline.scan import MAX_TILE_ROWS
from app.schemas.observations import ScientificMetadata, is_synthetic_source

# Never go online, and use the bundled table however old it is. Outside it the Earth's rotation
# angle is off by at most a minute or two, which changes the result by less than 1%.
iers.conf.auto_download = False
iers.conf.auto_max_age = None
iers.conf.iers_degraded_accuracy = "ignore"

# Name pattern, SIGPROC id, longitude and latitude in degrees, height in metres. LOFAR and CHIME
# are left out: one is spread over Europe, the other does not point.
TELESCOPES: tuple[tuple[str, int | None, float, float, float], ...] = (
    (r"\bgbt\b|green ?bank", 6, -79.8398, 38.4331, 807),
    (r"arecibo", 1, -66.7528, 18.3442, 497),
    (r"\booty\b", 2, 76.6660, 11.3834, 2240),
    (r"nan[cç]ay", 3, 2.1970, 47.3800, 180),
    (r"parkes|murriyang", 4, 148.2635, -32.9984, 392),
    (r"jodrell|lovell", 5, -2.3085, 53.2367, 78),
    (r"\bu?gmrt\b|metrewave", 7, 74.0497, 19.0965, 588),
    (r"effelsberg", 8, 6.8836, 50.5247, 416),
    (r"allen telescope|\bata\b", 9, -121.4700, 40.8170, 1008),
    (r"sardinia", 10, 9.2451, 39.4930, 671),
    (r"very large array|\bj?vla\b", 12, -107.6177, 34.0790, 2115),
    (r"meerkat", 64, 21.4439, -30.7110, 1086),
    (r"\bfast\b", None, 106.8566, 25.6529, 1110),
)
# The source may sit anywhere in the beam, which is about this wide at 1.4 GHz
POSITION_ERROR_RAD: float = radians(0.15)
# 1950 to 2100; anything else is a placeholder or a damaged header
VALID_MJD: tuple[float, float] = (33282.0, 88069.0)
STEP_S: float = 30.0

Comparison = Literal["consistent", "different", "not_resolvable", "not_measured", "unavailable"]


class EarthMotion(BaseModel):
    """Expected and measured drift of one candidate. None means unknown."""

    candidate_id: str
    telescope: str | None = None
    expected_drift_hz_per_s: float | None = None
    rotation_drift_hz_per_s: float | None = None
    orbit_drift_hz_per_s: float | None = None
    measured_drift_hz_per_s: float | None = None
    measured_uncertainty_hz_per_s: float | None = None
    resolution_hz_per_s: float | None = Field(
        default=None, description="One channel over the time of the track"
    )
    comparison: Comparison = "unavailable"
    explanation: str = ""


def locate_telescope(metadata: ScientificMetadata) -> EarthLocation | None:
    """Position of the telescope the file names; the numeric id counts more than the name."""
    telescope_id = (metadata.raw_header or {}).get("telescope_id")
    name = (metadata.telescope_name or "").lower()
    for pattern, known_id, lon, lat, height in TELESCOPES:
        if telescope_id == known_id if telescope_id is not None else re.search(pattern, name):
            return EarthLocation.from_geodetic(lon * u.deg, lat * u.deg, height * u.m)
    return None


def earth_drift(
    location: EarthLocation, ra_deg: float, dec_deg: float, mjd: float, frequency_hz: float
) -> tuple[float, float]:
    """Drift in Hz/s from the Earth's rotation and from its orbit, in that order.

    A telescope moving towards the source at speed v receives f (1 + v/c), so the drift is f/c
    times the acceleration towards the source. Seen high in the sky, the source is on the outside
    of the telescope's circle, so the rotation makes its frequency fall: the drift is negative.
    """
    direction = SkyCoord(ra_deg * u.deg, dec_deg * u.deg, frame="icrs").cartesian
    before, after = (
        Time(mjd, sign * STEP_S / 86400, format="mjd", scale="utc") for sign in (-1, 1)
    )

    def drift(velocity_before: object, velocity_after: object) -> float:
        gained = direction.dot(velocity_after - velocity_before)  # type: ignore[operator]
        return float((frequency_hz * gained / c / (2 * STEP_S)).to_value(u.one))

    rotation = drift(*(location.get_gcrs_posvel(t)[1] for t in (before, after)))
    orbit = drift(
        *(get_body_barycentric_posvel("earth", t, ephemeris="builtin")[1] for t in (before, after))
    )
    return rotation, orbit


def explain_earth_motion(
    candidate: Candidate, record: ObservationRecordInternal | None
) -> EarthMotion:
    """Compare the candidate's drift with the one the Earth's motion would give it."""
    out = EarthMotion(candidate_id=candidate.candidate_id)
    if record is None:
        out.explanation = "The observation of this candidate is no longer stored."
        return out
    meta, coords = record.metadata, candidate.physical_coordinates
    out.telescope = meta.telescope_name

    drift = latest_drift(candidate)
    if drift:
        out.measured_drift_hz_per_s = drift["drift_rate_hz_per_s"]
        out.measured_uncertainty_hz_per_s = drift.get("uncertainty_hz_per_s")
    step_s = meta.time_step_seconds
    # Without a track, or with one saved before its time was, no more than one tile was searched
    time_s = (drift or {}).get("integration_time_s") or min(
        coords.get("duration_s") or 0.0, MAX_TILE_ROWS * (step_s or 0.0)
    )
    if time_s and meta.channel_spacing_mhz:
        out.resolution_hz_per_s = abs(meta.channel_spacing_mhz) * 1e6 / time_s

    location = locate_telescope(meta)
    frequency, centre_s = coords.get("freq_center_hz"), coords.get("time_center_s")
    ra, dec, start = meta.ra_deg, meta.dec_deg, meta.start_mjd
    missing = [
        text
        for text, is_missing in (
            ("a telescope with a known position", location is None),
            # Writers that do not know the position put 0, 0
            ("the sky position", None in (ra, dec) or ra == dec == 0 or abs(dec or 0) > 90),
            ("the time", centre_s is None or not VALID_MJD[0] <= (start or 0) <= VALID_MJD[1]),
            ("the frequency", not frequency),
        )
        if is_missing
    ]
    if missing:
        out.explanation = (
            f"This observation does not give {_join(missing)}, so the drift caused by the "
            "Earth's motion cannot be calculated."
        )
        return out
    if (meta.raw_header or {}).get("barycentric") == 1:
        out.explanation = (
            "This file is already corrected for the Earth's motion, so there is no such drift "
            "left to compare with."
        )
        return out
    assert ra is not None and dec is not None and start is not None
    assert frequency is not None and centre_s is not None

    rotation, orbit = earth_drift(location, ra, dec, start + centre_s / 86400, frequency)
    out.rotation_drift_hz_per_s = round(rotation, 6)
    out.orbit_drift_hz_per_s = round(orbit, 6)
    expected = out.expected_drift_hz_per_s = round(
        out.rotation_drift_hz_per_s + out.orbit_drift_hz_per_s, 6
    )
    out.comparison, out.explanation = _compare(out, expected, frequency)
    if candidate.is_synthetic or is_synthetic_source(meta, record.provenance):
        out.explanation += (
            " This is simulated data: its sky position is made up, so the comparison only shows "
            "how the method works."
        )
    return out


def _compare(motion: EarthMotion, expected: float, frequency_hz: float) -> tuple[Comparison, str]:
    """Two drifts agree if they differ by at most twice their combined uncertainty.

    The quoted uncertainty of a measured drift holds the truth within twice its size in 97% of
    simulated cases. The expected drift is uncertain because the source may be off the beam centre.
    """
    measured, resolution = motion.measured_drift_hz_per_s, motion.resolution_hz_per_s or 0.0
    # The largest acceleration, that of the equator plus that of the orbit, is 0.04 m/s2
    expected_error = frequency_hz * 0.04 / c.value * POSITION_ERROR_RAD
    limit = 2 * hypot(motion.measured_uncertainty_hz_per_s or resolution / 2, expected_error)
    prediction = (
        f"The Earth's motion alone would give a distant source a drift of {_signed(expected)} Hz/s."
    )

    if measured is not None and abs(measured - expected) > limit:
        return "different", (
            f"{prediction} The measured drift, {_signed(measured)} Hz/s, differs by more than the "
            f"{limit:.2g} Hz/s that the uncertainty allows. This does not rule a source out: a "
            "transmitter can move or change its own frequency."
        )
    if abs(expected) <= max(limit, resolution):
        return "not_resolvable", (
            f"{prediction} This observation cannot tell that apart from no drift at all: a drift "
            f"must be larger than about {_round_up(max(limit, resolution)):g} Hz/s to show here. A "
            "longer observation or narrower channels would be needed."
        )
    if measured is None:
        return "not_measured", (
            f"{prediction} No drift was measured for this candidate, so there is nothing to "
            "compare it with."
        )
    return "consistent", (
        f"{prediction} The measured drift, {_signed(measured)} Hz/s, agrees with it within the "
        f"uncertainty of {limit:.2g} Hz/s. This is not evidence for an extraterrestrial origin: "
        "interference can drift at the same rate by chance."
    )


def _signed(rate: float) -> str:
    return f"{rate:+.3f}" if round(rate, 3) else "0"


def _round_up(value: float) -> float:
    """Two digits, never below the value, so that the text cannot contradict the comparison."""
    digits = 1 - floor(log10(value))
    return float(round(ceil(value * 10**digits) / 10**digits, digits))


def _join(items: list[str]) -> str:
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} or {items[-1]}"
