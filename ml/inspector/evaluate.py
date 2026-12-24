"""Build one memory bank per VisA category and measure it on the official test split.

    uv run python -m inspector.evaluate --visa data/visa
    uv run python -m inspector.evaluate --visa data/visa --variant wide_resnet50
    uv run python -m inspector.evaluate --visa data/visa --variant resnet18_full

Per category, under ml/results/<variant>/: `<id>.json` holds the metrics and `<id>.csv` the role and
score of every image, so that each number can be recomputed.
"""

import argparse
import csv
import json
from pathlib import Path

import numpy as np
import torch
from torch import Tensor

from inspector.backbones import load_extractor
from inspector.bank import load_bank, save_bank
from inspector.data import CATEGORIES, hold_out, load_split
from inspector.metrics import aupro, auroc, precision_recall
from inspector.patchcore import (
    PatchExtractor,
    greedy_coreset,
    heatmap,
    image_score,
    nearest_in_bank,
)
from inspector.preprocess import INPUT_SIZE, load_images, load_mask

ML = Path(__file__).parents[1]
RESULTS = ML / "results"
BANKS = ML / "cache" / "banks"

BANK_ROWS = 6000  # 4.6 MB in float16
THRESHOLD_QUANTILE = 0.95  # accepts about 5 % of false alarms on calibration images
VARIANTS = {  # name: (backbone, rows kept in the bank)
    "resnet18": ("resnet18", BANK_ROWS),
    "wide_resnet50": ("wide_resnet50", BANK_ROWS),
    "resnet18_full": ("resnet18", None),
}


@torch.inference_mode()
def extract(extractor: PatchExtractor, paths: list[Path], batch: int = 16) -> Tensor:
    """Patch features of each image, [N, 784, D]."""
    images = torch.from_numpy(load_images(paths)).permute(0, 3, 1, 2)
    return torch.cat([extractor(chunk.float()) for chunk in images.split(batch)])


def patch_maps(features: Tensor, bank: Tensor) -> Tensor:
    """Distance of every patch to the bank, [N, 784]."""
    return torch.stack([nearest_in_bank(patches, bank)[0] for patches in features])


def evaluate(category: str, variant: str, visa: Path, extractor: PatchExtractor) -> dict:
    backbone, rows = VARIANTS[variant]
    memory, calibration = hold_out(load_split(visa, category, "train"))
    test = load_split(visa, category, "test")

    bank = extract(extractor, [s.image for s in memory]).flatten(0, 1)
    memory_rows = len(bank)
    if rows:
        bank = bank[greedy_coreset(bank, rows)].half().float()  # measured as it is shipped
    if variant == "resnet18":
        save_bank(BANKS / f"{category}.bin", bank.numpy())
        assert np.array_equal(load_bank(BANKS / f"{category}.bin"), bank.numpy())

    calibration_maps = patch_maps(extract(extractor, [s.image for s in calibration]), bank)
    calibration_scores = np.array([image_score(m) for m in calibration_maps])
    threshold = float(np.quantile(calibration_scores, THRESHOLD_QUANTILE))

    test_maps = patch_maps(extract(extractor, [s.image for s in test]), bank)
    scores = np.array([image_score(m) for m in test_maps])
    is_anomaly = np.array([s.is_anomaly for s in test])
    pixels = np.stack([heatmap(m).numpy() for m in test_maps])
    empty = np.zeros((INPUT_SIZE, INPUT_SIZE), bool)
    masks = np.stack([load_mask(s.mask) if s.mask else empty for s in test])
    precision, recall = precision_recall(scores, is_anomaly, threshold)

    folder = RESULTS / variant
    folder.mkdir(parents=True, exist_ok=True)
    with open(folder / f"{category}.csv", "w", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(["image", "role", "label", "score"])
        for sample in memory:
            writer.writerow([sample.image.relative_to(visa), "bank", "normal", ""])
        for role, samples, values in (
            ("calibration", calibration, calibration_scores),
            ("test", test, scores),
        ):
            for sample, value in zip(samples, values, strict=True):
                label = "anomaly" if sample.is_anomaly else "normal"
                writer.writerow([sample.image.relative_to(visa), role, label, f"{value:.6f}"])

    result = {
        "category": category,
        "backbone": backbone,
        "memoryPatches": memory_rows,
        "bankPatches": len(bank),
        "nBank": len(memory),
        "nCalibration": len(calibration),
        "nTestGood": int((~is_anomaly).sum()),
        "nTestDefect": int(is_anomaly.sum()),
        "imageAuroc": auroc(scores, is_anomaly),
        "pixelAuroc": auroc(pixels, masks),
        "aupro": aupro(pixels, masks),
        "precision": precision,
        "recall": recall,
        "threshold": threshold,
        "medianPatchDistance": float(calibration_maps.median()),
    }
    (folder / f"{category}.json").write_text(json.dumps(result, indent=2) + "\n")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--visa", type=Path, required=True)
    parser.add_argument("--variant", choices=VARIANTS, default="resnet18")
    parser.add_argument("--categories", nargs="+", choices=CATEGORIES, default=CATEGORIES)
    args = parser.parse_args()

    extractor = load_extractor(VARIANTS[args.variant][0])
    for category in args.categories:
        result = evaluate(category, args.variant, args.visa, extractor)
        shown = ("imageAuroc", "pixelAuroc", "aupro", "precision", "recall", "threshold")
        print(category, *(f"{k}={result[k]:.3f}" for k in shown if result[k] is not None))


if __name__ == "__main__":
    main()
