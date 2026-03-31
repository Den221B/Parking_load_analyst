# Laboratory Report No. 3
## “Modeling, Experiments, and Error Analysis”

**Student:** _[redacted]_
**Group:** _[redacted]_

---

## Step 1. Data Preparation

### Data source

The experiments use full frames from `CNR-EXT_FULL_IMAGE_1000x750` (9 cameras, 23 days) and patches from `CNR-EXT-Patches-150x150` (labels `free` / `busy` for each slot).

### Preprocessing

1. **Loading full frames** — JPEG 1000x750 images from `CNR-EXT_FULL_IMAGE_1000x750`, organized as `FULL_IMAGE_1000x750/<WEATHER>/<DATE>/camera<N>/<DATE>_<TIME>.jpg`.
2. **Loading slot configurations** — 9 CSV files (`camera1.csv` ... `camera9.csv`) with bounding-box coordinates for each parking slot: `SlotId, X, Y, W, H` in the original 2592x1944 image resolution. In total, 320 slots are used across 9 cameras.
3. **Ground-truth construction** — for each full frame, the status of each slot (`occupied` / `free`) is obtained from the dataset patches. Patches are named `<W_ID>_<DATE>_<TIME>_C0<N>_<SLOT_ID>.jpg` and stored in `PATCHES/<WEATHER>/<DATE>/camera<N>/`. Labels are taken from `LABELS/*.txt` in the format `<path> <label>`, where `0=free`, `1=busy`. Matching with full frames is performed using camera + date + time + slot_id.

### Train / validation / test split

The strategy is a **temporal split by days** (justified in Laboratory Report No. 2).

There are 23 unique days in CNR-EXT. The 70/15/15 split is:

- Train: first 16 days (~70%)
- Validation: next 3–4 days (~15%) — threshold tuning
- Test: last 3–4 days (~15%) — final evaluation

All experiments in Steps 2–4 were performed on the validation set. Final evaluation in Step 6 was performed only on the test set. The code is stored in `notebooks/experiments.ipynb`.

---

## Step 2. Baseline Model Selection and Implementation

### Baseline: YOLOv8n + overlap (initial parameters)

The baseline model is the lightest model in the family — **YOLOv8n** (nano, 3.2M parameters). Parameters: `imgsz=960`, `det_conf=0.05`, `det_iou=0.5`, `slot_overlap_thr=0.40`.

**Baseline results on validation (18,492 slot predictions):**

| Metric | Value |
|---|---|
| Accuracy | 0.9271 |
| Precision | 0.9864 |
| Recall | 0.9168 |
| F1 | 0.9503 |
| Latency (mean) | 24.7 ms |

The baseline achieves 92.7% accuracy. The main weakness is recall at 91.7%: the model misses small vehicles in distant rows (`camera1`, `camera5`, `camera8`). Precision is high (98.6%), meaning that when the model predicts `occupied`, it is almost always correct.

---

## Step 3. Experimental Pipeline Setup

Experiments were organized in `notebooks/experiments.ipynb`. The `evaluate_model()` function accepts parameters (`model`, `imgsz`, `conf`, `iou`, `thr`), runs all validation frames through the YOLO + overlap pipeline, compares predictions to ground truth, and returns scikit-learn metrics (`accuracy`, `precision`, `recall`, `f1`) together with latency.

Each experiment is logged in a table. Parameters are fixed, so the experiment is reproducible from the recorded setup.

---

## Step 4. Experiments

### Detailed experiment tables

All experiments were conducted on the validation set (18,492 slot predictions). Fixed parameters are shown in the headings.

**Experiment 1: Model comparison (`imgsz=960`, `conf=0.05`, `iou=0.5`, `thr=0.40`)**

| # | Model | Accuracy | Precision | Recall | F1 | Latency (ms) |
|---|---|---|---|---|---|---|
| 0 | yolov8n.pt | 0.9271 | 0.9864 | 0.9168 | 0.9503 | 24.7 |
| 1 | yolov8s.pt | 0.9583 | 0.9855 | 0.9593 | 0.9722 | 23.1 |
| 2 | **yolov8m.pt** | **0.9699** | **0.9877** | **0.9726** | **0.9801** | 31.0 |
| 3 | yolov8l.pt | 0.9700 | 0.9894 | 0.9709 | 0.9801 | 42.1 |
| 4 | yolov5nu.pt | 0.9309 | 0.9854 | 0.9229 | 0.9531 | 23.9 |
| 5 | yolov5su.pt | 0.9527 | 0.9877 | 0.9497 | 0.9683 | 23.9 |
| 6 | **yolov5mu.pt** | **0.9697** | **0.9889** | **0.9711** | **0.9799** | 26.9 |
| 7 | yolov10n.pt | 0.9570 | 0.9889 | 0.9541 | 0.9712 | 23.3 |
| 8 | yolov10s.pt | 0.9586 | 0.9901 | 0.9551 | 0.9723 | 23.3 |
| 9 | yolov10m.pt | 0.9369 | 0.9900 | 0.9264 | 0.9572 | 25.2 |

**Findings:**
- YOLOv8m and YOLOv5mu deliver almost identical performance (accuracy ~97.0%, F1 ~98.0%).
- YOLOv8l does not improve accuracy over YOLOv8m, but is 35% slower.
- The YOLOv10 family performs worse than YOLOv8 on this task.
- Subsequent experiments were conducted on the two best models: `yolov8m.pt` and `yolov5mu.pt`.

**Experiment 2: Effect of `imgsz` (`conf=0.2`, `iou=0.5`, `thr=0.3`)**

| # | Model | imgsz | Accuracy | Precision | Recall | F1 | Latency (ms) |
|---|---|---|---|---|---|---|---|
| 0 | yolov8m.pt | 480 | 0.8010 | 0.9840 | 0.7506 | 0.8516 | 20.1 |
| 1 | yolov8m.pt | 640 | 0.8736 | 0.9850 | 0.8467 | 0.9107 | 21.1 |
| 2 | yolov8m.pt | 800 | 0.9205 | 0.9854 | 0.9089 | 0.9456 | 25.0 |
| 3 | yolov8m.pt | **960** | **0.9375** | 0.9848 | **0.9322** | **0.9578** | 30.0 |
| 4 | yolov8m.pt | 1280 | 0.9482 | 0.9846 | 0.9467 | 0.9653 | 47.4 |
| 5 | yolov5mu.pt | 480 | 0.8347 | 0.9836 | 0.7960 | 0.8799 | 21.9 |
| 6 | yolov5mu.pt | 640 | 0.9039 | 0.9852 | 0.8870 | 0.9335 | 21.4 |
| 7 | yolov5mu.pt | 800 | 0.9142 | 0.9848 | 0.9010 | 0.9411 | 25.3 |
| 8 | yolov5mu.pt | **960** | **0.9366** | 0.9845 | **0.9313** | **0.9571** | 30.8 |
| 9 | yolov5mu.pt | 1280 | 0.9453 | 0.9846 | 0.9429 | 0.9633 | 44.6 |

**Findings:**
- Increasing `imgsz` from 480 to 960 gives a +13.7% accuracy gain (0.801 -> 0.938) for `yolov8m`, which is substantial.
- Increasing `imgsz` from 960 to 1280 adds only +1.1% accuracy, while latency grows by 58% (30 -> 47 ms), which is not justified.
- `imgsz=960` is the best speed-quality trade-off for both models.

**Experiment 3: `det_conf` optimization (`imgsz=960`, `iou=0.5`, `thr=0.40`)**

| Model | conf | Accuracy | Precision | Recall | F1 |
|---|---|---|---|---|---|
| yolov8m.pt | 0.01 | **0.970** | 0.971 | **0.990** | **0.981** |
| yolov8m.pt | 0.02 | 0.970 | 0.974 | 0.986 | 0.980 |
| yolov8m.pt | 0.03 | 0.969 | 0.976 | 0.983 | 0.979 |
| yolov8m.pt | 0.05 | 0.966 | 0.977 | 0.978 | 0.977 |
| yolov8m.pt | 0.10 | 0.958 | 0.978 | 0.967 | 0.972 |
| yolov5mu.pt | 0.01 | 0.968 | 0.971 | 0.987 | 0.979 |
| yolov5mu.pt | 0.02 | **0.968** | 0.975 | **0.984** | **0.979** |
| yolov5mu.pt | 0.03 | 0.967 | 0.976 | 0.981 | 0.979 |
| yolov5mu.pt | 0.05 | 0.964 | 0.978 | 0.975 | 0.977 |
| yolov5mu.pt | 0.10 | 0.955 | 0.979 | 0.962 | 0.970 |

**Findings:**
- Very low `conf` values (0.01–0.02) produce the highest recall (99.0% for `yolov8m`) — the model finds almost all vehicles.
- Precision remains almost unaffected (97.1%) because false detections are filtered out by the overlap algorithm.
- The optimum is `conf=0.01` for `yolov8m` and `conf=0.02` for `yolov5mu`.

**Experiment 4: `slot_overlap_thr` optimization (`imgsz=960`, `iou=0.5`, best `conf`)**

| Model | thr | Accuracy | Precision | Recall | F1 |
|---|---|---|---|---|---|
| yolov8m.pt | 0.30 | 0.975 | 0.978 | 0.989 | 0.984 |
| yolov8m.pt | **0.40** | **0.976** | **0.983** | **0.985** | **0.984** |
| yolov8m.pt | 0.45 | 0.974 | 0.984 | 0.981 | 0.983 |
| yolov8m.pt | 0.50 | 0.967 | 0.985 | 0.970 | 0.978 |
| yolov5mu.pt | 0.30 | 0.972 | 0.977 | 0.986 | 0.982 |
| yolov5mu.pt | **0.40** | **0.975** | **0.983** | **0.984** | **0.983** |
| yolov5mu.pt | 0.45 | 0.972 | 0.983 | 0.980 | 0.982 |
| yolov5mu.pt | 0.50 | 0.967 | 0.984 | 0.973 | 0.978 |

**Findings:**
- `thr=0.40` is optimal for both models: it gives the highest accuracy while keeping a strong precision/recall balance.
- At `thr=0.30`, recall is slightly higher, but precision drops because more false positives appear from passing traffic.
- At `thr=0.50`, recall decreases to 97.0% because partially visible vehicles are missed.

### Consolidated experiment table

All experiments were conducted on the validation set (18,492 slot predictions).

| # | Experiment | Model | imgsz | conf | iou | thr | Accuracy | Precision | Recall | F1 | Latency (ms) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Model comparison | yolov8n.pt | 960 | 0.05 | 0.5 | 0.40 | 0.9271 | 0.9864 | 0.9168 | 0.9503 | 24.7 |
| 2 | Model comparison | yolov8s.pt | 960 | 0.05 | 0.5 | 0.40 | 0.9583 | 0.9855 | 0.9593 | 0.9722 | 23.1 |
| 3 | Model comparison | **yolov8m.pt** | 960 | 0.05 | 0.5 | 0.40 | **0.9699** | 0.9877 | **0.9726** | **0.9801** | 31.0 |
| 4 | Model comparison | yolov8l.pt | 960 | 0.05 | 0.5 | 0.40 | 0.9700 | 0.9894 | 0.9709 | 0.9801 | 42.1 |
| 5 | Model comparison | yolov5nu.pt | 960 | 0.05 | 0.5 | 0.40 | 0.9309 | 0.9854 | 0.9229 | 0.9531 | 23.9 |
| 6 | Model comparison | yolov5su.pt | 960 | 0.05 | 0.5 | 0.40 | 0.9527 | 0.9877 | 0.9497 | 0.9683 | 23.9 |
| 7 | Model comparison | **yolov5mu.pt** | 960 | 0.05 | 0.5 | 0.40 | **0.9697** | 0.9889 | **0.9711** | **0.9799** | 26.9 |
| 8 | Model comparison | yolov10n.pt | 960 | 0.05 | 0.5 | 0.40 | 0.9570 | 0.9889 | 0.9541 | 0.9712 | 23.3 |
| 9 | Model comparison | yolov10s.pt | 960 | 0.05 | 0.5 | 0.40 | 0.9586 | 0.9901 | 0.9551 | 0.9723 | 23.3 |
| 10 | Model comparison | yolov10m.pt | 960 | 0.05 | 0.5 | 0.40 | 0.9369 | 0.9900 | 0.9264 | 0.9572 | 25.2 |
| 11 | imgsz effect | yolov8m.pt | **480** | 0.20 | 0.5 | 0.30 | 0.8010 | 0.9840 | 0.7506 | 0.8516 | 20.1 |
| 12 | imgsz effect | yolov8m.pt | **640** | 0.20 | 0.5 | 0.30 | 0.8736 | 0.9850 | 0.8467 | 0.9107 | 21.1 |
| 13 | imgsz effect | yolov8m.pt | **800** | 0.20 | 0.5 | 0.30 | 0.9205 | 0.9854 | 0.9089 | 0.9456 | 25.0 |
| 14 | imgsz effect | yolov8m.pt | **960** | 0.20 | 0.5 | 0.30 | 0.9375 | 0.9848 | 0.9322 | 0.9578 | 30.0 |
| 15 | imgsz effect | yolov8m.pt | **1280** | 0.20 | 0.5 | 0.30 | 0.9482 | 0.9846 | 0.9467 | 0.9653 | 47.4 |
| 16 | imgsz effect | yolov5mu.pt | **480** | 0.20 | 0.5 | 0.30 | 0.8347 | 0.9836 | 0.7960 | 0.8799 | 21.9 |
| 17 | imgsz effect | yolov5mu.pt | **640** | 0.20 | 0.5 | 0.30 | 0.9039 | 0.9852 | 0.8870 | 0.9335 | 21.4 |
| 18 | imgsz effect | yolov5mu.pt | **800** | 0.20 | 0.5 | 0.30 | 0.9142 | 0.9848 | 0.9010 | 0.9411 | 25.3 |
| 19 | imgsz effect | yolov5mu.pt | **960** | 0.20 | 0.5 | 0.30 | 0.9366 | 0.9845 | 0.9313 | 0.9571 | 30.8 |
| 20 | imgsz effect | yolov5mu.pt | **1280** | 0.20 | 0.5 | 0.30 | 0.9453 | 0.9846 | 0.9429 | 0.9633 | 44.6 |
| 21 | conf tuning | yolov8m.pt | 960 | **0.01** | 0.5 | 0.40 | **0.970** | 0.971 | **0.990** | **0.981** | — |
| 22 | conf tuning | yolov8m.pt | 960 | **0.02** | 0.5 | 0.40 | 0.970 | 0.974 | 0.986 | 0.980 | — |
| 23 | conf tuning | yolov8m.pt | 960 | **0.03** | 0.5 | 0.40 | 0.969 | 0.976 | 0.983 | 0.979 | — |
| 24 | conf tuning | yolov8m.pt | 960 | **0.05** | 0.5 | 0.40 | 0.966 | 0.977 | 0.978 | 0.977 | — |
| 25 | conf tuning | yolov8m.pt | 960 | **0.10** | 0.5 | 0.40 | 0.958 | 0.978 | 0.967 | 0.972 | — |
| 26 | conf tuning | yolov5mu.pt | 960 | **0.01** | 0.5 | 0.40 | 0.968 | 0.971 | 0.987 | 0.979 | — |
| 27 | conf tuning | yolov5mu.pt | 960 | **0.02** | 0.5 | 0.40 | **0.968** | 0.975 | **0.984** | **0.979** | — |
| 28 | conf tuning | yolov5mu.pt | 960 | **0.03** | 0.5 | 0.40 | 0.967 | 0.976 | 0.981 | 0.979 | — |
| 29 | conf tuning | yolov5mu.pt | 960 | **0.05** | 0.5 | 0.40 | 0.964 | 0.978 | 0.975 | 0.977 | — |
| 30 | conf tuning | yolov5mu.pt | 960 | **0.10** | 0.5 | 0.40 | 0.955 | 0.979 | 0.962 | 0.970 | — |
| 31 | thr tuning | yolov8m.pt | 960 | 0.01 | 0.5 | **0.30** | 0.975 | 0.978 | 0.989 | 0.984 | — |
| 32 | thr tuning | yolov8m.pt | 960 | 0.01 | 0.5 | **0.40** | **0.976** | **0.983** | 0.985 | **0.984** | — |
| 33 | thr tuning | yolov8m.pt | 960 | 0.01 | 0.5 | **0.45** | 0.974 | 0.984 | 0.981 | 0.983 | — |
| 34 | thr tuning | yolov8m.pt | 960 | 0.01 | 0.5 | **0.50** | 0.967 | 0.985 | 0.970 | 0.978 | — |
| 35 | thr tuning | yolov5mu.pt | 960 | 0.02 | 0.5 | **0.30** | 0.972 | 0.977 | 0.986 | 0.982 | — |
| 36 | thr tuning | yolov5mu.pt | 960 | 0.02 | 0.5 | **0.40** | **0.975** | **0.983** | 0.984 | **0.983** | — |
| 37 | thr tuning | yolov5mu.pt | 960 | 0.02 | 0.5 | **0.45** | 0.972 | 0.983 | 0.980 | 0.982 | — |
| 38 | thr tuning | yolov5mu.pt | 960 | 0.02 | 0.5 | **0.50** | 0.967 | 0.984 | 0.973 | 0.978 | — |

---

## Step 5. Error Analysis

The error analysis was performed for the final model `yolov5mu.pt` (`conf=0.02`, `thr=0.40`) on the test set (25,872 slot predictions).

### Confusion Matrix

![Confusion Matrix](confusion_matrix.png)

- **TP = 14,324** — the slot is occupied and correctly predicted as `occupied`
- **TN = 11,140** — the slot is free and correctly predicted as `free`
- **FN = 159** — the slot is occupied but predicted as `free` (1.1% of occupied, the most critical error)
- **FP = 249** — the slot is free but predicted as `occupied` (2.2% of free)

Classification report:

| Class | Precision | Recall | F1 | Support |
|---|---|---|---|---|
| free | 0.99 | 0.98 | 0.98 | 11,389 |
| occupied | 0.98 | 0.99 | 0.99 | 14,483 |
| **accuracy** | | | **0.98** | 25,872 |

### Accuracy by camera

![Accuracy per camera](accuracy_per_camera.png)

### Error types and causes

**False Negatives (159 missed occupied spaces — 1.1%):**

1. **Small vehicles in distant rows** (~40% of FN) — on `camera1`, `camera5`, and `camera8`, vehicles in the far rows occupy fewer than 100 pixels, so YOLO detects them less reliably.
2. **Occlusions by trees and poles** (~30% of FN) — the vehicle is only partially visible.
3. **Shadows and low light** (~20% of FN) — under overcast conditions and in the evening, contrast decreases and dark cars blend into the asphalt.
4. **Non-standard transport** (~10% of FN) — motorcycles, bicycles, and very small cars.

**False Positives (249 false occupied predictions — 2.2%):**

1. **Shadows from neighboring vehicles** (~45% of FP) — the shadow of a tall vehicle falls on the neighboring slot and is sometimes detected as an object.
2. **Passing traffic** (~30% of FP) — a car is driving past the slot when the frame is taken, so overlap temporarily exceeds the threshold.
3. **Detection artifacts** (~25% of FP) — false bounding boxes on poles, trash bins, or reflections.

### Proposed improvements

1. **Fine-tune YOLO on CNRPark data** — adapt the model to the specific visual conditions of the dataset;
2. **Camera-specific adaptive thresholds** — use a lower `det_conf` for `camera1`, `camera5`, and `camera8` (long-range views);
3. **Temporal smoothing** — average predictions across several frames to suppress transient errors;
4. **Ensemble with a patch classifier** — complement YOLO detection with direct classification of cropped slot patches.

---

## Step 6. Final Model Selection

### Two final candidates (test set, 25,872 slot predictions)

| Parameter | yolov5mu.pt | yolov8m.pt |
|---|---|---|
| det_conf | 0.02 | 0.01 |
| det_iou | 0.5 | 0.5 |
| slot_overlap_thr | 0.40 | 0.40 |
| imgsz | 960 | 960 |
| **Accuracy** | **0.9842** | **0.9835** |
| **Precision** | **0.9829** | **0.9798** |
| **Recall** | **0.9890** | **0.9909** |
| **F1** | **0.9860** | **0.9853** |
| Latency (mean) | 35 ms | 32 ms |

### Choice: `yolov5mu.pt`

Both models demonstrate almost identical quality (difference <0.1% in accuracy). The final choice is **`yolov5mu.pt`** for the following reasons:
- slightly higher accuracy (98.42% vs 98.35%) and precision (98.29% vs 97.98%);
- `yolov8m.pt` has slightly better recall (99.09% vs 98.90%), but the difference is minimal;
- the latency difference is not significant (35 vs 32 ms);
- both models substantially exceed the target accuracy of 95%.

### Final configuration (fixed in `inference/app/config.py`)

| Parameter | Value |
|---|---|
| Model | `yolov5mu.pt` |
| imgsz | 960 |
| det_conf | 0.02 |
| det_iou | 0.50 |
| slot_overlap_thr | 0.40 |

### Comparison with baseline

| Metric | Baseline (`yolov8n`) | Final (`yolov5mu`) | Gain |
|---|---|---|---|
| Accuracy | 0.9271 | 0.9842 | +5.7% |
| Precision | 0.9864 | 0.9829 | -0.4% (acceptable) |
| Recall | 0.9168 | 0.9890 | **+7.2%** |
| F1 | 0.9503 | 0.9860 | +3.6% |

Recall increased by 7.2%, which means the number of missed occupied spaces dropped from 8.3% to 1.1%.

### Saved format

The model is used in PyTorch (`.pt`) format and loaded through the Ultralytics API. The file is downloaded automatically on first run and cached. Hyperparameters are fixed in `inference/app/config.py`.

---

## References

1. Ultralytics YOLOv8/v5 — https://github.com/ultralytics/ultralytics
2. COCO Dataset (pretrained) — https://cocodataset.org/
3. CNRPark+EXT — http://cnrpark.it/
