"""Write what the site needs into web/public, from the banks and results of `evaluate`.

    uv run python -m inspector.publish --visa data/visa

- models/banks/<id>.bin and models/manifest.json: the demo objects;
- samples/<id>/: photos drawn from the test split, with the maps computed by Python;
- metrics.json: every measured figure shown on the site. A missing measure is null.
"""

import argparse
import csv
import json
import shutil
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import torch
from PIL import Image

from inspector.backbones import load_extractor
from inspector.bank import DIMENSION, load_bank, save_bank
from inspector.data import Sample, load_split
from inspector.evaluate import BANKS, RESULTS, VARIANTS, extract
from inspector.export import PUBLIC
from inspector.patchcore import PatchExtractor, image_score, nearest_in_bank
from inspector.preprocess import load_mask

NAMES = {
    "candle": ("Candles", "Bougies"),
    "capsules": ("Capsules", "Gélules"),
    "cashew": ("Cashew nut", "Noix de cajou"),
    "chewinggum": ("Chewing gum", "Chewing-gum"),
    "fryum": ("Wheel snack", "Biscuit soufflé en roue"),
    "macaroni1": ("Macaroni, aligned", "Macaronis alignés"),
    "macaroni2": ("Macaroni, scattered", "Macaronis en vrac"),
    "pcb1": ("Circuit board 1", "Circuit imprimé 1"),
    "pcb2": ("Circuit board 2", "Circuit imprimé 2"),
    "pcb3": ("Circuit board 3", "Circuit imprimé 3"),
    "pcb4": ("Circuit board 4", "Circuit imprimé 4"),
    "pipe_fryum": ("Tube snack", "Biscuit soufflé en tube"),
}
DEMO = ("pipe_fryum", "chewinggum", "pcb4", "candle")
SAMPLES_NORMAL, SAMPLES_ANOMALY = 2, 4
SAMPLE_SEED = 0


def write_json(path: Path, content: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content, indent=2, ensure_ascii=False) + "\n")


def draw_samples(samples: list[Sample]) -> list[Sample]:
    """A random draw rather than a flattering pick: some of the examples may be misjudged."""
    rng = np.random.default_rng(SAMPLE_SEED)
    normal = [s for s in samples if not s.is_anomaly]
    anomalous = [s for s in samples if s.is_anomaly]
    return [
        group[i]
        for group, count in ((normal, SAMPLES_NORMAL), (anomalous, SAMPLES_ANOMALY))
        for i in sorted(rng.choice(len(group), min(count, len(group)), replace=False))
    ]


def publish_object(
    public: Path,
    extractor: PatchExtractor,
    object_id: str,
    name: tuple[str, str],
    bank: np.ndarray,
    threshold: float,
    samples: list[Sample],
) -> None:
    """Write one object's files and add it to the manifest, replacing any previous version."""
    bank_file = f"models/banks/{object_id}.bin"
    save_bank(public / bank_file, bank)
    folder = public / "samples" / object_id
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)

    entries = []
    features = extract(extractor, [s.image for s in samples])
    for sample, patches in zip(samples, features, strict=True):
        distances, nearest = nearest_in_bank(patches, torch.from_numpy(bank))
        label = "anomaly" if sample.is_anomaly else "normal"
        stem = f"{label}-{sample.image.stem}"
        photo = f"{stem}{sample.image.suffix.lower()}"
        shutil.copyfile(sample.image, folder / photo)
        distances.numpy().astype("<f4").tofile(folder / f"{stem}.map.bin")
        nearest.numpy().astype("<u4").tofile(folder / f"{stem}.nearest.bin")
        if sample.mask:
            Image.fromarray(load_mask(sample.mask)).save(folder / f"{stem}.mask.png")
        base = f"samples/{object_id}"
        entries.append(
            {
                "file": f"{base}/{photo}",
                "label": label,
                "score": image_score(distances),
                "map": f"{base}/{stem}.map.bin",
                "nearest": f"{base}/{stem}.nearest.bin",
                "mask": f"{base}/{stem}.mask.png" if sample.mask else None,
            }
        )

    path = public / "models" / "manifest.json"
    objects = json.loads(path.read_text())["objects"] if path.exists() else []
    entry = {
        "id": object_id,
        "name": {"en": name[0], "fr": name[1]},
        "bank": bank_file,
        "bankBytes": (public / bank_file).stat().st_size,
        "patches": len(bank),
        "dim": DIMENSION,
        "threshold": threshold,
        "samples": entries,
    }
    ids = [o["id"] for o in objects]
    if object_id in ids:
        objects[ids.index(object_id)] = entry
    else:
        objects.append(entry)
    write_json(path, {"objects": objects})


def result(variant: str, category: str) -> dict | None:
    path = RESULTS / variant / f"{category}.json"
    return json.loads(path.read_text()) if path.exists() else None


def worst_mistakes(category: str, threshold: float) -> list[tuple[str, str, float]]:
    """The most confident false alarm and the most confident miss, if any."""
    with open(RESULTS / "resnet18" / f"{category}.csv", newline="") as file:
        tests = [row for row in csv.DictReader(file) if row["role"] == "test"]
    scored = [(row["image"], row["label"], float(row["score"])) for row in tests]
    alarms = [s for s in scored if s[1] == "normal" and s[2] > threshold]
    misses = [s for s in scored if s[1] == "anomaly" and s[2] <= threshold]
    worst = [max(alarms, key=lambda s: s[2])] if alarms else []
    return worst + ([min(misses, key=lambda s: s[2])] if misses else [])


def publish_metrics(public: Path, visa: Path) -> None:
    measures = (
        "imageAuroc",
        "pixelAuroc",
        "aupro",
        "precision",
        "recall",
        "falseAlarmRate",
        "threshold",
    )
    categories, comparisons, failures = [], [], []
    folder = public / "samples" / "failures"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    for category, (en, fr) in NAMES.items():
        main = result("resnet18", category)
        if main is None:
            continue
        categories.append(
            {
                "id": category,
                "name": {"en": en, "fr": fr},
                "inDemo": category in DEMO,
                "nTrain": main["nBank"] + main["nCalibration"],
                "nTestGood": main["nTestGood"],
                "nTestDefect": main["nTestDefect"],
                **{key: main[key] for key in measures},
            }
        )
        variants = {variant: result(variant, category) for variant in VARIANTS}
        comparisons.append(
            {
                "id": category,
                **{
                    variant: found and {key: found[key] for key in (*measures, "bankPatches")}
                    for variant, found in variants.items()
                },
            }
        )
        if category in DEMO:
            for image, label, score in worst_mistakes(category, main["threshold"]):
                photo = f"{category}-{label}-{Path(image).stem}.jpg"
                shutil.copyfile(visa / image, folder / photo)
                failures.append(
                    {
                        "id": category,
                        "file": f"samples/failures/{photo}",
                        "label": label,
                        "score": score,
                        "threshold": main["threshold"],
                    }
                )
    path = RESULTS / "few_shot.json"
    few_shot = json.loads(path.read_text()) if path.exists() else []
    for study in few_shot:
        study.pop("runs", None)  # the detail stays in ml/results
    write_json(
        public / "metrics.json",
        {
            "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            "extractor": "resnet18",
            "categories": categories,
            "comparisons": comparisons,
            "fewShot": few_shot or None,
            "failures": failures,
        },
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--visa", type=Path, required=True)
    parser.add_argument("--public", type=Path, default=PUBLIC)
    args = parser.parse_args()

    extractor = load_extractor("resnet18")
    for category in DEMO:
        measured = result("resnet18", category)
        if measured is None:
            raise SystemExit(f"Run inspector.evaluate on {category} first.")
        samples = draw_samples(load_split(args.visa, category, "test"))
        bank = load_bank(BANKS / f"{category}.bin")
        threshold = measured["threshold"]
        publish_object(args.public, extractor, category, NAMES[category], bank, threshold, samples)
    publish_metrics(args.public, args.visa)


if __name__ == "__main__":
    main()
