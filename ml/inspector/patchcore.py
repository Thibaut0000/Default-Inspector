"""PatchCore (Roth et al., "Towards Total Recall in Industrial Anomaly Detection", CVPR 2022).

Nothing here is trained by gradient descent. Patch features of defect-free images are stored in a
memory bank; a patch of a new image is anomalous when it is far from everything in the bank.
"""

import math

import torch
import torch.nn.functional as F
from torch import Tensor, nn

GRID = 28  # patches per side for a 224 px input
IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


class PatchExtractor(nn.Module):
    """RGB image in 0..255, [B, 3, 224, 224] -> locally aware patch features, [B, 784, D]."""

    def __init__(self, backbone: nn.Module):
        super().__init__()
        self.stem = nn.Sequential(
            backbone.conv1, backbone.bn1, backbone.relu, backbone.maxpool, backbone.layer1
        )
        self.layer2 = backbone.layer2
        self.layer3 = backbone.layer3  # layer4 is too ImageNet-specific, so it is dropped
        self.register_buffer("mean", torch.tensor(IMAGENET_MEAN).view(1, 3, 1, 1) * 255)
        self.register_buffer("std", torch.tensor(IMAGENET_STD).view(1, 3, 1, 1) * 255)

    def forward(self, image: Tensor) -> Tensor:
        x = self.stem((image - self.mean) / self.std)
        fine = self.layer2(x)
        coarse = self.layer3(fine)
        # Averaging each 3x3 neighbourhood gives a patch some context and tolerance to small shifts.
        fine = F.avg_pool2d(fine, 3, stride=1, padding=1)
        coarse = F.avg_pool2d(coarse, 3, stride=1, padding=1)
        coarse = F.interpolate(coarse, size=(GRID, GRID), mode="bilinear", align_corners=False)
        return torch.cat([fine, coarse], dim=1).flatten(2).transpose(1, 2)


@torch.inference_mode()
def greedy_coreset(features: Tensor, size: int, seed: int = 0, projection_dim: int = 128) -> Tensor:
    """Indices of `size` rows covering `features`: repeatedly take the row farthest from the choice.

    As in the paper, distances are computed after a random projection (Johnson-Lindenstrauss).
    """
    size = min(size, len(features))
    generator = torch.Generator().manual_seed(seed)
    if projection_dim < features.shape[1]:
        projection = torch.randn(features.shape[1], projection_dim, generator=generator)
        features = features @ (projection / math.sqrt(projection_dim))
    norms = features.square().sum(1)
    index = int(torch.randint(len(features), (1,), generator=generator))
    nearest = torch.full((len(features),), torch.inf)
    chosen = []
    for _ in range(size):
        chosen.append(index)
        distances = norms + norms[index] - 2 * (features @ features[index])
        torch.minimum(nearest, distances, out=nearest)
        nearest[index] = -torch.inf
        index = int(nearest.argmax())
    return torch.tensor(chosen)


@torch.inference_mode()
def nearest_in_bank(patches: Tensor, bank: Tensor) -> tuple[Tensor, Tensor]:
    """Euclidean distance from each patch to its nearest neighbour in the bank, and its index.

    The search ranks neighbours with one matrix product: |a - b|^2 = |a|^2 - 2(a.b - |b|^2 / 2).
    The distance itself is then computed directly, because that expansion loses precision when two
    patches are almost identical.
    """
    index = torch.addmm(-bank.square().sum(1) / 2, patches, bank.T).argmax(1)
    return (patches - bank[index]).norm(dim=1), index


def image_score(distances: Tensor) -> float:
    """The score of an image is the distance of its most anomalous patch.

    The paper also reweights it by the density of the bank around the match (eq. 7). We leave that
    out so that the score reads directly off the heatmap. It did not help on the test split of pcb1,
    the only category where we compared: see "Known biases" in ml/README.md.
    """
    return float(distances.max())


def heatmap(distances: Tensor, size: int = 224, sigma: float = 4.0) -> Tensor:
    """Patch distances upsampled to pixels and smoothed, as in the paper."""
    pixels = F.interpolate(
        distances.view(1, 1, GRID, GRID), size=(size, size), mode="bilinear", align_corners=False
    )
    radius = int(4 * sigma + 0.5)
    offsets = torch.arange(-radius, radius + 1, dtype=pixels.dtype)
    kernel = torch.exp(-0.5 * (offsets / sigma) ** 2)
    kernel /= kernel.sum()
    pixels = F.pad(pixels, (radius,) * 4, mode="replicate")
    pixels = F.conv2d(F.conv2d(pixels, kernel.view(1, 1, 1, -1)), kernel.view(1, 1, -1, 1))
    return pixels[0, 0]
