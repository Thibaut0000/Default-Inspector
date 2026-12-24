import numpy as np
import torch
import torchvision

from inspector.bank import load_bank, save_bank
from inspector.patchcore import (
    PatchExtractor,
    greedy_coreset,
    heatmap,
    nearest_in_bank,
)


def test_extractor_shape():
    extractor = PatchExtractor(torchvision.models.resnet18(weights=None)).eval()
    with torch.inference_mode():
        assert extractor(torch.zeros(2, 3, 224, 224)).shape == (2, 784, 384)


def test_nearest_in_bank_matches_cdist():
    patches, bank = torch.randn(20, 16), torch.randn(30, 16)
    distances, index = nearest_in_bank(patches, bank)
    expected = torch.cdist(patches, bank).min(1)
    assert torch.allclose(distances, expected.values, atol=1e-5)
    assert torch.equal(index, expected.indices)


def test_known_patches_are_at_distance_zero():
    bank = torch.randn(1000, 16) * 100
    distances, index = nearest_in_bank(bank[:50], bank)
    assert distances.max() == 0
    assert torch.equal(index, torch.arange(50))


def test_coreset_is_the_greedy_k_centre_solution():
    points = torch.randn(200, 8)
    chosen = greedy_coreset(points, 20, projection_dim=8).tolist()
    assert len(set(chosen)) == 20
    for step in range(1, 20):
        nearest = torch.cdist(points, points[chosen[:step]]).min(1).values
        assert torch.isclose(nearest[chosen[step]], nearest.max(), atol=1e-4)


def test_coreset_reaches_isolated_points():
    cloud = torch.randn(500, 8) * 0.01
    cloud[123] += 10
    assert 123 in greedy_coreset(cloud, 5).tolist()


def test_heatmap_peaks_on_the_anomalous_patch():
    distances = torch.zeros(784)
    distances[10 * 28 + 20] = 1
    peak = int(heatmap(distances).argmax())
    assert abs(peak // 224 - 84) <= 1 and abs(peak % 224 - 164) <= 1


def test_bank_round_trip(tmp_path):
    bank = np.random.default_rng(0).normal(size=(50, 384)).astype(np.float32)
    save_bank(tmp_path / "x.bin", bank)
    np.testing.assert_allclose(load_bank(tmp_path / "x.bin"), bank, rtol=1e-3, atol=1e-6)
