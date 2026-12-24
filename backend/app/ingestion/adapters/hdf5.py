"""Breakthrough Listen HDF5 (.h5) format adapter: filterbank data in an HDF5 container."""

from pathlib import Path
from typing import Any

import h5py
import hdf5plugin
import numpy as np
from astropy.coordinates import Angle

from app.ingestion.adapters.filterbank import FilterbankAdapter
from app.ingestion.exceptions import InvalidFileContentError

# Reading one value unpacks its whole chunk, so an upload could otherwise claim gigabytes
MAX_CHUNK_BYTES: int = 256 * 1024 * 1024


def open_data(h5: h5py.File) -> h5py.Dataset:
    """Return the 'data' array [time, polarisation, frequency] or raise ValueError.

    HDF5 can point to other files on the disk. An uploaded file must hold its own data.
    """
    if not isinstance(h5.get("data", getlink=True), h5py.HardLink):
        raise ValueError("it has no 'data' array of its own")
    data = h5["data"]
    if not isinstance(data, h5py.Dataset) or data.ndim != 3 or data.dtype.kind not in "fiu":
        raise ValueError("'data' is not a numeric [time, polarisation, frequency] array")
    if data.external or data.is_virtual:
        raise ValueError("its data is stored in another file")
    if data.chunks and int(np.prod(data.chunks)) * data.dtype.itemsize > MAX_CHUNK_BYTES:
        raise ValueError("its storage chunks are too large to read safely")
    return data


class Hdf5Adapter(FilterbankAdapter):
    """Parser for the filterbank-in-HDF5 files that Breakthrough Listen publishes."""

    source_format = "h5"
    layout = "hdf5_filterbank"
    parser_name = "h5py.filterbank"
    parser_version = f"{h5py.__version__} (hdf5plugin {hdf5plugin.version})"

    def cut_off_warning(
        self, file_path: Path, header: dict[str, Any], n_ints: int | None
    ) -> str | None:
        """Never: HDF5 records its own length, so a cut-off file does not open at all."""
        return None

    def read_header(self, file_path: Path) -> tuple[dict[str, Any], int | None]:
        """Read the header attributes of the 'data' array and its number of time samples."""
        try:
            with h5py.File(file_path, "r") as h5:
                data = open_data(h5)
                header = {
                    k: v.decode() if isinstance(v, bytes) else v for k, v in data.attrs.items()
                }
                n_ints, nifs, nchans = data.shape
                bits = data.dtype.itemsize * 8
        except (OSError, ValueError, KeyError, RuntimeError) as e:
            raise InvalidFileContentError(
                f"File '{file_path.name}' is not a readable filterbank HDF5 file: {e}"
            ) from e
        if int(header.get("nchans", nchans)) != nchans:
            raise InvalidFileContentError(
                f"File '{file_path.name}' says it has {header['nchans']} channels "
                f"but holds {nchans}."
            )
        # The array itself is the authority on its shape
        header.update(nchans=nchans, nifs=nifs, nbits=bits)
        for key, unit in (("src_raj", "hourangle"), ("src_dej", "deg")):
            if key in header:
                try:
                    header[key] = Angle(header[key], unit=unit)
                except Exception:
                    header.pop(key)
        return header, n_ints
