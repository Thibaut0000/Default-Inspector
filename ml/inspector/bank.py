"""Memory bank file: a [rows, DIMENSION] matrix of little-endian float16, with no header.

The number of rows is listed in `manifest.json`. Float16 halves the download; `evaluate` measures
what it costs.
"""

from pathlib import Path

import numpy as np

DIMENSION = 384


def save_bank(path: Path, bank: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(bank.astype("<f2").tobytes())


def load_bank(path: Path) -> np.ndarray:
    return np.fromfile(path, "<f2").reshape(-1, DIMENSION).astype(np.float32)
