"""The simulated ON/OFF set: how it loads, and what the unchanged pipeline makes of its signals."""

import time
from typing import Any

import pytest
from astropy import units as u
from astropy.coordinates import EarthLocation
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.datasets import on_off_set
from app.datasets.demo import ON_OFF_SET_ID
from app.main import create_app
from app.pipeline.earth_motion import earth_drift

LOAD = f"/api/public-datasets/demo-samples/{ON_OFF_SET_ID}/load"
Reply = dict[str, Any]


@pytest.fixture
def client() -> Any:
    with TestClient(create_app(Settings())) as test_client:
        yield test_client


def stored(client: TestClient) -> list[Reply]:
    items: list[Reply] = client.get("/api/observations").json()["items"]
    return items


def test_signal_a_drifts_as_the_earths_motion_predicts() -> None:
    green_bank = EarthLocation.from_geodetic(-79.8398 * u.deg, 38.4331 * u.deg, 807 * u.m)
    tone = on_off_set.TONES[0]
    length_days = 6 * (on_off_set.POINTING_S + on_off_set.SLEW_S) / 86400
    for mjd in (on_off_set.START_MJD, on_off_set.START_MJD + length_days):
        predicted = sum(
            earth_drift(
                green_bank,
                on_off_set.RA_DEG,
                on_off_set.DEC_DEG,
                mjd,
                on_off_set.frequency_hz(tone, 0),
            )
        )
        assert tone.drift_hz_per_s == pytest.approx(predicted, rel=0.02)


def test_the_set_loads_once_and_replaces_only_a_deleted_file(client: TestClient) -> None:
    first = client.post(LOAD).json()
    assert [p["role"] for p in first["pointings"]] == ["ON", "OFF"] * 3
    observations = [p["observation"] for p in first["pointings"]]
    assert first["observation"] == observations[0]
    assert first["is_duplicate"] is False
    assert all(o["is_synthetic"] for o in observations)
    assert [o["original_filename"] for o in observations] == [
        on_off_set.filename(i) for i in range(6)
    ]
    starts = [o["metadata"]["start_mjd"] for o in observations]
    assert starts == sorted(starts)
    info = client.get("/api/public-datasets/demo-samples").json()[0]
    assert info["file_count"] == 6
    assert info["file_size_bytes"] == sum(o["file_size_bytes"] for o in observations)

    again = client.post(LOAD).json()
    assert again["is_duplicate"] is True
    assert again["pointings"] == first["pointings"]

    client.delete(f"/api/observations/{observations[3]['id']}")
    repaired = client.post(LOAD).json()
    assert repaired["is_duplicate"] is False
    assert len(stored(client)) == 6
    changed = [
        i for i, p in enumerate(repaired["pointings"]) if p["observation"] != observations[i]
    ]
    assert changed == [3]


def test_each_check_decides_as_the_guide_says(client: TestClient) -> None:
    """Fixes the lesson of the demo: A passes, B fails ON/OFF, C fails only the look-alikes."""
    pointings = client.post(LOAD).json()["pointings"]
    ids: dict[str, list[str]] = {"ON": [], "OFF": []}
    for pointing in pointings:
        ids[pointing["role"]].append(pointing["observation"]["id"])
    for observation_id in ids["ON"]:
        run = client.post(f"/api/observations/{observation_id}/runs", json={}).json()
        while run["status"] in ("pending", "running"):
            time.sleep(0.1)
            run = client.get(f"/api/observations/{observation_id}/runs/{run['run_id']}").json()
        assert run["status"] == "completed"
        assert len(run["candidate_ids"]) == len(on_off_set.TONES), "a tone is missing, or noise"

    report = client.post(
        "/api/cadences",
        json={"on_observation_ids": ids["ON"], "off_observation_ids": ids["OFF"]},
    ).json()
    signals = client.get("/api/public-datasets/demo-samples").json()[0]["signals"]
    assert [s["label"] for s in signals] == ["A", "B", "C"]

    def outcomes(label: str) -> list[tuple[Reply, Reply, Reply]]:
        megahertz = next(s["frequency_mhz"] for s in signals if s["label"] == label)
        found = [
            c for c in report["comparisons"] if abs(c["frequency_hz"] / 1e6 - megahertz) < 1e-3
        ]
        assert {c["observation_id"] for c in found} == set(ids["ON"])
        assert len(found) == 3
        path = "/api/candidates/{}/{}"
        return [
            (
                c,
                client.get(path.format(c["candidate_id"], "earth-motion")).json(),
                client.get(path.format(c["candidate_id"], "look-alikes")).json(),
            )
            for c in found
        ]

    for comparison, earth, alike in outcomes("A"):
        assert comparison["result"]["disposition_recommendation"] == "ON_TARGET_ONLY"
        assert earth["comparison"] == "consistent"
        assert (alike["status"], alike["total_matches"]) == ("searched", 0)
    for comparison, _, _ in outcomes("B"):
        assert comparison["result"]["disposition_recommendation"] == "LIKELY_RFI"
        assert comparison["score_after"] < comparison["score_before"] / 2
    for comparison, _, alike in outcomes("C"):
        assert comparison["result"]["disposition_recommendation"] == "ON_TARGET_ONLY"
        assert sorted(m["kind"] for m in alike["matches"]) == ["mirrored", "same"]
        assert comparison["score_after"] > 80, "the guide says that the score stays high"
