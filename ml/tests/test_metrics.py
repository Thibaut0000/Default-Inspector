import numpy as np
import pytest

from inspector.metrics import at_threshold, aupro, auroc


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


def test_at_threshold():
    labels = np.array([False, False, True, True])
    found = at_threshold(np.array([3.0, 0, 1, 4]), labels, 2)
    assert found == {"precision": 0.5, "recall": 0.5, "falseAlarmRate": 0.5}
    assert at_threshold(np.zeros(4), labels, 2)["precision"] is None
