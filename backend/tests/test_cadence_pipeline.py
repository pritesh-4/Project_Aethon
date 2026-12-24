"""ON/OFF comparison over the HTTP API, its limits, and the blc1 walkthrough."""

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.analysis.cadence import CadencePointing
from app.core.config import Settings
from app.main import create_app
from app.pipeline.blc1 import DRIFT_HZ_PER_S, FREQUENCY_HZ, MEAN_SNR, blc1_walkthrough
from app.pipeline.cadence import PointingGrid, Signal, compare_signal, look_for
from tests.helpers import create_synthetic_filterbank
from tests.test_analysis_runs import _wait

START_MJD = 59000.0
GAP_S = 60.0
N_TIME = 32
N_FREQ = 2048
DF_HZ = 2.8


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings(max_slice_cells=40_000))) as test_client:
        yield test_client


def _pointing(client: TestClient, tmp_path: Path, index: int, target_only: bool) -> str:
    """Upload pointing `index`; tone 1 drifts and is in every pointing, tone 2 only on target."""
    data = np.random.default_rng(index).normal(100.0, 5.0, (N_TIME, N_FREQ))
    rows = np.arange(N_TIME)
    seconds = index * GAP_S + rows
    data[rows, 300 + np.rint(0.4 * seconds).astype(int)] += 15.0
    if target_only:
        data[rows, 1500 - np.rint(0.5 * seconds).astype(int)] += 15.0
    path = create_synthetic_filterbank(
        tmp_path / f"p{index}.fil",
        fch1=8421.3,
        foff=-DF_HZ / 1e6,
        tsamp=1.0,
        tstart=START_MJD + index * GAP_S / 86400,
        source_name="TARGET" if target_only else "REFERENCE",
        values=data,
    )
    with path.open("rb") as handle:
        return str(
            client.post("/api/observations", files={"file": (path.name, handle)}).json()["id"]
        )


def _analyse(client: TestClient, observation_id: str) -> None:
    run = client.post(f"/api/observations/{observation_id}/runs").json()
    assert _wait(client, observation_id, run["run_id"])["status"].startswith("completed")


def _compare(client: TestClient, on: list[str], off: list[str]) -> Any:
    return client.post("/api/cadences", json={"on_observation_ids": on, "off_observation_ids": off})


def test_signal_also_seen_off_target_is_downgraded(client: TestClient, tmp_path: Path) -> None:
    on1, off, on2 = (_pointing(client, tmp_path, i, i != 1) for i in range(3))
    assert "first" in _compare(client, [on1, on2], [off]).json()["message"]  # not analysed yet
    _analyse(client, on1)
    _analyse(client, on2)

    response = _compare(client, [on1, on2], [off])
    assert response.status_code == 200, response.text
    report = response.json()
    assert [p["pointing_type"] for p in report["pointings"]] == ["ON", "OFF", "ON"]
    assert len(report["comparisons"]) == 4
    for item in report["comparisons"]:
        everywhere = item["drift_rate_hz_per_s"] > 0
        result = item["result"]
        assert result["pattern"] == "ABA"
        assert result["detected_on_pointings"] == 2
        assert result["detected_off_pointings"] == int(everywhere)
        if everywhere:
            assert result["disposition_recommendation"] == "LIKELY_RFI"
            assert item["score_after"] < 0.3 * item["score_before"]
        else:
            assert result["disposition_recommendation"] == "ON_TARGET_ONLY"
            assert item["score_after"] == pytest.approx(item["score_before"], abs=0.1)

    # A second comparison replaces the first instead of stacking on it
    _compare(client, [on1, on2], [off])
    candidate = client.get(f"/api/candidates/{report['comparisons'][0]['candidate_id']}").json()
    assert sum(e["evidence_type"] == "cadence" for e in candidate["evidence_items"]) == 1
    assert candidate["current_assessment"]["version"] == 3


@pytest.fixture
def roomy_client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings())) as test_client:
        yield test_client


def _long_pointing(client: TestClient, tmp_path: Path, start_s: int, n: int, seed: int) -> str:
    """Upload `n` seconds of one tone that drifts by 0.1 Hz/s from second 0 of the ON pointing."""
    data = np.random.default_rng(seed).normal(10.0, 1.0, (n, 440))
    seconds = start_s + np.arange(n)
    data[np.arange(n), 200 + np.rint(0.1 * seconds / 3.0).astype(int)] += 3.0
    path = create_synthetic_filterbank(
        tmp_path / f"long{start_s}.fil", fch1=1420.0, foff=3e-6, tsamp=1.0,
        tstart=START_MJD + start_s / 86400, values=data,
    )  # fmt: skip
    with path.open("rb") as handle:
        return str(
            client.post("/api/observations", files={"file": (path.name, handle)}).json()["id"]
        )


def test_long_signal_is_followed_into_the_off_pointing(
    roomy_client: TestClient, tmp_path: Path
) -> None:
    """Regression: past 512 rows the centre time and frequency belonged to different moments."""
    client = roomy_client
    n = 1024
    on = _long_pointing(client, tmp_path, 0, n, seed=1)
    off = _long_pointing(client, tmp_path, n + 30, 512, seed=2)
    _analyse(client, on)
    (candidate,) = client.get(f"/api/candidates?observation_id={on}").json()["items"]
    coords = candidate["physical_coordinates"]
    true_hz = 1420e6 + 600 + 0.1 * coords["time_center_s"]
    assert coords["freq_center_hz"] == pytest.approx(true_hz, abs=6)
    assert coords["duration_s"] == n
    drift = next(e for e in candidate["evidence_items"] if e["evidence_type"] == "drift")
    assert drift["scores_or_parameters"]["integration_time_s"] == 512

    (item,) = _compare(client, [on], [off]).json()["comparisons"]
    assert item["result"]["disposition_recommendation"] == "LIKELY_RFI"
    found = item["hits"][1]
    assert found["expected_snr"] == pytest.approx(found["snr"], rel=0.15)


def _strip_integration_time(client: TestClient, observation_id: str, duration_s: float) -> str:
    """Turn the observation's candidate into one saved before the field existed."""
    repo = client.app.state.candidate_service.repository  # type: ignore[attr-defined]
    (candidate,), _ = repo.list_candidates(observation_id=observation_id)
    for item in candidate.evidence_items:
        item.scores_or_parameters.pop("integration_time_s", None)
    candidate.physical_coordinates["duration_s"] = duration_s
    repo.save_candidate(candidate)
    return str(candidate.candidate_id)


def test_candidates_saved_by_older_versions_still_work(
    roomy_client: TestClient, tmp_path: Path
) -> None:
    client = roomy_client
    on = _long_pointing(client, tmp_path, 0, 400, seed=3)
    off = _long_pointing(client, tmp_path, 430, 400, seed=4)
    _analyse(client, on)
    _strip_integration_time(client, on, duration_s=400.0)
    (item,) = _compare(client, [on], [off]).json()["comparisons"]
    assert item["result"]["disposition_recommendation"] == "LIKELY_RFI"

    candidate_id = _strip_integration_time(client, on, duration_s=2048.0)
    report = _compare(client, [on], [off]).json()
    assert report["comparisons"] == []
    assert "Analyse its observation again" in report["not_compared"][candidate_id]


def test_unusable_groups_are_refused(client: TestClient, tmp_path: Path) -> None:
    on = _pointing(client, tmp_path, 0, True)
    _analyse(client, on)
    assert _compare(client, [on], [on]).status_code == 422
    assert _compare(client, [on], []).status_code == 422
    assert _compare(client, [on], ["missing"]).status_code == 404


def _look(grid_changes: dict[str, Any], snr: float = 20.0) -> Any:
    grid = PointingGrid(
        start_s=100.0, step_s=1.0, n_time=32, first_channel_hz=1e9, channel_width_hz=1.0,
        n_freq=1024,
    ).model_copy(update=grid_changes)  # fmt: skip
    signal = Signal(
        frequency_hz=1e9 + 500, time_s=16.0, drift_hz_per_s=0.5, snr=snr, duration_s=32.0,
        channel_width_hz=1.0,
    )  # fmt: skip
    noise = np.random.default_rng(5).normal(0, 1, (grid.n_time, grid.n_freq))
    return look_for(signal, "off", grid, lambda a, b, c, d: noise[a:b, c:d], 250_000)


def test_silence_counts_only_where_the_signal_would_have_shown() -> None:
    assert _look({}).unusable_reason is None
    assert "outside" in _look({"first_channel_hz": 2e9}).unusable_reason
    assert "sensitive" in _look({}, snr=5.0).unusable_reason
    assert "time samples" in _look({"n_time": 4}).unusable_reason
    assert (
        "too far"
        in _look({"start_s": 1e6, "first_channel_hz": 1e9, "n_freq": 10**6}).unusable_reason
    )

    # With every OFF pointing unusable there is no test, and the score must not change
    pointings = [
        CadencePointing(observation_id=i, pointing_type=t, source_name=i, start_mjd=0.0)
        for i, t in (("on", "ON"), ("off", "OFF"))
    ]
    seen = _look({}).model_copy(update={"observation_id": "on", "is_detected": True})
    result = compare_signal("c", pointings, [seen, _look({"n_time": 4})])
    assert result.disposition_recommendation == "INCONCLUSIVE"
    assert result.score_multiplier == 1.0
    assert "not counted" in result.explanations[-1].replace("\n", " ")


def test_blc1_walkthrough_measures_what_was_published() -> None:
    walkthrough = blc1_walkthrough()
    assert walkthrough.is_simulated
    blc1, lookalike = walkthrough.signal_cadence, walkthrough.lookalike_cadence
    assert blc1.signal.drift_hz_per_s == pytest.approx(DRIFT_HZ_PER_S, abs=0.003)
    assert blc1.signal.snr == pytest.approx(MEAN_SNR, abs=2.0)
    # Reference frequency is the first detection; the tone drifts about 34 Hz by mid-pointing
    assert blc1.signal.frequency_hz == pytest.approx(FREQUENCY_HZ + 34, abs=8)
    # The honest lesson: blc1 passes the ON/OFF test, and only its look-alike fails it
    assert blc1.result.disposition_recommendation == "ON_TARGET_ONLY"
    assert blc1.result.total_off_pointings == 4
    assert lookalike.result.disposition_recommendation == "LIKELY_RFI"
    assert blc1.blocks[-1].row_stop == len(blc1.values)
    assert len(blc1.offsets_hz) == len(blc1.values[0])


def test_blc1_endpoint(client: TestClient) -> None:
    body = client.get("/api/case-studies/blc1").json()
    assert body["is_simulated"] is True
    assert all(fact["source"] for fact in body["facts"])
