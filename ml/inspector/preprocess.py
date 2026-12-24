"""Image loading. The browser reproduces this step exactly (see web/src/inference)."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

INPUT_SIZE = 224


def load_image(path: Path) -> np.ndarray:
    """Decode, apply the EXIF orientation and squash to INPUT_SIZE. Returns uint8 [H, W, 3].

    The whole frame is kept (no centre crop): a defect near the border must stay visible, and the
    heatmap then maps linearly onto the original photo. PIL's bilinear filter is antialiased when
    shrinking, unlike a canvas `drawImage`, which is why the browser code ports it.
    """
    with Image.open(path) as image:
        image = ImageOps.exif_transpose(image)
        if image.has_transparency_data:
            image = image.convert("RGBA")
            image = Image.alpha_composite(Image.new("RGBA", image.size, "white"), image)
        image = image.convert("RGB")
        return np.asarray(image.resize((INPUT_SIZE, INPUT_SIZE), Image.Resampling.BILINEAR))


def load_mask(path: Path, size: int = INPUT_SIZE) -> np.ndarray:
    """Ground-truth defect mask as bool [size, size]. VisA masks hold small non-zero class ids."""
    with Image.open(path) as image:
        binary = Image.fromarray((np.asarray(image.convert("L")) > 0).astype(np.uint8) * 255)
        # Max over each cell, so that a hairline scratch does not vanish from the ground truth.
        shrunk = binary.resize((size, size), Image.Resampling.BOX)
        return np.asarray(shrunk) > 0


def load_images(paths: list[Path]) -> np.ndarray:
    """Load many images at once, uint8 [N, H, W, 3]. PIL releases the GIL while decoding."""
    with ThreadPoolExecutor() as pool:
        return np.stack(list(pool.map(load_image, paths)))
