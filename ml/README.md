# Model

A short implementation of [PatchCore](https://arxiv.org/abs/2106.08265) (Roth et al., CVPR 2022),
split in two: one feature extractor shared by all objects, and one small memory bank per object.
The browser runs the same computation, in [`web/src/inference`](../web/src/inference).

## Reproduce

Download [VisA](https://github.com/amazon-science/spot-diff) (1.9 GB, CC BY 4.0) and extract it to
`ml/data/visa`, then, from `ml/` with [uv](https://docs.astral.sh/uv/) installed:

```sh
uv run python -m inspector.export
uv run python -m inspector.evaluate --visa data/visa
uv run python -m inspector.publish --visa data/visa
```

The first command writes the ONNX graphs, the second builds and measures one bank per category, the
third copies what the site needs to `web/public`. The studies are optional and slower:

```sh
uv run python -m inspector.evaluate --visa data/visa --variant wide_resnet50
uv run python -m inspector.evaluate --visa data/visa --variant resnet18_full
uv run python -m inspector.few_shot --visa data/visa
```

`results/<variant>/<category>.csv` lists the role (bank, calibration or test) and the score of every
image, so any figure can be recomputed without running the model.

Tests: `uv run pytest`. Browser parity: `npm run e2e` in `web/`.

## Add your own object

```sh
uv run python -m inspector.add_object photos/pen --id pen --en Pen --fr Stylo
```

`uv run python -m inspector.add_object --help` describes the folder layout.

## Choices

| Step | Choice | Why |
|---|---|---|
| Input | Whole photo squashed to 224 x 224 | A centre crop would cut off defects near the border in some categories |
| Features | ResNet18, layers 2 and 3, 3 x 3 average, 28 x 28 patches of 384 values | 11 MB to download |
| Bank | 6,000 patches chosen by greedy coreset, float16 | 4.6 MB per object. For 900 photos this keeps under 1 % of the patches |
| Image score | Largest patch distance | Readable off the heatmap. The paper also reweights it (eq. 7) |
| Threshold | 95th percentile of the scores of held-out training photos | Never set on the test split |
| Held-out photos | 10 % of the training split, in 5 runs of consecutive numbers | Neighbouring VisA photos can show the same object |

The figures always come from the bank that is shipped: float16, 6,000 patches, not rebuilt once the
threshold is set.

Pixel metrics are computed at 224 x 224. A ground-truth cell counts as defective as soon as the
original mask touches it. AUPRO is integrated up to a false positive rate of 0.3.

## The four objects of the site

`pipe_fryum`, `chewinggum`, `pcb4` and `candle` have the four highest image AUROC of the twelve
categories. They also cover a circuit board and everyday objects, so no other rule was needed. This
choice uses the test split: the site shows where the method works best, not what to expect from a
new object. The table keeps all twelve categories, down to `capsules` and `macaroni2`, where it
misses half of the defects or more. The example photos are drawn at random, not picked.

## Known biases

- Dropping the reweighting of eq. 7 was decided after comparing both on the test split of `pcb1`
  (image AUROC 0.911 with, 0.919 without). Its figures are slightly favoured by that choice.
- VisA numbers its photos in shooting order, and its official split puts near-duplicates of some
  test photos in the training set. Every method evaluated on this split benefits from it.

## Reading the comparison with WideResNet50

Both backbones get the same number of patches, the same 224 px input, the same held-out photos and no
reweighting. WideResNet50 features are four times longer, so its bank is four times heavier. This
measures the cost of a light model in this setup. It does not reproduce the figures of the paper.

On average over the twelve categories there is no clear difference: the image AUROC changes by -0.005
with WideResNet50, with a 95 % interval of -0.015 to +0.005 (paired bootstrap over the test images,
4,000 draws). It is clearly better on `pcb1` and slightly on `fryum`, and clearly worse on
`macaroni1` and `macaroni2`.

## Reading the comparison with the complete bank

Keeping every patch (about 320,000 to 640,000 per category, or 0.2 to 0.5 GB in float16) instead of
6,000 brings nothing measurable in detection. The image AUROC is even 0.010 lower with every patch
(95 % interval -0.018 to -0.002, same bootstrap), but only on seven categories of twelve, and the
coreset was drawn with a single seed: this is not enough to call the small bank better. Its heatmaps
are slightly less precise: AUPRO 0.842 against 0.857, lower on eleven categories of twelve.

At the threshold, the mean recall is the same, but single categories move a lot, from +18 points on
`macaroni1` to -15 on `macaroni2` with the complete bank. Part of it comes from the threshold, set on
45 to 90 photos.

## Learning from a few photos

"Teach it your object" keeps every patch of 5 to 30 photos and sets the threshold by leave-one-out.
That threshold is only meaningful if the photos really differ: other specimens, or the object put
back down between shots. Near-identical photos are detected and left out, but handheld retakes of the
same view can pass as different ones and make the threshold too low.

## Weights

Official torchvision ImageNet weights: `resnet18-f37072fd.pth` and
`wide_resnet50_2-95faca4d.pth` (V1, as in the paper). torchvision checks them against the hash in
their name.
