import numpy as np
import pytest

from inspector.metrics import aupro, auroc, precision_recall


def test_auroc():
    labels = np.array([False, False, True, True])
    assert auroc(np.array([1.0, 2, 3, 4]), labels) == 1
    assert auroc(np.array([1.0, 3, 2, 4]), labels) == 0.75
    assert auroc(np.zeros(4), labels) == 0.5


def test_aupro_bounds():
    masks = np.zeros((1, 32, 32), bool)
    masks[0, 2:4, 2:4] = masks[0, 10:20, 10:20] = True
    assert aupro(masks.astype(float), masks) == pytest.approx(1)
    # A constant map is a diagonal curve: mean height 0.15 between 0 and 0.3.
    assert aupro(np.zeros(masks.shape), masks) == pytest.approx(0.15)


def test_aupro_weighs_regions_equally():
    masks = np.zeros((1, 32, 32), bool)
    masks[0, 2:4, 2:4] = masks[0, 10:20, 10:20] = True
    only_large = np.zeros(masks.shape)
    only_large[0, 10:20, 10:20] = 1
    # The large region is found at once, the small one only at the last threshold.
    assert aupro(only_large, masks) == pytest.approx(0.5 + 0.5 * 0.15)


def test_precision_recall():
    labels = np.array([False, True, True])
    assert precision_recall(np.array([3.0, 1, 4]), labels, 2) == (0.5, 0.5)
    assert precision_recall(np.zeros(3), labels, 2) == (None, 0)
