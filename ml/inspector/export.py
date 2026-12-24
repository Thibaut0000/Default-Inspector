"""Export the two ONNX graphs run by the browser: feature extraction and nearest neighbour search.

uv run python -m inspector.export
"""

import argparse
from pathlib import Path

import onnx
import torch
from torch import Tensor, nn

from inspector.backbones import load_extractor
from inspector.patchcore import GRID
from inspector.preprocess import INPUT_SIZE

PUBLIC = Path(__file__).parents[2] / "web" / "public"
OPSET = 18


class NearestNeighbour(nn.Module):
    """The search of `nearest_in_bank`. The bank is an input, so visitors can bring their own."""

    def forward(self, patches: Tensor, bank: Tensor, bias: Tensor) -> Tensor:
        return torch.addmm(bias, patches, bank.T).argmax(1).to(torch.int32)


def export(model: nn.Module, inputs: dict[str, Tensor], output: str, path: Path, **options) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model,
        tuple(inputs.values()),
        path,
        input_names=list(inputs),
        output_names=[output],
        opset_version=OPSET,
        dynamo=True,
        external_data=False,
        **options,
    )
    onnx.checker.check_model(onnx.load(path), full_check=True)
    print(f"{path}: {path.stat().st_size / 1e6:.2f} MB")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=PUBLIC / "models")
    out = parser.parse_args().out

    extractor = load_extractor("resnet18")
    image = torch.zeros(1, 3, INPUT_SIZE, INPUT_SIZE)
    export(extractor, {"image": image}, "patches", out / "extractor.onnx")

    dimension = extractor(image).shape[2]
    rows = torch.export.Dim("rows", min=1)
    search = {
        "patches": torch.zeros(GRID * GRID, dimension),
        "bank": torch.zeros(1000, dimension),
        "bias": torch.zeros(1000),
    }
    dynamic = {"patches": None, "bank": {0: rows}, "bias": {0: rows}}
    export(NearestNeighbour(), search, "index", out / "nearest.onnx", dynamic_shapes=dynamic)


if __name__ == "__main__":
    main()
