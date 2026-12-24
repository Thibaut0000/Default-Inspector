"""ImageNet backbones, with the official torchvision weights."""

import torchvision.models as models

from inspector.patchcore import PatchExtractor

BACKBONES = {
    "resnet18": (models.resnet18, models.ResNet18_Weights.IMAGENET1K_V1),
    # V1 weights, as in the PatchCore paper.
    "wide_resnet50": (models.wide_resnet50_2, models.Wide_ResNet50_2_Weights.IMAGENET1K_V1),
}


def load_extractor(name: str) -> PatchExtractor:
    build, weights = BACKBONES[name]
    # torchvision checks the download against the hash in the file name.
    return PatchExtractor(build(weights=weights)).eval()
