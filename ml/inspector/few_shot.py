"""How well does PatchCore do with a handful of photos, as in "teach it your object"?

    uv run python -m inspector.few_shot --visa data/visa

Mirrors web/src/inference/learn.ts: the bank keeps every patch of the 5, 10 or 30 photos, and the
threshold comes from leave-one-out on those same photos. Each measure is repeated over several
random draws of the training photos and reported as mean and sample standard deviation.
"""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import Tensor

from inspector.backbones import load_extractor
from inspector.data import CATEGORIES, load_split
from inspector.evaluate import RESULTS, THRESHOLD_QUANTILE, extract, patch_maps
from inspector.metrics import auroc

SHOTS = (5, 10, 30)
SEEDS = 5


def leave_one_out_threshold(photos: Tensor) -> float:
    scores = []
    for i, patches in enumerate(photos):
        others = torch.cat([photos[:i], photos[i + 1 :]]).flatten(0, 1)
        scores.append(float(patch_maps(patches[None], others).max()))
    return float(np.quantile(scores, THRESHOLD_QUANTILE))


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--visa", type=Path, required=True)
    parser.add_argument("--categories", nargs="+", choices=CATEGORIES, default=CATEGORIES)
    args = parser.parse_args()

    path = RESULTS / "few_shot.json"
    results = json.loads(path.read_text()) if path.exists() else []
    extractor = load_extractor("resnet18")
    for category in args.categories:
        train = [s.image for s in load_split(args.visa, category, "train")]
        test = load_split(args.visa, category, "test")
        is_anomaly = np.array([s.is_anomaly for s in test])
        test_features = extract(extractor, [s.image for s in test])
        results = [r for r in results if r["id"] != category]
        for shots in SHOTS:
            runs = []
            for seed in range(SEEDS):
                draw = np.random.default_rng(seed).choice(len(train), shots, replace=False)
                photos = extract(extractor, [train[i] for i in draw])
                threshold = leave_one_out_threshold(photos)
                scores = patch_maps(test_features, photos.flatten(0, 1)).amax(1).numpy()
                flagged = scores > threshold
                runs.append(
                    (
                        auroc(scores, is_anomaly),
                        float(flagged[is_anomaly].mean()),
                        float(flagged[~is_anomaly].mean()),
                    )
                )
            mean, std = np.mean(runs, axis=0), np.std(runs, axis=0, ddof=1)
            result = {"id": category, "shots": shots, "seeds": SEEDS}
            for i, name in enumerate(("imageAuroc", "recall", "falseAlarmRate")):
                result |= {f"{name}Mean": float(mean[i]), f"{name}Std": float(std[i])}
            result["runs"] = [
                {"seed": seed, "imageAuroc": run[0], "recall": run[1], "falseAlarmRate": run[2]}
                for seed, run in enumerate(runs)
            ]
            results.append(result)
            print(category, shots, *(f"{m:.3f}±{s:.3f}" for m, s in zip(mean, std, strict=True)))
        path.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
