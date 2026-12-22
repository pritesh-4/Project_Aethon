"""Deleting an observation removes its file, runs and candidates, and nothing else."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.pipeline import runner
from tests.test_analysis_runs import _signals, _upload, _wait, client  # noqa: F401


def test_delete_removes_everything_derived_from_the_file(
    client: TestClient,  # noqa: F811
    tmp_path: Path,
) -> None:
    keep = _upload(client, tmp_path, _signals(), source_name="KEEP").json()["id"]
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    for observation_id in (keep, obs_id):
        run = client.post(f"/api/observations/{observation_id}/runs").json()
        run = _wait(client, observation_id, run["run_id"])
    candidate_id = run["candidate_ids"][0]
    assert client.get(f"/api/candidates/{candidate_id}/dossier.pdf").status_code == 200
    state = client.app.state  # type: ignore[attr-defined]
    stored = state.repository.get_source_file_path(obs_id)
    dossiers = state.candidate_service.dossiers_dir
    assert stored.exists() and list(dossiers.glob(f"{candidate_id}_*.pdf"))

    assert client.delete(f"/api/observations/{obs_id}").status_code == 204

    assert not stored.exists()
    assert not list(dossiers.glob(f"{candidate_id}_*.pdf"))
    assert client.get(f"/api/observations/{obs_id}").status_code == 404
    assert client.get(f"/api/candidates/{candidate_id}").status_code == 404
    assert client.get(f"/api/observations/{obs_id}/runs/{run['run_id']}").status_code == 404
    assert client.delete(f"/api/observations/{obs_id}").status_code == 404
    assert client.get(f"/api/candidates?observation_id={keep}").json()["total"] == 2
    # The same file can come back as a new observation
    assert _upload(client, tmp_path, _signals()).status_code == 201


def test_delete_is_refused_while_a_run_is_active(
    client: TestClient,  # noqa: F811
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    monkeypatch.setattr(runner.RunManager, "_enqueue", lambda self, run_id: None)
    run = client.post(f"/api/observations/{obs_id}/runs").json()
    response = client.delete(f"/api/observations/{obs_id}")
    assert response.status_code == 409
    assert "Cancel" in response.json()["message"]
    client.post(f"/api/observations/{obs_id}/runs/{run['run_id']}/cancel")
    assert client.delete(f"/api/observations/{obs_id}").status_code == 204
