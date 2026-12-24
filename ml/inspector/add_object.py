"""Add your own object to the site from a folder of photos, without VisA.

    uv run python -m inspector.add_object photos/pen --id pen --en Pen --fr Stylo

The folder holds JPEG or PNG photos:

    photos/pen/normal/   at least 20 photos of defect-free objects, all framed and lit alike
    photos/pen/test/normal/ and photos/pen/test/anomaly/   the examples shown on the site

One photo in five sets the threshold and the others fill the bank. The test photos are used for
neither. With so few photos the threshold is indicative, and the object gets no row in
metrics.json.
"""

import argparse
from pathlib import Path

import numpy as np

from inspector.backbones import load_extractor
from inspector.data import Sample, hold_out
from inspector.evaluate import BANK_ROWS, THRESHOLD_QUANTILE, extract, patch_maps
from inspector.export import PUBLIC
from inspector.patchcore import greedy_coreset
from inspector.publish import publish_object

MIN_PHOTOS = 20
SUFFIXES = {".jpg", ".jpeg", ".png"}


def photos_in(folder: Path, is_anomaly: bool = False) -> list[Sample]:
    paths = sorted(p for p in folder.glob("*") if p.suffix.lower() in SUFFIXES)
    return [Sample(path, is_anomaly) for path in paths]


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("photos", type=Path)
    parser.add_argument("--id", required=True)
    parser.add_argument("--en", required=True, help="name in English")
    parser.add_argument("--fr", required=True, help="name in French")
    parser.add_argument("--public", type=Path, default=PUBLIC)
    args = parser.parse_args()

    normal = photos_in(args.photos / "normal")
    test = args.photos / "test"
    samples = photos_in(test / "normal") + photos_in(test / "anomaly", is_anomaly=True)
    if len(normal) < MIN_PHOTOS:
        parser.error(f"{len(normal)} photos in {args.photos}/normal, {MIN_PHOTOS} are needed")
    if not samples:
        parser.error(f"no example photos in {test}/normal or {test}/anomaly")

    extractor = load_extractor("resnet18")
    memory, calibration = hold_out(normal, fraction=0.2, runs=2)
    features = extract(extractor, [s.image for s in memory]).flatten(0, 1)
    bank = features[greedy_coreset(features, BANK_ROWS)].half().float()
    scores = patch_maps(extract(extractor, [s.image for s in calibration]), bank).amax(1)
    threshold = float(np.quantile(scores.numpy(), THRESHOLD_QUANTILE))
    publish_object(
        args.public, extractor, args.id, (args.en, args.fr), bank.numpy(), threshold, samples
    )
    print(f"{args.id}: {len(memory)} photos in the bank, threshold {threshold:.3f}")


if __name__ == "__main__":
    main()
