"""Detection metrics, computed exactly by sorting scores rather than by sampling thresholds."""

import numpy as np
from scipy import ndimage
from scipy.stats import rankdata


def auroc(scores: np.ndarray, is_positive: np.ndarray) -> float:
    """Probability that a positive scores higher than a negative (ties count for half)."""
    positives = int(is_positive.sum())
    negatives = is_positive.size - positives
    ranks = rankdata(scores.ravel())[is_positive.ravel()]
    return float((ranks.sum() - positives * (positives + 1) / 2) / (positives * negatives))


def aupro(maps: np.ndarray, masks: np.ndarray, max_fpr: float = 0.3) -> float:
    """Area under the per-region overlap curve up to `max_fpr`, scaled to 0..1.

    Every connected defect weighs the same, however small, unlike in the pixel AUROC.
    `maps` and `masks` are [N, H, W].
    """
    weights = np.zeros(masks.shape)  # share of the mean overlap that each defect pixel brings
    regions = 0
    for mask, weight in zip(masks, weights, strict=True):
        labels, count = ndimage.label(mask, structure=np.ones((3, 3)))
        sizes = np.bincount(labels.ravel())
        weight[mask] = 1 / sizes[labels[mask]]
        regions += count
    order = np.argsort(-maps, axis=None, kind="stable")
    overlap = np.cumsum(weights.ravel()[order]) / regions
    normal = ~masks.ravel()[order]
    fpr = np.cumsum(normal) / normal.sum()
    # Keep only the points where the threshold really changes, so ties are crossed in one step.
    sorted_maps = maps.ravel()[order]
    last = np.append(sorted_maps[1:] != sorted_maps[:-1], True)
    fpr, overlap = np.r_[0, fpr[last]], np.r_[0, overlap[last]]
    end = np.interp(max_fpr, fpr, overlap)
    kept = fpr < max_fpr
    return float(np.trapezoid(np.r_[overlap[kept], end], np.r_[fpr[kept], max_fpr]) / max_fpr)


def at_threshold(scores: np.ndarray, is_anomaly: np.ndarray, threshold: float) -> dict:
    """Precision, recall and share of normal images flagged. Precision is None without any alert.

    Precision depends on the share of defects in the test set, about half in VisA and far less on
    a production line, so the false alarm rate has to be read with it.
    """
    flagged = scores > threshold
    hits = int((flagged & is_anomaly).sum())
    return {
        "precision": hits / int(flagged.sum()) if flagged.any() else None,
        "recall": hits / int(is_anomaly.sum()),
        "falseAlarmRate": float(flagged[~is_anomaly].mean()),
    }
