"""Search for other signals in the same file that drift like a candidate."""

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.pipeline.look_alikes import MAX_LISTED, Match, drop_repeats, find_matches
from tests.helpers import create_synthetic_filterbank

N_TIME = 64
N_FREQ = 8192
DRIFT = 20


def _noise(seed: int, n_freq: int = N_FREQ) -> np.ndarray:
    return np.random.default_rng(seed).normal(100.0, 1.0, (N_TIME, n_freq))


def _add(data: np.ndarray, channel: int, drift: float, height: float, width: int = 1) -> None:
    """Add a track that passes `channel` at the middle of the time."""
    rows = np.arange(N_TIME)
    path = channel + np.rint(drift * (rows / (N_TIME - 1) - 0.5)).astype(int)
    for extra in range(width):
        data[rows, path + extra] += height


def _find(data: np.ndarray, false_alarms: float = 0.01) -> list[Match]:
    return find_matches(
        lambda first, last: data[:, first:last],
        *data.shape,
        drift=DRIFT,
        tolerance=1.2,
        max_cells=100_000,
        false_alarms=false_alarms,
    )


def test_noise_matches_at_the_stated_rate() -> None:
    """One false match is allowed per file here, so 20 files must give about 20 or fewer."""
    counts = [
        len(_find(np.random.default_rng(s).gamma(8.0, 1.0, (64, 8192)), 1.0)) for s in range(20)
    ]
    assert 3 <= sum(counts) <= 35


def test_finds_same_and_mirrored_drifts_below_the_threshold_of_the_scan() -> None:
    data = _noise(1)
    for channel, drift in ((1000, 20), (3000, -20), (7000, 21)):
        _add(data, channel, drift, height=1.0)  # 8 sigma
    nowhere = Match(channel=0, drift_channels=DRIFT, half_width_channels=0, snr=0.0)
    matches = drop_repeats(_find(data), nowhere)
    assert sorted(round(m.channel, -1) for m in matches) == [1000, 3000, 7000]
    assert {np.sign(m.drift_channels) for m in matches} == {1, -1}


@pytest.mark.parametrize("width", [1, 3, 6])
@pytest.mark.parametrize("height", [10.0, 1000.0])
def test_strong_signals_with_other_drifts_do_not_match(width: int, height: float) -> None:
    data = _noise(2)
    for i, drift in enumerate((0, 1, 5, 10, 16, 24, 40, 90, -5, -16, -24)):
        _add(data, 400 + 650 * i, drift, height, width)
    data[30, :] += 50.0  # a pulse over the whole band
    assert _find(data) == []


def test_leakage_beside_a_strong_signal_is_not_a_match() -> None:
    data = _noise(3)
    for centre in (2000, 6000):  # the candidate and one real look-alike
        for k in range(-40, 41):
            _add(data, centre + k, DRIFT, 2000.0 / (1 + (np.pi * k) ** 2))
    _add(data, 2100, DRIFT, 3.0)  # weak, but too strong for leakage so far away
    candidate = Match(channel=2000, drift_channels=DRIFT, half_width_channels=1, snr=5000.0)
    channels = sorted(m.channel for m in drop_repeats(_find(data), candidate))
    assert channels == pytest.approx([2100, 6000], abs=2)


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings(max_slice_cells=100_000))) as test_client:
        yield test_client


def _upload(client: TestClient, tmp_path: Path, data: np.ndarray) -> str:
    """1 s samples and 2 Hz channels from 1420 MHz upwards."""
    path = create_synthetic_filterbank(tmp_path / "l.fil", foff=2e-6, tsamp=1.0, values=data)
    with path.open("rb") as handle:
        reply = client.post("/api/observations", files={"file": ("l.fil", handle)})
    return str(reply.json()["id"])


def _candidate(client: TestClient, observation_id: str, channel: int) -> str:
    region = {
        "time_start": 0, "time_stop": N_TIME, "freq_start": channel - 15, "freq_stop": channel + 15,
    }  # fmt: skip
    reply = client.post(
        "/api/candidates", json={"observation_id": observation_id, "target_region": region}
    )
    assert reply.status_code == 201, reply.text
    return str(reply.json()["candidate_id"])


def _search(client: TestClient, candidate_id: str) -> dict[str, Any]:
    before = client.get(f"/api/candidates/{candidate_id}").json()
    reply = client.get(f"/api/candidates/{candidate_id}/look-alikes")
    assert reply.status_code == 200, reply.text
    assert client.get(f"/api/candidates/{candidate_id}").json() == before
    return dict(reply.json())


def test_search_over_the_api(client: TestClient, tmp_path: Path) -> None:
    data = _noise(4)
    for channel, drift, height in ((2000, 20, 5), (5000, 20, 3), (7000, -20, 2), (3500, 0, 500)):
        _add(data, channel, drift, height)
    observation_id = _upload(client, tmp_path, data)
    candidate_id, other_id = (_candidate(client, observation_id, c) for c in (2000, 5000))

    result = _search(client, candidate_id)
    assert set(result) == {
        "candidate_id", "status", "drift_rate_hz_per_s", "tolerance_hz_per_s", "searched_from_hz",
        "searched_to_hz", "total_matches", "matches", "explanation",
    }  # fmt: skip
    assert result["status"] == "searched"
    assert result["drift_rate_hz_per_s"] == pytest.approx(20 * 2 / 63, abs=0.03)
    assert result["searched_from_hz"] == pytest.approx(1420e6 - 1)
    assert result["searched_to_hz"] == pytest.approx(1420e6 + N_FREQ * 2 - 1)
    assert result["total_matches"] == 2
    same, mirrored = result["matches"]
    assert (same["kind"], mirrored["kind"]) == ("same", "mirrored")
    assert same["offset_hz"] == pytest.approx(6000, abs=4)
    assert same["frequency_hz"] == pytest.approx(1420e6 + 10_000, abs=4)
    assert same["candidate_id"] == other_id
    assert mirrored["offset_hz"] == pytest.approx(10_000, abs=4)
    assert mirrored["drift_rate_hz_per_s"] < 0
    assert mirrored["candidate_id"] is None
    assert same["integrated_snr"] > mirrored["integrated_snr"]


@pytest.mark.parametrize("drift", [7.5, 12.5])
def test_equal_drifts_match_wherever_in_a_channel_they_start(
    client: TestClient, tmp_path: Path, drift: float
) -> None:
    """Rounding to whole channels moves each measured drift by up to about one channel."""
    data = _noise(10)
    rows = np.arange(N_TIME)
    middles = 400 + 800 * np.arange(10) + np.arange(10) / 10
    for i, middle in enumerate(middles):
        path = middle + (-1) ** i * drift * (rows / (N_TIME - 1) - 0.5)
        left = np.floor(path).astype(int)
        data[rows, left] += 5.0 * (left + 1 - path)
        data[rows, left + 1] += 5.0 * (path - left)
    observation_id = _upload(client, tmp_path, data)
    found = [
        _search(client, _candidate(client, observation_id, int(m)))["total_matches"]
        for m in middles
    ]
    assert found == [9] * 10


def test_long_lists_are_cut_but_counted(client: TestClient, tmp_path: Path) -> None:
    data = _noise(5)
    for i in range(61):
        _add(data, 100 + 130 * i, DRIFT, 3.0)
    result = _search(client, _candidate(client, _upload(client, tmp_path, data), 100))
    assert result["total_matches"] == 60
    assert len(result["matches"]) == MAX_LISTED
    levels = [m["integrated_snr"] for m in result["matches"]]
    assert levels == sorted(levels, reverse=True)


def test_nothing_found_is_zero_not_null(client: TestClient, tmp_path: Path) -> None:
    data = _noise(6)
    _add(data, 2000, DRIFT, 5.0)
    result = _search(client, _candidate(client, _upload(client, tmp_path, data), 2000))
    assert (result["status"], result["total_matches"], result["matches"]) == ("searched", 0, [])


@pytest.mark.parametrize("burst", [False, True])
def test_not_applicable_without_a_real_drift(
    client: TestClient, tmp_path: Path, burst: bool
) -> None:
    data = _noise(7)
    if burst:
        data[10:14, 1995:2005] += 9.0
    else:
        _add(data, 2000, 0, 5.0)
    result = _search(client, _candidate(client, _upload(client, tmp_path, data), 2000))
    assert result["status"] == "not_applicable"
    assert result["total_matches"] is None
    assert result["matches"] == []
    assert (result["drift_rate_hz_per_s"] is None) == burst


def test_missing_file_is_unavailable(client: TestClient, tmp_path: Path) -> None:
    data = _noise(8)
    _add(data, 2000, DRIFT, 5.0)
    observation_id = _upload(client, tmp_path, data)
    candidate_id = _candidate(client, observation_id, 2000)
    source = client.app.state.repository.get_source_file_path(observation_id)  # type: ignore[attr-defined]
    source.unlink()
    result = _search(client, candidate_id)
    assert result["status"] == "unavailable"
    assert result["total_matches"] is None
    assert result["searched_from_hz"] is None
    assert client.get("/api/candidates/none/look-alikes").status_code == 404


def test_reads_stay_within_the_slice_limit_and_cover_every_seam() -> None:
    data = np.random.default_rng(9).normal(100.0, 1.0, (512, 1500))
    rows = np.arange(512)
    centres = range(100, 1400, 130)
    for centre in centres:
        data[rows, centre + np.rint(128 * (rows / 511 - 0.5)).astype(int)] += 2.0
    cells: list[int] = []

    def read(first: int, last: int) -> np.ndarray:
        cells.append(512 * (last - first))
        return data[:, first:last]

    matches = find_matches(read, 512, 1500, drift=128, tolerance=1.2, max_cells=250_000)
    nowhere = Match(channel=-999, drift_channels=128, half_width_channels=0, snr=0.0)
    channels = sorted(m.channel for m in drop_repeats(matches, nowhere))
    assert max(cells) <= 250_000
    assert channels == pytest.approx(list(centres), abs=2)
