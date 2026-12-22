"""Bounded slice reader for filterbank data in HDF5 (.h5) files."""

from pathlib import Path

import h5py
import hdf5plugin  # noqa: F401  registers the bitshuffle filter these files are packed with
import numpy as np

from app.ingestion.adapters.hdf5 import open_data
from app.representation.exceptions import (
    InvalidSliceBoundsError,
    ObservationFileNotFoundError,
    UnsupportedSliceLayoutError,
)
from app.representation.readers.base import BaseSliceReader
from app.schemas.observations import ScientificMetadata


class Hdf5SliceReader(BaseSliceReader):
    """Reads only the chunks that a requested slice touches."""

    def read_slice(
        self,
        file_path: Path,
        metadata: ScientificMetadata,
        time_start: int,
        time_stop: int,
        frequency_start: int,
        frequency_stop: int,
    ) -> tuple[np.ndarray, bool, str, list[str]]:
        """Read a bounded matrix in canonical orientation (ascending frequency)."""
        if not file_path.exists():
            raise ObservationFileNotFoundError(
                f"Source observation file '{file_path.name}' does not exist on disk."
            )
        try:
            with h5py.File(file_path, "r") as h5:
                data = open_data(h5)
                n_time, _, n_freq = data.shape
                if not (
                    0 <= time_start <= time_stop <= n_time
                    and 0 <= frequency_start <= frequency_stop <= n_freq
                ):
                    raise InvalidSliceBoundsError(
                        f"Requested time [{time_start}, {time_stop}) and frequency "
                        f"[{frequency_start}, {frequency_stop}) lie outside the file "
                        f"({n_time} samples, {n_freq} channels)."
                    )
                descending = (metadata.channel_spacing_mhz or 0.0) < 0
                if descending:
                    block = data[
                        time_start:time_stop, 0, n_freq - frequency_stop : n_freq - frequency_start
                    ][:, ::-1]
                else:
                    block = data[time_start:time_stop, 0, frequency_start:frequency_stop]
                return np.array(block, dtype=np.float32), descending, "h5py", []
        except (OSError, ValueError, KeyError, RuntimeError) as e:
            raise UnsupportedSliceLayoutError(
                f"Failed to read a slice of '{file_path.name}': {e}"
            ) from e
