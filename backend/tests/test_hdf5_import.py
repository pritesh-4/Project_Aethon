"""Filterbank HDF5 (.h5): same numbers as .fil, and no way to reach other files on the disk."""

from pathlib import Path

import h5py
import hdf5plugin
import numpy as np
import pytest

from app.ingestion.adapters.filterbank import FilterbankAdapter
from app.ingestion.adapters.hdf5 import Hdf5Adapter
from app.ingestion.exceptions import InvalidFileContentError
from app.representation.exceptions import InvalidSliceBoundsError
from app.representation.readers.filterbank import FilterbankSliceReader
from app.representation.readers.hdf5 import Hdf5SliceReader
from tests.helpers import create_synthetic_filterbank, create_synthetic_hdf5


@pytest.mark.parametrize("foff", [-0.05, 0.05])
def test_h5_and_fil_give_the_same_metadata_and_values(tmp_path: Path, foff: float) -> None:
    values = np.random.default_rng(0).normal(10, 1, (12, 40)).astype(np.float32)
    fil = create_synthetic_filterbank(tmp_path / "a.fil", values=values, foff=foff)
    h5 = create_synthetic_hdf5(tmp_path / "a.h5", values=values, foff=foff)

    from_fil = FilterbankAdapter().parse(fil)
    from_h5 = Hdf5Adapter().parse(h5)
    skip = {"raw_header"}
    assert from_h5.metadata.model_dump(exclude=skip) == from_fil.metadata.model_dump(exclude=skip)
    assert from_h5.provenance.source_format == "h5"

    bounds = (2, 9, 5, 31)
    a = FilterbankSliceReader().read_slice(fil, from_fil.metadata, *bounds)[0]
    b = Hdf5SliceReader().read_slice(h5, from_h5.metadata, *bounds)[0]
    np.testing.assert_array_equal(a, b)
    np.testing.assert_array_equal(b, values[2:9, 5:31])
    with pytest.raises(InvalidSliceBoundsError):
        Hdf5SliceReader().read_slice(h5, from_h5.metadata, 0, 13, 0, 5)


def test_bitshuffle_compressed_file_reads(tmp_path: Path) -> None:
    """Breakthrough Listen publishes its files packed this way."""
    values = np.arange(16 * 64, dtype=np.float32).reshape(16, 64)
    path = create_synthetic_hdf5(
        tmp_path / "packed.h5", values=values, foff=0.05, **hdf5plugin.Bitshuffle(cname="lz4")
    )
    metadata = Hdf5Adapter().parse(path).metadata
    matrix = Hdf5SliceReader().read_slice(path, metadata, 0, 16, 0, 64)[0]
    np.testing.assert_array_equal(matrix, values)


def _external_link(path: Path, secret: Path) -> None:
    with h5py.File(path, "w") as h5:
        h5["data"] = h5py.ExternalLink(str(secret), "data")


def _external_storage(path: Path, secret: Path) -> None:
    with h5py.File(path, "w") as h5:
        h5.create_dataset(
            "data", (8, 1, 16), dtype="u1", external=[(str(secret), 0, h5py.h5f.UNLIMITED)]
        )


def _virtual(path: Path, secret: Path) -> None:
    layout = h5py.VirtualLayout(shape=(8, 1, 16), dtype="f4")
    layout[:] = h5py.VirtualSource(str(secret), "data", shape=(8, 1, 16))
    with h5py.File(path, "w") as h5:
        h5.create_virtual_dataset("data", layout)


def _no_data(path: Path, secret: Path) -> None:
    with h5py.File(path, "w") as h5:
        h5["other"] = np.zeros(3)


def _wrong_shape(path: Path, secret: Path) -> None:
    with h5py.File(path, "w") as h5:
        h5["data"] = np.zeros((8, 16))


@pytest.mark.parametrize(
    "build", [_external_link, _external_storage, _virtual, _no_data, _wrong_shape]
)
def test_file_without_its_own_data_is_rejected(tmp_path: Path, build) -> None:
    secret = create_synthetic_hdf5(tmp_path / "secret.h5", values=np.ones((8, 16)))
    path = tmp_path / "bad.h5"
    build(path, secret)
    with pytest.raises(InvalidFileContentError):
        Hdf5Adapter().parse(path)


def test_garbage_is_rejected(tmp_path: Path) -> None:
    path = tmp_path / "garbage.h5"
    path.write_bytes(b"not hdf5" * 100)
    with pytest.raises(InvalidFileContentError):
        Hdf5Adapter().parse(path)
