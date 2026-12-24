"""Background analysis runs over the HTTP API: results, cancel, recovery, repeat requests."""

import threading
import time
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.pipeline import runner
from app.pipeline.runner import MAX_RESTARTS, RESTART_NOTE
from app.pipeline.scan import ScanCancelledError
from tests.helpers import create_synthetic_filterbank

FINISHED = {"completed", "completed_with_warnings", "failed", "cancelled"}


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings(max_slice_cells=40_000))) as test_client:
        yield test_client


def _signals(n_time: int = 32, n_freq: int = 2048) -> np.ndarray:
    data = np.random.default_rng(3).normal(100.0, 5.0, (n_time, n_freq))
    rows = np.arange(n_time)
    data[rows, 400 + np.rint(0.4 * rows).astype(int)] += 20.0
    data[rows, 1700] += 20.0
    return data


def _upload(client: TestClient, tmp_path: Path, values: np.ndarray, **header: Any) -> Any:
    path = create_synthetic_filterbank(
        tmp_path / "run.fil", fch1=8421.3, foff=-2.8e-6, tsamp=1.0, values=values, **header
    )
    with path.open("rb") as handle:
        return client.post("/api/observations", files={"file": ("run.fil", handle)})


def _wait(client: TestClient, observation_id: str, run_id: str) -> dict[str, Any]:
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        run = client.get(f"/api/observations/{observation_id}/runs/{run_id}").json()
        if run["status"] in FINISHED:
            return dict(run)
        time.sleep(0.05)
    raise AssertionError(f"Run did not finish: {run}")


def test_run_turns_a_file_into_scored_candidates(client: TestClient, tmp_path: Path) -> None:
    """Regression: a run was only registered, and API candidates never had any evidence."""
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    assert client.get(f"/api/observations/{obs_id}").json()["last_analyzed_at"] is None
    created = client.post(f"/api/observations/{obs_id}/runs")
    assert created.status_code == 201
    run = _wait(client, obs_id, created.json()["run_id"])

    assert run["status"].startswith("completed"), run["error_message"]
    assert run["progress_fraction"] == 1.0
    record = client.get("/api/observations").json()["items"][0]
    analyzed, completed = (
        datetime.fromisoformat(text) for text in (record["last_analyzed_at"], run["completed_at"])
    )
    assert analyzed == completed
    assert run["results_summary"]["cells_scanned"] == 32 * 2048
    # 128 channels of 2.8 Hz in 31 s; past one channel per 1 s sample the power smears
    searched = run["results_summary"]["drift_range_searched"]
    assert searched["max_hz_per_s"] == pytest.approx(128 * 2.8 / 31, rel=1e-3)
    assert searched["full_strength_up_to_hz_per_s"] == pytest.approx(2.8, rel=1e-3)
    assert len(run["candidate_ids"]) == run["results_summary"]["hits_found"] == 2

    candidates = client.get(f"/api/candidates?observation_id={obs_id}").json()["items"]
    drifting, stationary = sorted(
        candidates, key=lambda c: -abs(_evidence(c, "drift")["drift_rate_hz_per_s"])
    )
    for candidate in candidates:
        kinds = {e["evidence_type"] for e in candidate["evidence_items"]}
        assert kinds >= {"detection", "quality", "drift", "temporal", "rfi_rule"}
        assert {e["run_id"] for e in candidate["evidence_items"]} == {run["run_id"]}
        assert candidate["processing_run_ids"] == [run["run_id"]]
    # 0.4 channels per second at 2.8 Hz per channel
    assert abs(_evidence(drifting, "drift")["drift_rate_hz_per_s"]) == pytest.approx(1.12, abs=0.1)
    scores = [c["current_assessment"]["overall_score"] for c in (drifting, stationary)]
    assert scores[0] > scores[1] > 0


def _evidence(candidate: dict[str, Any], kind: str) -> dict[str, Any]:
    items = [e for e in candidate["evidence_items"] if e["evidence_type"] == kind]
    return dict(items[-1]["scores_or_parameters"])


def test_burst_candidate_claims_no_drift(client: TestClient, tmp_path: Path) -> None:
    """Regression: a few bright rows got a drift rate of 1500 Hz/s and 22 points for it."""
    data = np.random.default_rng(1).normal(10.0, 1.0, (64, 512))
    data[30:36, 200:215] += 6.0
    obs_id = _upload(client, tmp_path, data).json()["id"]
    run = client.post(f"/api/observations/{obs_id}/runs").json()
    summary = _wait(client, obs_id, run["run_id"])["results_summary"]
    assert summary["hits"][0]["drift_rate_hz_per_s"] is None

    (candidate,) = client.get(f"/api/candidates?observation_id={obs_id}").json()["items"]
    drift = _evidence(candidate, "drift")
    for key in ("drift_rate_hz_per_s", "uncertainty_hz_per_s", "integrated_snr"):
        assert drift[key] is None
    methods = {e["method_and_version"] for e in candidate["evidence_items"]}
    assert "drift_integration_v1" not in methods
    assessment = candidate["current_assessment"]
    assert assessment["component_contributions"]["doppler_drift"] == 0.0
    assert "doppler_drift_analysis" in assessment["missing_evidence"]
    assert _evidence(candidate, "rfi_rule")["drift_rate_hz_per_s"] is None
    assert client.get(f"/api/candidates/{candidate['candidate_id']}/dossier.pdf").status_code == 200


def test_repeating_a_run_updates_its_candidates(client: TestClient, tmp_path: Path) -> None:
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    ids = [
        _wait(client, obs_id, client.post(f"/api/observations/{obs_id}/runs").json()["run_id"])[
            "candidate_ids"
        ]
        for _ in range(2)
    ]
    assert sorted(ids[0]) == sorted(ids[1])
    listed = client.get(f"/api/candidates?observation_id={obs_id}").json()
    assert listed["total"] == 2
    assert all(c["current_assessment"]["version"] == 2 for c in listed["items"])


def test_runs_of_all_observations_are_listed_newest_first(
    client: TestClient, tmp_path: Path
) -> None:
    first = _upload(client, tmp_path, _signals()).json()["id"]
    second = _upload(client, tmp_path, _signals()[:, ::-1]).json()["id"]
    started = [client.post(f"/api/observations/{o}/runs").json()["run_id"] for o in (first, second)]
    _wait(client, second, started[1])
    listed = client.get("/api/runs").json()
    assert listed["total"] == 2
    assert [run["run_id"] for run in listed["items"]] == started[::-1]
    assert len(client.get("/api/runs", params={"limit": 1}).json()["items"]) == 1


def test_limit_on_candidates_is_reported(client: TestClient, tmp_path: Path) -> None:
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    created = client.post(
        f"/api/observations/{obs_id}/runs", json={"config": {"max_candidates": 1}}
    )
    run = _wait(client, obs_id, created.json()["run_id"])
    assert run["status"] == "completed_with_warnings"
    assert run["results_summary"]["hits_not_promoted"] == 1
    assert any("only the 1 strongest" in w for w in run["warnings"])


def test_synthetic_source_marks_its_candidates(client: TestClient, tmp_path: Path) -> None:
    record = _upload(client, tmp_path, _signals(), source_name="SYNTH-1").json()
    assert record["is_synthetic"] is True
    created = client.post(f"/api/observations/{record['id']}/runs")
    _wait(client, record["id"], created.json()["run_id"])
    candidates = client.get(f"/api/candidates?observation_id={record['id']}").json()["items"]
    assert candidates and all(c["is_synthetic"] for c in candidates)


@pytest.fixture
def slow_run(monkeypatch: pytest.MonkeyPatch) -> threading.Event:
    """Replace the science with a run that works until it is cancelled."""
    started = threading.Event()

    def execute(*args: Any, on_progress: Any, should_cancel: Any) -> Any:
        started.set()
        on_progress("scanning", 0.1)
        while not should_cancel():
            time.sleep(0.01)
        raise ScanCancelledError

    monkeypatch.setattr(runner, "execute_run", execute)
    return started


def test_cancel_and_repeat_requests(
    client: TestClient, tmp_path: Path, slow_run: threading.Event
) -> None:
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    url = f"/api/observations/{obs_id}/runs"
    first = client.post(url).json()["run_id"]
    assert slow_run.wait(5)

    # A double click joins the active run; other settings wait in the queue
    again = client.post(url)
    assert (again.status_code, again.json()["run_id"]) == (200, first)
    queued = client.post(url, json={"config": {"max_candidates": 3}}).json()["run_id"]

    assert client.post(f"{url}/{queued}/cancel").json()["status"] == "cancelled"
    assert client.post(f"{url}/{first}/cancel").status_code == 202
    assert _wait(client, obs_id, first)["status"] == "cancelled"
    assert client.get(f"/api/candidates?observation_id={obs_id}").json()["total"] == 0


def test_unfinished_run_resumes_after_restart(
    tmp_path: Path, slow_run: threading.Event, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = Settings(max_slice_cells=40_000)
    with TestClient(create_app(settings)) as first:
        obs_id = _upload(first, tmp_path, _signals()).json()["id"]
        run_id = first.post(f"/api/observations/{obs_id}/runs").json()["run_id"]
        assert slow_run.wait(5)
    monkeypatch.undo()
    with TestClient(create_app(settings)) as second:
        run = _wait(second, obs_id, run_id)
        assert run["status"].startswith("completed")
        assert len(run["candidate_ids"]) == 2


def test_run_that_keeps_killing_the_server_is_given_up(tmp_path: Path) -> None:
    settings = Settings()
    app = create_app(settings)
    with TestClient(app) as client:
        obs_id = _upload(client, tmp_path, _signals()).json()["id"]
        repo = app.state.repository
        run_id = repo.create_analysis_run(obs_id).run_id
        repo.update_analysis_run_progress(run_id, "scanning", 0.2, [RESTART_NOTE] * MAX_RESTARTS)
    with TestClient(create_app(settings)) as client:
        run = _wait(client, obs_id, run_id)
        assert run["status"] == "failed"
        assert "not started again" in run["error_message"]


def test_failed_run_explains_itself(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def explode(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("secret path C:/x")

    monkeypatch.setattr(runner, "execute_run", explode)
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    created = client.post(f"/api/observations/{obs_id}/runs")
    run = _wait(client, obs_id, created.json()["run_id"])
    assert run["status"] == "failed"
    assert "RuntimeError" in run["error_message"]
    assert "secret" not in run["error_message"]


def test_run_requests_are_validated(client: TestClient, tmp_path: Path) -> None:
    assert client.post("/api/observations/nope/runs").status_code == 404
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    url = f"/api/observations/{obs_id}/runs"
    assert client.post(url, json={"config": {"threshold": 4.0}}).status_code == 422
    assert client.post(f"{url}/nope/cancel").status_code == 404


def test_same_file_is_stored_once(client: TestClient, tmp_path: Path) -> None:
    first = _upload(client, tmp_path, _signals())
    second = _upload(client, tmp_path, _signals())
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json()["id"] == second.json()["id"]
    assert (first.json()["is_duplicate"], second.json()["is_duplicate"]) == (False, True)
    assert client.get("/api/observations").json()["total"] == 1


def test_hand_picked_region_is_measured_on_the_server(client: TestClient, tmp_path: Path) -> None:
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    region = {"time_start": 0, "time_stop": 32, "freq_start": 1690, "freq_stop": 1710}
    body = {"observation_id": obs_id, "target_region": region}

    created = client.post("/api/candidates", json=body)
    assert created.status_code == 201
    assert {e["evidence_type"] for e in created.json()["evidence_items"]} >= {
        "detection",
        "quality",
        "temporal",
    }
    assert created.json()["current_assessment"]["overall_score"] > 0

    unknown = client.post("/api/candidates", json={**body, "observation_id": "nope"})
    assert unknown.status_code == 404
    outside = {**region, "freq_stop": 99_999}
    assert (
        client.post("/api/candidates", json={**body, "target_region": outside}).status_code == 422
    )
