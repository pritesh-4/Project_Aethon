"""The PDF dossier shows the data around the candidate."""

import re
from pathlib import Path

from fastapi.testclient import TestClient

from tests.test_analysis_runs import _signals, _upload, _wait, client  # noqa: F401


def _pages(pdf: bytes) -> int:
    assert pdf.startswith(b"%PDF")
    return len(re.findall(rb"/Type\s*/Page\b", pdf))


def test_pdf_has_a_spectrogram_page_while_the_file_exists(
    client: TestClient,  # noqa: F811
    tmp_path: Path,
) -> None:
    obs_id = _upload(client, tmp_path, _signals()).json()["id"]
    run = client.post(f"/api/observations/{obs_id}/runs").json()
    candidate_id = _wait(client, obs_id, run["run_id"])["candidate_ids"][0]
    url = f"/api/candidates/{candidate_id}/dossier.pdf"
    assert _pages(client.get(url).content) == 3

    # Without the source file the dossier still works, just without the picture
    state = client.app.state  # type: ignore[attr-defined]
    state.repository.get_source_file_path(obs_id).unlink()
    assert _pages(client.get(url).content) == 2
