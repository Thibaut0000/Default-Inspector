"""Expected values for the browser port of the preprocessing, in web/src/inference/fixtures.json.

Run `uv run python tests/test_browser_fixtures.py` to regenerate them. The test fails if a new
version of Pillow or PyTorch would change them, which would also break the parity with the browser.
"""

import hashlib
import json
from pathlib import Path

import numpy as np
import pytest
import torch
from PIL import Image

from inspector.patchcore import heatmap

FIXTURES = Path(__file__).parents[2] / "web" / "src" / "inference" / "fixtures.json"
SIZES = [(1000, 667), (100, 60), (224, 224), (301, 1999), (1, 1)]


def build() -> dict:
    resized = []
    for width, height in SIZES:
        y, x = np.mgrid[:height, :width]
        rgb = np.stack([x * 7 + y * 13, x * y, x * x + 3 * y], axis=2) % 256
        image = Image.fromarray(rgb.astype(np.uint8)).resize((224, 224), Image.Resampling.BILINEAR)
        digest = hashlib.sha256(np.asarray(image).tobytes()).hexdigest()
        resized.append({"width": width, "height": height, "sha256": digest})
    pixels = heatmap((torch.arange(784) * 37 % 101).float())
    points = [(0, 0), (223, 0), (3, 220), (100, 57), (112, 112), (223, 223)]
    heat = [{"x": x, "y": y, "value": round(float(pixels[y, x]), 5)} for x, y in points]
    return {"resize": resized, "heatmap": heat}


def test_fixtures_are_current():
    saved, current = json.loads(FIXTURES.read_text()), build()
    assert saved["resize"] == current["resize"]
    for old, new in zip(saved["heatmap"], current["heatmap"], strict=True):
        assert old["value"] == pytest.approx(new["value"], abs=1e-3)


if __name__ == "__main__":
    FIXTURES.write_text(json.dumps(build(), indent=2) + "\n")
