# Laboratory Report No. 2
## “Architecture Refinement Based on Validation Strategy, Reproducibility, and Scalability”

**Student:** _[redacted]_
**Group:** _[redacted]_

---

## Step 1. Validation Strategy and Reproducibility

### Validation strategy

The parking occupancy task has an important property: data from the same camera are strongly correlated with each other because they share the same viewpoint, similar lighting conditions, and the same physical parking spaces. If the same slot from one camera appears in both the training and test sets, even at different timestamps, the quality estimate becomes overly optimistic.

**Chosen strategy: temporal split by days.**

| Split | Data | Rationale |
|---|---|---|
| Train | First 70% of days from CNR-EXT (15–16 days) | Training under diverse conditions |
| Validation | Next 15% of days (3–4 days) | Hyperparameter tuning (`overlap`, `conf`, `iou`) |
| Test | Last 15% of days (3–4 days) | Final evaluation on unseen future data |

Reasons for using a temporal split:
- **No leakage**: the model never sees frames from test days during training or validation;
- **Realism**: in production the model will work on future data that were not seen earlier;
- **Weather coverage**: each day corresponds to one weather condition, so splitting by days naturally tests generalization across weather.

**Important property of the approach:** a pretrained YOLOv8 model is used without fine-tuning. The main tunable parameters are thresholds (`slot_overlap_thr`, `det_conf`, `det_iou`). Therefore, “training” is reduced to threshold selection on train/validation, while final assessment is performed on the test set.

### Reproducibility

To ensure reproducibility, the following components are versioned:

| Component | Versioning method |
|---|---|
| **Code** | Git repository with release tags |
| **Data** | Fixed CNRPark+EXT dataset (public and immutable). Camera configurations (CSV) are stored in the repository |
| **Model** | Fixed version: `ultralytics==8.3.86`, model `yolov8m.pt` (downloaded automatically, checksum fixed) |
| **Dependencies** | `requirements.txt` with pinned versions, Dockerfile with a fixed base image |
| **Hyperparameters** | Fixed in `inference/app/config.py`: `DET_CONF=0.20`, `DET_IOU=0.5`, `SLOT_OVERLAP_THR=0.20`, `IMGSZ=960` |
| **Environment** | Docker ensures identical deployment behavior |
| **Experiments** | `notebooks/experiments.ipynb` with fixed seeds and parameters |

To reproduce the full pipeline, it is sufficient to run:

```bash
git clone <repo>
docker-compose up --build
```

---

## Step 2. Data Leakage Analysis

| Risk | Description | Probability | Mitigation |
|---|---|---|---|
| **Spatial leakage** | The same slot from one camera appears in both train and test (different frames from the same day) | High with random split | Strict split by day: all frames from one day remain in one split |
| **Temporal correlation** | Adjacent frames (5–15 min apart) are nearly identical | High | Minimum split granularity is one whole day |
| **Camera overlap** | One physical space is visible from multiple cameras | Medium | YOLO is pretrained and not fine-tuned on parking data. Overlap only affects threshold tuning, and common thresholds are used for all cameras |
| **Label leakage through patches** | A patch from a test frame is accidentally used during training | Low | Ground truth is formed from dataset folder structure (`free` / `busy`) and is not used to train YOLO |
| **Leakage through preprocessing** | Normalization computed on all data including test | Not applicable | YOLO uses its own preprocessing independent of the project dataset |

For this task, the main risks are spatial and temporal correlation when splitting by individual frames. A temporal split by day completely removes these risks. Since YOLO is not fine-tuned, leakage through detector training data is not possible.

---

## Step 3. Scalability

### Load estimation

Scenario: a medium-sized shopping mall parking lot with 500 spaces and 20 cameras.

| Parameter | Value | Rationale |
|---|---|---|
| Processing frequency | 1 frame per camera every 5 sec | Vehicles do not park instantly; this frequency is sufficient |
| RPS (inference) | 20 cameras / 5 sec = **4 RPS** | Each request corresponds to one camera |
| Peak RPS | Up to 10 RPS | Simultaneous UI requests + simulation |
| Average inference latency | 30 (benchmark) - 300 (cold inference) ms on GPU, 1–3 sec on CPU | Measured on YOLOv8m with `imgsz=960` |
| Acceptable end-to-end latency | < 5 sec | Data are updated in the background |
| Request size | ~200–500 KB (JPEG) | 1000x750 JPEG, quality 85 |
| Response size | ~300–600 KB (JSON + annotated base64 image) | Includes annotated image |

### Scaling strategy

**Horizontal scaling of the inference service** — the inference service is stateless, so `N` replicas can be launched behind a load balancer (nginx / traefik). In Docker Compose this can be expressed as `deploy: replicas: 3`. The backend distributes requests round-robin.

**Asynchronous inference for >50 cameras** — instead of synchronous HTTP, the backend pushes tasks into a queue (Redis Queue / Celery). Inference workers consume tasks and write back results. Advantages: decoupling, retry on failure, and camera prioritization.

**Caching** — if the parking scene has not changed, repeated processing is unnecessary. A simple change-detection stage (pixel difference) can be executed on the backend before sending the frame to inference.

**External state storage** — the current in-memory state does not survive restarts. When scaling the backend, metrics should be moved to Redis or TimescaleDB.

---

## Step 4. Architecture Refinement

Based on the decisions made in Steps 1–3, the architecture was refined as follows.

### Added components

1. **Structured logging** — all backend and inference requests are logged with timestamp, `camera_label`, latency, and status in JSON format.
2. **Health checks** — `/health` endpoints in both services plus Docker health checks to determine readiness.
3. **Prometheus metrics** — `/metrics` endpoint on the backend with `request_count`, `request_latency_seconds`, `active_requests`, and `inference_errors_total`.
4. **Temporal split pipeline** — day-based splitting implemented in the experiment notebook.

### Updated diagram

```text
+----------------------------------------------------------------------+
|                      Docker Compose Network                           |
|                                                                       |
|  +----------------+                +----------------------------+     |
|  |   Frontend     |   HTTP REST   |        Backend              |     |
|  |   (Next.js)    |<=============>|        (FastAPI)            |     |
|  |   :3000        |   + SSE       |        :8001                |     |
|  |                |               |                             |     |
|  | Global SSE     |               |  + Prometheus /prometheus   |     |
|  | frameCache     |               |  + Structured logging       |     |
|  | points[]       |               |  + GET /system_metrics      |     |
|  |                |               |  + GET /health              |     |
|  | 4 tabs:        |               |                             |     |
|  |  Interactive   |               |  core.py                    |     |
|  |  Simulation    |               |   warmup ping before tick   |     |
|  |  Metrics       |               |   singleton HTTP client     |     |
|  |  Monitoring    |               |   random.shuffle cameras    |     |
|  +----------------+               +--------------+--------------+     |
|                                                  |                    |
|                                        HTTP POST | /infer             |
|                                                  v                    |
|                                   +----------------------------+      |
|                                   |   Inference Service         |      |
|                                   |   (FastAPI + YOLO)          |      |
|                                   |   :8000                     |      |
|                                   |                             |      |
|                                   |  + GET /health              |      |
|                                   |  + startup warmup           |      |
|                                   |  + model cache (singleton)  |      |
|                                   |  + latency in debug JSON    |      |
|                                   +-----------------------------+      |
|                                                                       |
|  +------------------+          +-------------------+                  |
|  | configs/ (CSV)   |  read   | backend startup   |                  |
|  | 9 files, Git     |-------->| versioned         |                  |
|  +------------------+         +-------------------+                  |
|  +------------------+          +-------------------+                 |
|  | data/day1/       |  read   | simulation_loop   |                 |
|  | fixed dataset    |-------->| temporal split    |                 |
|  +------------------+         +-------------------+                 |
+-----------------------------------------------------------------------+
```

### Stack changes

| Component | Before (Lab 1) | After | Reason |
|---|---|---|---|
| Logging | `print()` | Python `logging` (JSON) | Structured logs for analysis |
| Metrics | None | `prometheus-fastapi-instrumentator` | Monitoring standard |
| Health checks | Simple `/health` | `/health` + Docker healthcheck | Automatic readiness detection |

---

## References

1. CNRPark+EXT Dataset splits — http://cnrpark.it/
2. Prometheus — https://prometheus.io/
3. prometheus-fastapi-instrumentator — https://github.com/trallnag/prometheus-fastapi-instrumentator
