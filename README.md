# Rayure

![Sliding between a photo of a circuit board and its heatmap, then inspecting a defective board and a healthy one](docs/demo.gif)

**Try it: [default-inspector.vercel.app](https://default-inspector.vercel.app)**

Rayure finds the defect on a part from one photo, and shows where it is. It learns from photos of
healthy parts only, so nobody has to collect or label defects. Everything runs in the browser,
including teaching it a new object from 5 to 30 photos.

## Why no server

- **No cold start.** The site is a set of static files, ready whenever someone opens it.
- **No running cost,** so no reason for the demo to disappear.
- **Privacy.** Photos never leave the device. An end-to-end test watches the network during an
  inspection and while teaching an object.
- **Live camera** without a network round trip.

The price is a light model, and a speed that depends on the visitor's machine.

## Results

Measured on the official one-class split of VisA, on all twelve objects. The threshold is set on
healthy training photos, never on test photos. A false alarm is a healthy test photo flagged as
defective. Objects marked with * are the ones offered on the site.

<!-- results:start -->
| Object | Image AUROC | Pixel AUROC | AUPRO | Precision | Recall | False alarms |
| --- | --: | --: | --: | --: | --: | --: |
| Tube snack * | 0.991 | 0.992 | 0.940 | 98 % | 94 % | 4 % |
| Chewing gum * | 0.988 | 0.982 | 0.806 | 100 % | 97 % | 0 % |
| Circuit board 4 * | 0.982 | 0.978 | 0.874 | 88 % | 98 % | 14 % |
| Candles * | 0.973 | 0.984 | 0.915 | 92 % | 90 % | 8 % |
| Cashew nut | 0.956 | 0.990 | 0.914 | 96 % | 82 % | 6 % |
| Circuit board 2 | 0.947 | 0.981 | 0.834 | 91 % | 86 % | 8 % |
| Circuit board 3 | 0.942 | 0.983 | 0.863 | 91 % | 74 % | 7 % |
| Circuit board 1 | 0.928 | 0.991 | 0.864 | 88 % | 82 % | 11 % |
| Macaroni, aligned | 0.901 | 0.967 | 0.867 | 89 % | 62 % | 8 % |
| Wheel snack | 0.874 | 0.963 | 0.805 | 95 % | 72 % | 8 % |
| Macaroni, scattered | 0.746 | 0.930 | 0.790 | 85 % | 35 % | 6 % |
| Capsules | 0.738 | 0.957 | 0.633 | 91 % | 49 % | 8 % |
| **Mean** | **0.914** | **0.975** | **0.842** | **92 %** | **77 %** | **7 %** |
<!-- results:end -->

Precision depends on the share of defects in the test set, which is half to two thirds here. On a real
line, where defects are rare, it would be much lower. Recall and false alarms do not depend on it.

The four objects of the site are the four with the highest image AUROC. That choice was made after
seeing the test results, so they show where the method works best, not what to expect from a new
object.

### With only a few photos

Teaching an object in the browser uses a handful of photos. This is what the same method gives on
VisA, averaged over the twelve objects and several random draws of the photos.

<!-- few-shot:start -->
| Healthy photos | Image AUROC | Recall | False alarms |
| --- | --: | --: | --: |
| 5 | 0.830 | 64 % | 16 % |
| 10 | 0.849 | 58 % | 11 % |
| 30 | 0.866 | 61 % | 7 % |
<!-- few-shot:end -->

More photos mostly reduce false alarms. The threshold comes from the teaching photos themselves, so
with so few of them the share of defects caught varies a lot from one draw to the next.

## How it works

```mermaid
flowchart LR
  subgraph once["Offline, in Python"]
    A[Healthy training photos] --> B[ResNet18 features]
    B --> C[Coreset: 6,000 patches]
    C --> D[(Memory bank<br/>and threshold)]
  end
  subgraph tab["In the browser tab"]
    E[Your photo, 224 x 224] --> F[ResNet18 features<br/>28 x 28 patches]
    F --> G[Distance to the<br/>nearest known patch]
    G --> H[Heatmap]
    H --> I[Largest distance = score]
    J[5 to 30 photos<br/>of your own object] --> K[(Your memory bank)]
    K --> G
  end
  D --> G
```

This is [PatchCore](https://arxiv.org/abs/2106.08265), which needs no gradient descent, with one
difference: the score is the largest patch distance, without the reweighting of equation 7 of the
paper. That was decided after comparing both on the test photos of Circuit board 1, whose figures are
therefore slightly favoured (image AUROC 0.919 without, 0.911 with, at the time). One feature
extractor (11 MB) is shared by all objects, and each object adds a memory bank of 4.6 MB. That split
is what makes it possible to teach an object without a server. The network runs in a Web Worker with
ONNX Runtime Web, on WebGPU when available and on WebAssembly otherwise.

| Folder | Content |
|---|---|
| [`ml/`](ml) | Export, evaluation and publication of the model, in Python. [Its README](ml/README.md) explains every choice |
| [`web/`](web) | The site: React, TypeScript, Vite. The browser version of the model is in `web/src/inference` |

An automatic test compares the scores computed in the browser with those computed in Python.

## Light model or large model

Image AUROC of the model of the site, next to two heavier versions: WideResNet50, the much larger
network used in the paper, and a bank that keeps every patch instead of 6,000. All of them run at
224 x 224 without the reweighting of equation 7, so these are not the figures of the paper.

<!-- comparison:start -->
| Object | ResNet18, 6,000 patches (site) | ResNet18, every patch | WideResNet50, 6,000 patches |
| --- | --: | --: | --: |
| Candles | 0.973 | 0.964 | 0.977 |
| Capsules | 0.738 | 0.697 | 0.736 |
| Cashew nut | 0.956 | 0.950 | 0.975 |
| Chewing gum | 0.988 | 0.989 | 0.991 |
| Wheel snack | 0.874 | 0.890 | 0.918 |
| Macaroni, aligned | 0.901 | 0.903 | 0.852 |
| Macaroni, scattered | 0.746 | 0.705 | 0.644 |
| Circuit board 1 | 0.928 | 0.923 | 0.958 |
| Circuit board 2 | 0.947 | 0.926 | 0.939 |
| Circuit board 3 | 0.942 | 0.915 | 0.935 |
| Circuit board 4 | 0.982 | 0.991 | 0.991 |
| Tube snack | 0.991 | 0.994 | 0.989 |
| **Mean** | **0.914** | **0.904** | **0.909** |

No clear difference on average between the two networks: the larger one does better on some objects and
worse on others.

On these twelve objects, keeping 6,000 patches costs nothing measurable in detection, and makes heatmaps
slightly less precise (AUPRO 0.842 against 0.857).
<!-- comparison:end -->

## Limits

- It only knows the selected object. A mug tested as a circuit board will be flagged.
- Framing, light and background must look like the reference photos.
- Photos are reduced to 224 x 224, so a scratch that disappears at that size is not seen.
- A slight change of colour is poorly detected.
- VisA holds near-identical photos in its training and test sets, so expect lower results on your
  own parts.
- This is a research demo, not a certified quality control tool.

Some errors on the objects of the site:

<!-- failures:start -->
<table>
<tr><td><img src="web/public/samples/failures/candle-normal-0629.jpg" width="190" alt="Candles, false alarm"><br>Candles<br><b>False alarm</b><br>Score 1.43, threshold 1.25</td><td><img src="web/public/samples/failures/candle-anomaly-017.jpg" width="190" alt="Candles, defect missed"><br>Candles<br><b>Defect missed</b><br>Score 1.14, threshold 1.25</td><td><img src="web/public/samples/failures/chewinggum-anomaly-033.jpg" width="190" alt="Chewing gum, defect missed"><br>Chewing gum<br><b>Defect missed</b><br>Score 1.42, threshold 1.55</td><td><img src="web/public/samples/failures/pcb4-normal-0320.jpg" width="190" alt="Circuit board 4, false alarm"><br>Circuit board 4<br><b>False alarm</b><br>Score 1.87, threshold 1.53</td></tr>
<tr><td><img src="web/public/samples/failures/pcb4-anomaly-005.jpg" width="190" alt="Circuit board 4, defect missed"><br>Circuit board 4<br><b>Defect missed</b><br>Score 1.49, threshold 1.53</td><td><img src="web/public/samples/failures/pipe_fryum-normal-352.jpg" width="190" alt="Tube snack, false alarm"><br>Tube snack<br><b>False alarm</b><br>Score 1.57, threshold 1.46</td><td><img src="web/public/samples/failures/pipe_fryum-anomaly-063.jpg" width="190" alt="Tube snack, defect missed"><br>Tube snack<br><b>Defect missed</b><br>Score 1.33, threshold 1.46</td></tr>
</table>
<!-- failures:end -->

## Reproduce

Download [VisA](https://github.com/amazon-science/spot-diff) and extract it to `ml/data/visa`, then
from `ml/`, with [uv](https://docs.astral.sh/uv/) installed:

```sh
uv run python -m inspector.export
uv run python -m inspector.evaluate --visa data/visa
uv run python -m inspector.publish --visa data/visa
```

To run the site, with Node.js 22 or later:

```sh
cd web && npm ci && npm run dev
```

The tables of this page are written from `web/public/metrics.json` by `npm run readme`.

## Citations

```bibtex
@inproceedings{roth2022patchcore,
  title     = {Towards Total Recall in Industrial Anomaly Detection},
  author    = {Roth, Karsten and Pemula, Latha and Zepeda, Joaquin and Sch{\"o}lkopf, Bernhard and Brox, Thomas and Gehler, Peter},
  booktitle = {Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR)},
  pages     = {14318--14328},
  year      = {2022},
  url       = {https://openaccess.thecvf.com/content/CVPR2022/html/Roth_Towards_Total_Recall_in_Industrial_Anomaly_Detection_CVPR_2022_paper.html}
}

@inproceedings{zou2022visa,
  title     = {{SPot-the-Difference} Self-Supervised Pre-training for Anomaly Detection and Segmentation},
  author    = {Zou, Yang and Jeong, Jongheon and Pemula, Latha and Zhang, Dongqing and Dabeer, Onkar},
  booktitle = {Proceedings of the European Conference on Computer Vision (ECCV)},
  doi       = {10.1007/978-3-031-20056-4_23},
  year      = {2022}
}
```

## Licence

The code is under the [MIT licence](LICENSE). The example photos in `web/public/samples` come from
VisA, by Amazon, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The JPEG files are
unchanged. The heatmaps, the memory banks, the smaller WebP copies made when the site is built and the
demo above are derived from VisA photos.
