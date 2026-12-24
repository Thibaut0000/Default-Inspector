import numpy as np
from PIL import Image

from inspector.preprocess import load_image


def test_transparent_areas_are_laid_on_white(tmp_path):
    Image.new("RGBA", (50, 40), (200, 0, 0, 0)).save(tmp_path / "x.png")
    assert (load_image(tmp_path / "x.png") == 255).all()


def test_exif_orientation_is_applied(tmp_path):
    pixels = np.zeros((40, 80, 3), np.uint8)
    pixels[:, :40] = 255  # bright on the left, so on top once rotated by 90 degrees clockwise
    exif = Image.Exif()
    exif[0x0112] = 6
    Image.fromarray(pixels).save(tmp_path / "x.jpg", exif=exif)
    loaded = load_image(tmp_path / "x.jpg")
    assert loaded[:100].min() > 200 and loaded[124:].max() < 50
