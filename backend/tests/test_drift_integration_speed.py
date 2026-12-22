"""The fast path sums must equal the plain sum along every path."""

import numpy as np
import pytest

from app.processing.dedoppler import _integrate, _offsets


@pytest.mark.parametrize("shape", [(200, 90), (16, 300)])
def test_integrate_equals_plain_sum_along_each_path(shape: tuple[int, int]) -> None:
    n_t, n_f = shape
    z = np.random.default_rng(3).normal(size=shape)
    drifts = np.arange(-40, 41)
    expected = np.zeros((len(drifts), n_f))
    for i, drift in enumerate(drifts):
        for t, off in enumerate(_offsets(n_t, int(drift))):
            for f in range(max(0, -off), min(n_f, n_f - off)):
                expected[i, f] += z[t, f + off]
    np.testing.assert_allclose(_integrate(z, drifts), expected, atol=1e-9)
