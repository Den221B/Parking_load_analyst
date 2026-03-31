# Parking Load Analyst

A computer vision system for parking occupancy analysis.

The project determines whether parking spaces are occupied using images from surveillance cameras: it detects vehicles with YOLOv5mu, computes overlap with predefined parking slots, aggregates metrics, visualizes results, and generates reports.

**Test set accuracy: 98.42%** (Precision 98.29%, Recall 98.90%, F1 98.60%)

---

## Project Structure

```text
Parking_project_fs/
├── backend/                # Backend service (FastAPI, :8001)
│   ├── app/
│   │   ├── main.py         # REST API, Prometheus, SSE
│   │   ├── core.py         # Simulation loop, call_inference, SSE publish
│   │   ├── state.py        # In-memory state: metrics, configs, sys_metrics
│   │   ├── config_io.py    # Camera CSV configuration loading
│   │   └── report.py       # PDF report generation (ReportLab + matplotlib)
│   ├── configs/            # Parking slot CSV configurations (9 cameras, 320 slots)
│   ├── Dockerfile
│   └── requirements.txt
│
├── inference/              # Inference service (FastAPI + YOLO, :8000)
│   ├── app/
│   │   ├── main.py         # API: POST /infer, GET /health, startup warmup
│   │   ├── infer.py        # YOLO detection + overlap + annotation
│   │   ├── geometry.py     # Math utilities: rescale, overlap_frac_slot
│   │   └── config.py       # Thresholds: model, conf, iou, thr, imgsz
│   ├── Dockerfile
│   └── requirements.txt
│
├── frontend/               # Web UI (Next.js 14 + React + TypeScript, :3000)
│   ├── app/
│   │   └── page.tsx        # Root component, global SSE, 4 tabs
│   └── src/
│       ├── components/
│       │   ├── InteractivePanel.tsx   # Image upload → processing → result
│       │   ├── SimulationPanel.tsx    # Start/Stop simulation, live image
│       │   ├── MetricsPanel.tsx       # Occupancy charts, PDF report
│       │   ├── MonitoringPanel.tsx    # System metrics: latency, errors, uptime
│       │   ├── TopTabs.tsx            # Tab switcher
│       │   └── CameraSelector.tsx     # Camera selector
│       └── lib/
│           ├── api.ts       # HTTP wrappers (fetch)
│           └── types.ts     # TypeScript types
│
├── data/day1/              # Simulation data (frames grouped by camera)
├── notebooks/
│   └── experiments.ipynb   # Experiments: model and threshold tuning (Lab 3)
├── docs/                   # Laboratory reports
│   ├── lab1_report.md
│   ├── lab2_report.md
│   ├── lab3_report.md
│   ├── lab4_report.md
│   ├── confusion_matrix.png
│   └── accuracy_per_camera.png
├── docker-compose.yml
└── README.md
```

---

## Architecture

The system consists of three microservices orchestrated with Docker Compose:

```text
Frontend (:3000)  ←— HTTP REST + SSE —→  Backend (:8001)  ←— POST /infer —→  Inference (:8000)
   Next.js                                  FastAPI                             FastAPI + YOLOv5mu
   React + Recharts                         Orchestration                        Detection + Geometry
   4 tabs                                   State, SSE, PDF                      Annotation
```

### Processing Logic

1. A camera image is sent to the Backend.
2. The Backend forwards the image together with the slot configuration JSON to the Inference service.
3. The Inference service uses YOLO to detect vehicles (COCO classes: `car`, `motorcycle`, `bus`, `truck`).
4. For each parking slot, the system computes:

   `overlap = Area(slot ∩ vehicle) / Area(slot)`

   If `overlap ≥ 0.40`, the slot is marked as `occupied`.
5. The result (metrics + annotated image) is returned to the Backend and then to the Frontend.

The neural network is used only for vehicle detection. Slot occupancy is determined algorithmically, which allows the system to adapt to new parking layouts without retraining the model; only the CSV slot configuration needs to be updated.

---

## Final Model and Parameters

| Parameter | Value |
|---|---|
| Model | YOLOv5mu (pretrained on COCO) |
| imgsz | 960 |
| det_conf | 0.02 |
| det_iou (NMS) | 0.50 |
| slot_overlap_thr | 0.40 |

### Test Set Metrics (25,872 slot predictions)

| Metric | Value |
|---|---|
| Accuracy | 0.9842 |
| Precision | 0.9829 |
| Recall | 0.9890 |
| F1 | 0.9860 |

The parameters were selected through a series of 38 experiments covering 10 models, 5 `imgsz` values, and threshold tuning. See `docs/lab3_report.md` and `notebooks/experiments.ipynb` for details.

---

## Getting Started

### Requirements

- Docker and Docker Compose
- NVIDIA GPU + NVIDIA Container Toolkit (optional; the model can also run on CPU)

### Quick Start

```bash
docker-compose up --build
```

After startup, the following services are available:

| Service | URL |
|---|---|
| Web UI | http://localhost:3000 |
| Backend API (Swagger) | http://localhost:8001/docs |
| Inference API (Swagger) | http://localhost:8000/docs |
| Prometheus metrics | http://localhost:8001/prometheus |
| System metrics (JSON) | http://localhost:8001/system_metrics |
| Backend health check | http://localhost:8001/health |
| Inference health check | http://localhost:8000/health |

---

## API Examples

```bash
# List available cameras
curl http://localhost:8001/cameras

# Process a single image
curl -X POST http://localhost:8001/process_image \
  -F "camera_label=camera5" \
  -F "image=@path/to/image.jpg"

# Start simulation (processes data/day1/ for all cameras)
curl -X POST http://localhost:8001/simulation/start \
  -F "interval_sec=5.0"

# Stop simulation
curl -X POST http://localhost:8001/simulation/stop

# Download PDF report
curl -o report.pdf "http://localhost:8001/report/pdf?camera_label=all&source=simulation"

# Get business metrics (occupancy by camera)
curl http://localhost:8001/metrics

# Get system metrics (latency, errors, uptime)
curl http://localhost:8001/system_metrics
```

---

## UI Overview

Open `http://localhost:3000` to access the interface. It contains four tabs:

- **Interactive** — upload an image, choose a camera, and run inference. The result includes metric cards (`total`, `occupied`, `free`, `% occupancy`), an annotated image, and a `per_slot` table.
- **Simulation** — click **Start** to process frames from `data/day1/` sequentially for all 9 cameras with a 5-second interval. Live images and metrics are updated through SSE. Cameras can be switched via the selector.
- **Metrics** — occupancy charts per camera and aggregated for the whole parking lot (Recharts), plus PDF report configuration and download.
- **Monitoring** — system dashboard with auto-refresh: uptime, total requests, errors, average/p95 latency, latency-over-time chart, bucketed distribution, and per-camera request breakdown.

---

## Monitoring

### Structured Logging

Each request is logged in JSON format with fields such as timestamp, `camera_label`, `latency_ms`, status, and number of detections.

### Prometheus

The `/prometheus` endpoint exports standard FastAPI metrics (`http_requests_total`, `http_request_duration_seconds`, `http_requests_in_progress`) via `prometheus-fastapi-instrumentator`.

### System Metrics

The `/system_metrics` endpoint returns aggregated values such as `total_requests`, `total_errors`, `uptime_sec`, `avg_latency_ms`, `p95_latency_ms`, and a per-camera breakdown. These values are used by the **Monitoring** tab in the UI.

### Health Checks

Both Backend and Inference expose `/health` endpoints. Docker health checks restart containers after three consecutive failed probes.

---

## Data and Configuration

**Dataset:** CNRPark+EXT (`cnrpark.it`) — 9 cameras, 164 physical parking spaces, approximately 150,000 labeled patches, recorded from November 2015 to February 2016 under multiple weather conditions (`SUNNY`, `OVERCAST`, `RAINY`).

**Camera configurations** (`backend/configs/camera1.csv` ... `camera9.csv`) contain parking slot coordinates in the format:

`SlotId,X,Y,W,H`

Coordinates are specified in pixels for the original `2592×1944` resolution. In total, the project uses 320 slots across 9 cameras.

**Simulation data** (`data/day1/`) contains one observation day organized by camera, where each subfolder stores a sequence of JPEG frames.

---

## Documentation

Laboratory reports:

- `docs/lab1_report.md` — Problem statement and high-level design
- `docs/lab2_report.md` — Validation, reproducibility, and scalability
- `docs/lab3_report.md` — Modeling, experiments, and error analysis
- `docs/lab4_report.md` — Integration, inference, monitoring, and containerization

Experiment notebook:

- `notebooks/experiments.ipynb`

---

## References

1. Amato, G. et al. *Deep learning for decentralized parking lot occupancy detection.* Expert Systems with Applications, 72, 327–334, 2017.
2. CNRPark+EXT Dataset — `http://cnrpark.it/`
3. Ultralytics YOLO — `https://github.com/ultralytics/ultralytics`
4. FastAPI — `https://fastapi.tiangolo.com/`
5. Next.js — `https://nextjs.org/`
