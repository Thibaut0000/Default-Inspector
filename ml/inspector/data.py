"""VisA dataset access, following the official one-class split (`split_csv/1cls.csv`)."""

import csv
from dataclasses import dataclass
from pathlib import Path

import numpy as np

CATEGORIES = (
    "candle", "capsules", "cashew", "chewinggum", "fryum", "macaroni1",
    "macaroni2", "pcb1", "pcb2", "pcb3", "pcb4", "pipe_fryum",
)  # fmt: skip


@dataclass(frozen=True)
class Sample:
    image: Path
    is_anomaly: bool = False
    mask: Path | None = None  # where the defect is, when known


def load_split(root: Path, category: str, split: str) -> list[Sample]:
    """Samples of one category, `split` being "train" (normal images only) or "test"."""
    with open(root / "split_csv" / "1cls.csv", newline="") as file:
        return [
            Sample(root / row["image"], True, root / row["mask"])
            if row["label"] == "anomaly"
            else Sample(root / row["image"])
            for row in csv.DictReader(file)
            if row["object"] == category and row["split"] == split
        ]


def hold_out(
    samples: list[Sample], fraction: float = 0.1, runs: int = 5, seed: int = 0
) -> tuple[list[Sample], list[Sample]]:
    """Split normal training images into (memory, calibration).

    The calibration images set the decision threshold, so they must never enter the bank. VisA
    numbers its photos in shooting order and neighbours can show the very same object, so we hold
    out a few runs of consecutive photos: random picks would nearly all have a twin in the bank and
    give a threshold that is too low.
    """
    ordered = sorted(samples, key=lambda sample: sample.image.name)
    blocks = np.array_split(np.arange(len(ordered)), round(runs / fraction))
    picked = np.random.default_rng(seed).choice(len(blocks), runs, replace=False)
    held = {int(i) for block in picked for i in blocks[block]}
    memory = [sample for i, sample in enumerate(ordered) if i not in held]
    return memory, [ordered[i] for i in sorted(held)]
