"""Drift expected from the Earth's motion, checked against formulas that do not use astropy."""

import socket
from collections.abc import Callable, Iterator
from math import cos, radians, sin
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.pipeline.earth_motion import TELESCOPES, earth_drift, locate_telescope
from app.schemas.observations import ScientificMetadata
from tests.helpers import create_synthetic_filterbank

C = 299_792_458.0
GBT = locate_telescope(ScientificMetadata(telescope_name="Green Bank Telescope (GBT)"))
FREQUENCY_HZ = 1.42e9


def _by_hand(lat: float, lon: float, ra: float, dec: float, mjd: float) -> tuple[float, float]:
    """Circular motion about the Earth's axis, and the Sun's pull on the Earth."""
    days = mjd - 51544.5
    hour_angle = radians(280.46062 + 360.98564737 * days + lon - ra)
    axis_distance = 6_378_137 / (1 - 0.00669438 * sin(radians(lat)) ** 2) ** 0.5 * cos(radians(lat))
    omega = 7.2921159e-5
    rotation = -(omega**2) * axis_distance * cos(radians(dec)) * cos(hour_angle)

    anomaly = radians(357.528 + 0.9856003 * days)
    sun = radians(280.460 + 0.9856474 * days + 1.915 * sin(anomaly) + 0.02 * sin(2 * anomaly))
    distance = (1.00014 - 0.01671 * cos(anomaly)) * 1.495978707e11
    tilt = radians(23.439)
    to_sun = (cos(sun), sin(sun) * cos(tilt), sin(sun) * sin(tilt))
    r, d = radians(ra), radians(dec)
    to_source = (cos(d) * cos(r), cos(d) * sin(r), sin(d))
    orbit = (
        1.32712440018e20 / distance**2 * sum(a * b for a, b in zip(to_sun, to_source, strict=True))
    )
    return FREQUENCY_HZ / C * rotation, FREQUENCY_HZ / C * orbit


@pytest.mark.parametrize("mjd", [51600.3, 57563.8086, 59000.9])
@pytest.mark.parametrize(("ra", "dec"), [(108.9586, 47.2389), (297.7, 8.9), (10.0, -25.0)])
def test_matches_a_hand_calculation(mjd: float, ra: float, dec: float) -> None:
    rotation, orbit = earth_drift(GBT, ra, dec, mjd, FREQUENCY_HZ)
    by_hand = _by_hand(38.4331, -79.8398, ra, dec, mjd)
    assert rotation == pytest.approx(by_hand[0], abs=0.001)
    assert orbit == pytest.approx(by_hand[1], abs=0.001)


def test_sign_and_size_of_the_rotation() -> None:
    """High in the sky the frequency falls, below the horizon it would rise."""
    drifts = [earth_drift(GBT, ra, 0.0, 59000.0, FREQUENCY_HZ)[0] for ra in range(0, 360, 5)]
    lst = (280.46062 + 360.98564737 * (59000.0 - 51544.5) - 79.8398) % 360
    assert abs(range(0, 360, 5)[int(np.argmin(drifts))] - lst) <= 5
    assert min(drifts) == pytest.approx(-0.126, abs=0.002)
    assert max(drifts) == pytest.approx(0.126, abs=0.002)


def test_real_crop_of_hip_35136() -> None:
    rotation, orbit = earth_drift(GBT, 108.9586, 47.2389, 57563.80878, 1.3401e9)
    assert rotation + orbit == pytest.approx(-0.055, abs=0.001)


@pytest.mark.parametrize("mjd", [35000.0, 70000.0, 88000.0])
def test_dates_outside_the_bundled_table_stay_offline(
    monkeypatch: pytest.MonkeyPatch, mjd: float
) -> None:
    def refuse(*args: object, **kwargs: object) -> None:
        raise AssertionError("went online")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr("astropy.utils.data.download_file", refuse)
    monkeypatch.setattr("astropy.utils.iers.iers.download_file", refuse)
    rotation, orbit = earth_drift(GBT, 108.9586, 47.2389, mjd, FREQUENCY_HZ)
    by_hand = _by_hand(38.4331, -79.8398, 108.9586, 47.2389, mjd)
    assert (rotation, orbit) == pytest.approx(by_hand, abs=0.003)


def test_telescopes_are_found_by_id_before_name() -> None:
    def longitude(name: str | None, telescope_id: int | None = None) -> float | None:
        header = {} if telescope_id is None else {"telescope_id": telescope_id}
        place = locate_telescope(ScientificMetadata(telescope_name=name, raw_header=header))
        return None if place is None else round(float(place.lon.deg), 1)

    assert longitude("GBT") == longitude("Green Bank Telescope") == -79.8
    assert longitude("MeerKAT Radio Telescope", 64) == 21.4
    # Files stored when id 11 was wrongly called MeerKAT
    assert longitude("MeerKAT Radio Telescope", 11) is None
    for unknown in ("Fake / Simulated Data", "SRT", "breakfast", "", None):
        assert longitude(unknown) is None
    assert all(-90 < lat < 90 and -180 < lon < 180 for _, _, lon, lat, _ in TELESCOPES)


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings())) as test_client:
        yield test_client


Candidate = Callable[..., dict[str, Any]]


@pytest.fixture
def motion(client: TestClient, tmp_path: Path) -> Candidate:
    """Upload a tone of the given drift, make it a candidate and ask for its Earth motion."""

    def ask(drift: float | None, n_time: int = 400, **header: Any) -> dict[str, Any]:
        rows = np.arange(n_time)
        data = np.random.default_rng(5).normal(10.0, 1.0, (n_time, 256))
        if drift is not None:
            data[rows, 128 + np.rint(drift * rows / 2.0).astype(int)] += 4.0
        else:
            data[10:14, 120:136] += 9.0
        path = create_synthetic_filterbank(
            tmp_path / "m.fil", fch1=1420.0, foff=2e-6, tsamp=1.0, values=data,
            **{"source_name": "TARGET", "tstart": 59000.3, **header},
        )  # fmt: skip
        with path.open("rb") as handle:
            upload = client.post("/api/observations", files={"file": ("m.fil", handle)}).json()
        region = {"time_start": 0, "time_stop": n_time, "freq_start": 100, "freq_stop": 156}
        candidate = client.post(
            "/api/candidates", json={"observation_id": upload["id"], "target_region": region}
        ).json()
        reply = client.get(f"/api/candidates/{candidate['candidate_id']}/earth-motion")
        assert reply.status_code == 200, reply.text
        after = client.get(f"/api/candidates/{candidate['candidate_id']}").json()
        assert after == candidate
        return dict(reply.json())

    return ask


KEYS = {
    "candidate_id", "telescope", "expected_drift_hz_per_s", "rotation_drift_hz_per_s",
    "orbit_drift_hz_per_s", "measured_drift_hz_per_s", "measured_uncertainty_hz_per_s",
    "resolution_hz_per_s", "comparison", "explanation",
}  # fmt: skip


def test_a_drift_like_the_earths_is_consistent(motion: Candidate) -> None:
    expected = motion(0.0)["expected_drift_hz_per_s"]
    assert abs(expected) > 0.02
    reply = motion(expected)
    assert set(reply) == KEYS
    assert reply["comparison"] == "consistent"
    assert reply["measured_drift_hz_per_s"] == pytest.approx(expected, abs=0.01)
    assert reply["resolution_hz_per_s"] == pytest.approx(2.0 / 400)
    assert reply["expected_drift_hz_per_s"] == pytest.approx(
        reply["rotation_drift_hz_per_s"] + reply["orbit_drift_hz_per_s"]
    )
    assert "not evidence for an extraterrestrial origin" in reply["explanation"]
    assert "simulated" not in reply["explanation"]


def test_other_drifts_are_different(motion: Candidate) -> None:
    for drift in (0.0, 0.2):
        reply = motion(drift)
        assert reply["comparison"] == "different"
        assert "does not rule a source out" in reply["explanation"]
        assert "+0.000" not in reply["explanation"]


def test_short_observation_cannot_tell(motion: Candidate) -> None:
    reply = motion(0.0, n_time=16)
    assert reply["comparison"] == "not_resolvable"
    assert reply["resolution_hz_per_s"] == pytest.approx(2.0 / 16)
    shown = float(reply["explanation"].split("larger than about ")[1].split()[0])
    assert shown >= abs(reply["expected_drift_hz_per_s"])
    # Even there, a fast drift is clearly not the Earth's
    assert motion(3.0, n_time=16)["comparison"] == "different"


def test_burst_has_nothing_to_compare(motion: Candidate) -> None:
    reply = motion(None)
    assert reply["comparison"] == "not_measured"
    assert reply["measured_drift_hz_per_s"] is None
    assert reply["measured_uncertainty_hz_per_s"] is None
    assert reply["expected_drift_hz_per_s"] is not None


@pytest.mark.parametrize(
    ("header", "named"),
    [
        ({"telescope_id": 0}, "telescope"),
        ({"telescope_id": None}, "telescope"),
        ({"ra_str": None}, "sky position"),
        ({"ra_str": "0h0m0s", "dec_str": "0d0m0s"}, "sky position"),
        ({"tstart": 0.0}, "time"),
    ],
)
def test_missing_facts_are_named(motion: Candidate, header: dict[str, Any], named: str) -> None:
    reply = motion(0.0, **header)
    assert reply["comparison"] == "unavailable"
    assert named in reply["explanation"]
    for key in ("expected_drift_hz_per_s", "rotation_drift_hz_per_s", "orbit_drift_hz_per_s"):
        assert reply[key] is None
    assert reply["measured_drift_hz_per_s"] is not None


def test_simulated_data_says_its_position_is_made_up(motion: Candidate) -> None:
    reply = motion(0.0, source_name="SYNTHETIC-BEACON")
    assert reply["expected_drift_hz_per_s"] is not None
    assert "position is made up" in reply["explanation"]


def test_unknown_candidate_is_404(client: TestClient) -> None:
    assert client.get("/api/candidates/none/earth-motion").status_code == 404
