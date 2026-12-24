"""Deterministic offline demo data generation and sample loading service.

Provides guaranteed offline sample data for AETHON:
1. Simulated ON/OFF set (six files, see on_off_set.py)
2. Real GBT Observation Sample (validated compact fixture of HIP 35136)
3. Synthetic Drifting Beacon (reproducible Gaussian noise + drifting tone beacon)

Adheres strictly to the production IngestionService, FilterbankAdapter, and
ObservationRepository lifecycle with SHA-256 deduplication and safe cleanup.
"""

from __future__ import annotations

import hashlib
import shutil
import time
import uuid
from collections.abc import Callable
from contextlib import suppress
from datetime import UTC, datetime
from functools import partial
from pathlib import Path
from typing import Any

import numpy as np
from astropy.coordinates import Angle
from blimpy import Waterfall

from app.core.config import Settings
from app.core.logging import get_logger
from app.datasets import on_off_set
from app.ingestion.adapters.filterbank import FilterbankAdapter
from app.ingestion.models import ObservationRecordInternal
from app.schemas.observations import ObservationRecordResponse
from app.schemas.public_datasets import (
    DemoLoadResponse,
    DemoPointing,
    DemoSampleInfo,
    DemoSignal,
)
from app.storage.repository import ObservationRepository

logger = get_logger("datasets.demo")

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"
REAL_GBT_FIXTURE_PATH = FIXTURES_DIR / "hip35136_gbt_cropped.fil"
REAL_GBT_MANIFEST_PATH = FIXTURES_DIR / "hip35136_manifest.json"

SYNTHETIC_SAMPLE_ID = "synthetic-drifting-beacon"
REAL_GBT_SAMPLE_ID = "real-gbt-hip35136"
ON_OFF_SET_ID = "synthetic-on-off-set"

SUPPORTED_DEMO_PRESETS = (ON_OFF_SET_ID, REAL_GBT_SAMPLE_ID, SYNTHETIC_SAMPLE_ID)


def generate_demo_filterbank_fixture(file_path: Path, seed: int = 42) -> dict[str, Any]:
    """Generate a genuine SIGPROC .fil file with a synthetic drifting beacon in Gaussian noise.

    Production-clean, deterministic implementation suitable for local demonstration.
    """
    rng = np.random.default_rng(seed)
    n_ints = 32
    nchans = 64
    fch1 = 1420.0  # MHz
    foff = -0.05  # MHz per channel (descending in raw file)
    tsamp = 0.5  # seconds per integration
    tstart = 59000.0

    # Background standard Gaussian noise
    data = rng.standard_normal(size=(n_ints, 1, nchans)).astype(np.float32)

    # Inject a known drifting tone beacon:
    # Starts at raw channel 40 and drifts by -10 channels over 32 time steps
    # Peak SNR ~ 15.0
    for t_idx in range(n_ints):
        f_idx = round(40 - (t_idx / n_ints) * 10)
        if 0 <= f_idx < nchans:
            data[t_idx, 0, f_idx] += 15.0

    header: dict[str, Any] = {
        "fch1": fch1,
        "foff": foff,
        "nchans": nchans,
        "tsamp": tsamp,
        "nbits": 32,
        "nifs": 1,
        "tstart": tstart,
        "source_name": "SYNTH-BEACON-01",
        "telescope_id": 6,  # Green Bank Telescope
        "src_raj": Angle("19h50m47s"),
        "src_dej": Angle("08d52m06s"),
    }

    file_path.parent.mkdir(parents=True, exist_ok=True)
    wf = Waterfall(header_dict=header, data_array=data)
    wf.write_to_fil(str(file_path))

    return {
        "file_path": str(file_path),
        "source_name": header["source_name"],
        "nchans": nchans,
        "n_ints": n_ints,
        "seed": seed,
        "injected_signal": {
            "type": "drifting_tone",
            "start_channel": 40,
            "drift_channels": -10,
            "snr": 15.0,
        },
    }


def compute_file_sha256(file_path: Path) -> str:
    """Compute SHA-256 digest in buffered chunks."""
    hasher = hashlib.sha256()
    with open(file_path, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    return hasher.hexdigest()


class DemoService:
    """Manages available demo presets and their deterministic ingestion into AETHON."""

    def __init__(self, settings: Settings, repository: ObservationRepository) -> None:
        self.settings = settings
        self.repository = repository
        self.temp_dir = Path(settings.temp_upload_dir).resolve()
        self.temp_dir.mkdir(parents=True, exist_ok=True)
        self.adapter = FilterbankAdapter()

    def list_samples(self) -> list[DemoSampleInfo]:
        """Return catalog of available guaranteed demo datasets."""
        on_off_info = DemoSampleInfo(
            id=ON_OFF_SET_ID,
            name="AETHON Signal Lab — Simulated ON/OFF set",
            label="SYNTHETIC DEMO",
            format=".fil",
            target="SYNTH-TARGET",
            telescope="Green Bank Telescope (GBT)",
            description=(
                "Six simulated files of five minutes each, alternately on and off a made-up "
                "target, with the resolution of real Breakthrough Listen files. A short guide "
                "follows three signals through every check: one passes them all, one fails the "
                "ON/OFF test, and one passes that test but has look-alikes."
            ),
            is_synthetic=True,
            seed=on_off_set.SEED,
            file_size_bytes=25_167_171,
            file_count=len(on_off_set.ROLES),
            channel_count=on_off_set.N_FREQ,
            time_sample_count=on_off_set.N_TIME,
            frequency_mhz=on_off_set.FIRST_CHANNEL_HZ / 1e6,
            bandwidth_mhz=on_off_set.N_FREQ * on_off_set.CHANNEL_HZ / 1e6,
            source_url=None,
            provenance_note=(
                "Generated by AETHON. The telescope's place is real; the target, the noise and "
                "all signals are made up. None of them is a detection of anything."
            ),
            signals=[
                DemoSignal(
                    label=tone.label,
                    frequency_mhz=on_off_set.frequency_hz(tone, on_off_set.POINTING_S / 2) / 1e6,
                )
                for tone in on_off_set.TONES[:3]
            ],
        )
        synthetic_info = DemoSampleInfo(
            id=SYNTHETIC_SAMPLE_ID,
            name="AETHON Signal Lab — Synthetic Drifting Beacon",
            label="SYNTHETIC DEMO",
            format=".fil",
            target="SYNTH-BEACON-01",
            telescope="Green Bank Telescope (GBT)",
            description=(
                "Controlled synthetic filterbank data containing Gaussian noise and an injected "
                "drifting narrowband beacon (seed 42, SNR=15.0). A quick test of detection and "
                "drift measurement. Its drift, about 30 kHz per second, is far faster than that of "
                "any real signal, so the comparison with the Earth's motion says nothing here."
            ),
            is_synthetic=True,
            seed=42,
            file_size_bytes=8382,
            channel_count=64,
            time_sample_count=32,
            frequency_mhz=1420.0,
            bandwidth_mhz=3.2,
            source_url=None,
            provenance_note=(
                "Controlled synthetic data generated locally by AETHON Signal Lab for "
                "demonstrating the scientific pipeline. Not evidence of a real astronomical signal."
            ),
        )

        real_gbt_info = DemoSampleInfo(
            id=REAL_GBT_SAMPLE_ID,
            name="Green Bank Telescope — HIP 35136",
            label="REAL GBT DATA",
            format=".fil",
            target="HIP35136",
            telescope="Green Bank Telescope (GBT)",
            description=(
                "Authentic Breakthrough Listen primary observation from Green Bank Telescope (GBT) "
                "pointing at HIP 35136 (L-band, 1.34 GHz). Compact validated filterbank sample."
            ),
            is_synthetic=False,
            seed=None,
            file_size_bytes=9342,
            channel_count=70,
            time_sample_count=32,
            frequency_mhz=1340.2,
            bandwidth_mhz=0.2003,
            source_url="https://github.com/UCBerkeleySETI/breakthrough",
            provenance_note=(
                "Authentic observation from Breakthrough Listen / UC Berkeley SETI Research Center "
                "(GBT filterbank tutorial, commit 9fbb457da1c1404495927c2527542b25d788a616)."
            ),
        )

        return [on_off_info, real_gbt_info, synthetic_info]

    def load_sample(self, sample_id: str) -> DemoLoadResponse:
        """Deterministically generate or retrieve demo sample and ingest into repository.

        Uses the production FilterbankAdapter and repository persistence.
        Guarantees SHA-256 deduplication and offline execution.
        """
        start_time = time.monotonic()
        clean_id = sample_id.strip()

        if clean_id not in SUPPORTED_DEMO_PRESETS:
            raise ValueError(
                f"Invalid demo sample ID '{clean_id}'. "
                f"Supported presets: {', '.join(SUPPORTED_DEMO_PRESETS)}"
            )

        pointings: list[DemoPointing] = []
        if clean_id == ON_OFF_SET_ID:
            stored = []
            # One file at a time, so that a small server never holds the whole set in memory
            for index, role in enumerate(on_off_set.ROLES):
                observation, is_known = self._store(
                    partial(on_off_set.write_pointing, index=index),
                    on_off_set.filename(index),
                    f"AETHON Signal Lab — simulated ON/OFF set (seed {on_off_set.SEED}), file "
                    f"{index + 1} of {len(on_off_set.ROLES)}, {role}. Synthetic data with "
                    "planted signals; not recorded by a telescope.",
                )
                stored.append(is_known)
                pointings.append(DemoPointing(role=role, observation=observation))
            observation, is_duplicate = pointings[0].observation, all(stored)
        elif clean_id == SYNTHETIC_SAMPLE_ID:
            observation, is_duplicate = self._store(
                generate_demo_filterbank_fixture,
                "synthetic_drifting_beacon.fil",
                "AETHON Signal Lab — Synthetic Drifting Beacon (seed 42, SNR=15.0). "
                "Controlled demonstration data for pipeline screening.",
            )
        else:
            if not REAL_GBT_FIXTURE_PATH.exists():
                raise FileNotFoundError(
                    f"Bundled real astronomy fixture not found at {REAL_GBT_FIXTURE_PATH}"
                )
            observation, is_duplicate = self._store(
                lambda path: shutil.copyfile(REAL_GBT_FIXTURE_PATH, path),
                "blc04_guppi_57563_69862_HIP35136_0011_cropped.fil",
                "Breakthrough Listen real observation: HIP 35136 (Green Bank Telescope, "
                "L-band). Data courtesy of UC Berkeley SETI Research Center.",
            )

        return DemoLoadResponse(
            sample_id=clean_id,
            observation=observation,
            pointings=pointings,
            is_duplicate=is_duplicate,
            is_synthetic=clean_id != REAL_GBT_SAMPLE_ID,
            duration_seconds=round(time.monotonic() - start_time, 3),
            message=(
                "The sample was already stored; its record is reused."
                if is_duplicate
                else f"Successfully loaded and ingested {clean_id} into AETHON repository."
            ),
        )

    def _store(
        self, write: Callable[[Path], object], original_filename: str, notes: str
    ) -> tuple[ObservationRecordResponse, bool]:
        """Write a sample file and store it, or return the record that already holds it.

        Returns:
            (observation, True if it was already stored)
        """
        temp_fil_path = self.temp_dir / f"demo_staging_{uuid.uuid4().hex}.fil"
        try:
            write(temp_fil_path)
            sha256_digest = compute_file_sha256(temp_fil_path)
            existing = self.repository.get_observation_by_sha256(sha256_digest)
            if existing is not None:
                logger.info("%s is already stored as %s", original_filename, existing.id)
                return existing, True

            parsed = self.adapter.parse(temp_fil_path, original_filename)
            parsed.provenance.notes = notes
            record = ObservationRecordInternal(
                id=str(uuid.uuid4()),
                original_filename=original_filename,
                format="fil",
                file_size_bytes=temp_fil_path.stat().st_size,
                sha256=sha256_digest,
                ingested_at=datetime.now(UTC),
                status="ingested",
                file_rel_path="",
                metadata=parsed.metadata,
                provenance=parsed.provenance,
                warnings=parsed.warnings,
            )
            observation = self.repository.save_observation(record, temp_fil_path)
            logger.info("Stored %s as %s", original_filename, record.id)
            return observation, False
        finally:
            with suppress(OSError):  # stored files were moved away; others may still be open
                temp_fil_path.unlink()
