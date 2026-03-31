# Laboratory Report No. 1
## “Problem Definition and High-Level Design”

**Student:** _[redacted]_
**Group:** _[redacted]_

---

## Step 1. Topic Selection

**Topic:** Computer Vision-Based Parking Occupancy Analysis System (Parking Load Analyst).

The system is designed to automatically determine parking space occupancy using images from surveillance cameras. It is based on the CNRPark+EXT dataset ([cnrpark.it](http://cnrpark.it/)), collected at the CNR research campus in Pisa, Italy: 9 cameras, 164 parking spaces, approximately 150,000 labeled patches, and recordings under different lighting and weather conditions.

---

## Step 2. Business Problem Formulation and Its ML Interpretation

### 1) What problem does the service solve?

Drivers spend a significant amount of time searching for a free parking space, especially in large parking areas near public institutions, shopping centers, and airports. Parking operators do not have up-to-date real-time occupancy information and therefore cannot manage traffic flows efficiently. Manual camera monitoring requires a human operator and is error-prone.

The service solves the problem of **automatically determining the number of free and occupied parking spaces** in real time based on video surveillance data.

### 2) Business metrics

| Metric | What it measures | How it is calculated | How model quality affects the business |
|---|---|---|---|
| Average parking search time | How many minutes a driver spends circling the parking lot before finding a free space | `T_search = T_parking - T_entry`. Without the system: 7–10 min (industry benchmark). With the system: the driver immediately sees available zones -> estimated reduction to 1–2 min | Every 1% FN rate (false “free”) means drivers are guided to occupied spaces -> search time increases. With our FN rate of 1.1%, about 1 out of 90 drivers receives incorrect navigation |
| Parking throughput | How many vehicles are served per day | `N_cars/day = Number_of_spaces × Turnover`. Turnover is the average number of parking sessions per space per day. Reducing search time by 5 minutes for 500 spaces with an average parking duration of 2 hours -> +4% turnover -> +20 cars/day | The more accurate the system (accuracy 98.4%), the faster drivers find spaces -> higher turnover -> higher revenue |
| Occupancy by zone and time | Distribution of occupancy% across cameras and hours | `Occupancy(cam, t) = occupied(cam, t) / total(cam) × 100%`. Hourly aggregation produces an occupancy heatmap: morning 30%, noon 95%, evening 60% | These data allow the operator to redirect traffic (for example, signs such as “Zone A — 5 free spaces”) and plan tariffs (dynamic pricing during peak hours). With an FP rate of 2.2%, the distortion of occupancy is about ±1 space per camera, which is acceptable |
| Parking revenue | Additional revenue from optimization | `ΔRevenue = ΔN_cars/day × Average_tariff`. With a tariff of 100 RUB/hour and an average stay of 2 hours: +20 cars/day × 200 RUB = **+4,000 RUB/day** (+120,000 RUB/month) | A model with 98.4% accuracy provides reliable data for decision-making. If accuracy drops to 90%, the error may reach ±5 spaces per camera -> operators lose trust in the system -> business effect is reduced |

### 3) Why is ML needed here? What is its function?

This task cannot be solved reliably by simple threshold-based or background-subtraction methods: parking spaces are partially occluded by trees, poles, shadows, and other vehicles; lighting conditions vary from bright sunlight to dusk and rain; and cameras are placed at different angles.

The **ML function** is vehicle detection in images (object detection). The neural network predicts vehicle bounding boxes, and then an algorithmic module matches them to pre-marked parking slot coordinates and determines the occupancy status of each slot.

This two-stage approach (detection + geometry) was chosen instead of direct patch classification because it:
- does not require retraining when the parking layout changes; updating the CSV configuration is sufficient;
- uses strong pretrained models (YOLO) trained on large datasets such as COCO;
- makes it possible to detect vehicles outside slots as well (double parking, passing traffic).

### 4) Input and output data

**Input data:**
- a camera image (JPEG, 2592x1944 or 1000x750);
- a camera configuration CSV with parking space coordinates (`SlotId, X, Y, W, H`) in the original image resolution.

**Output data:**
- the status of each parking space (`occupied` / `free`);
- aggregated metrics: `total`, `occupied`, `free`, `occupancy_percent`;
- an annotated image (green boxes = free, red boxes = occupied);
- per-slot metrics such as overlap score and detection confidence.

---

## Step 3. Quality Metrics Definition

### Business metrics

| Metric | Description | Target value |
|---|---|---|
| Occupancy detection accuracy | Share of correctly classified slots (`occupied` / `free`) | >= 95% |
| False “free” predictions (FN for occupied) | The slot is occupied, but the system reports it as free -> the driver goes to an occupied space | < 3% |
| Frame processing latency | Time from receiving an image to returning a result | < 2 sec (CPU), < 500 ms (GPU) |
| Service availability | System uptime | >= 99% |

**Relation between ML and business:** every percentage point of false “free” predictions corresponds to drivers being directed to occupied spaces. This is the most critical type of error. False “occupied” predictions are less critical: the driver simply does not see a free space, but does not waste time approaching a nonexistent one.

### ML metrics

| Metric | Description | Why it was chosen |
|---|---|---|
| **Accuracy** (slot-level) | Fraction of correct `occupied` / `free` predictions across all slots | Primary metric that directly matches the business objective |
| **Precision (occupied)** | Out of all predicted occupied slots, how many are truly occupied | Controls false positives for “occupied” |
| **Recall (occupied)** | Out of all truly occupied slots, how many are detected | Controls false “free” errors, which are the most critical |
| **F1-score** | Harmonic mean of precision and recall | Balances both types of errors |
| **mAP@0.5 (YOLO)** | Vehicle detection quality at the bounding-box level | Separately evaluates detector quality |

**Relation:** high recall for the `occupied` class directly minimizes false “free” predictions, which is the key business requirement. Slot-level accuracy is effectively the business accuracy.

---

## Step 4. Data Source and EDA

### Data source

Dataset: **CNRPark+EXT** ([cnrpark.it](http://cnrpark.it/))  
License: Open Data Commons ODbL v1.0  
Publication: Amato et al., *Deep learning for decentralized parking lot occupancy detection*, Expert Systems with Applications, 2017.

Dataset composition:

| Subset | Cameras | Period | Frames | Patches |
|---|---|---|---|---|
| CNRPark | 2 (A, B) | July 2015, 2 days | 242 | 12,584 |
| CNR-EXT | 9 (`camera1`–`camera9`) | November 2015 – February 2016, 23 days | 4,081 | 144,965 |

Data used in the project:
- **CNR-EXT_FULL_IMAGE_1000x750** — full frames from 9 cameras (downscaled from 2592x1944 to 1000x750);
- **CSV configurations** — parking-slot bounding boxes for each camera (coordinates in 2592x1944 pixels);
- **CNR-EXT-Patches-150x150** — cropped slot patches labeled as `free` / `busy` and used as ground truth.

### Exploratory Data Analysis (EDA)

**Camera-level data structure:**

| Camera | Slots | Characteristics |
|---|---|---|
| camera1 | 35 | Long range, one row, small vehicles |
| camera2 | 9 | Close-up view, few slots, high object resolution |
| camera3 | 21 | Medium range, partial occlusions by trees |
| camera4 | 37 | Two rows, different object scales |
| camera5 | 46 | Wide-angle view, small objects in distant rows |
| camera6 | 44 | Building shadows, difficult lighting |
| camera7 | 46 | Wide view, different angle |
| camera8 | 54 | Maximum coverage, high density |
| camera9 | 28 | Medium range, partial occlusions |
| **Total** | **320** | |

**Note:** 164 unique physical parking spaces are monitored by 9 cameras with overlapping fields of view. Across all cameras, this results in 320 slots in total, because some physical spaces are visible from more than one camera.

**Capture conditions:** weather (SUNNY, OVERCAST, RAINY), lighting (from bright daylight to dusk), season (November to February, short daylight hours), and occlusions (trees, poles, neighboring vehicles, shadows).

**Class balance:** at the patch level, the dataset is approximately balanced overall (~55% occupied, ~45% free), but the distribution varies by time of day: there are more free spaces in the morning and the parking lot is fuller during the day.

**Key observations:**
1. Object scale strongly depends on the camera: on `camera2`, a car occupies about 440x440 px, while on `camera1` it is around 240x240 px, and in the distant rows of `camera5` / `camera8` it is around 180x180 px.
2. The square slot bounding boxes from the original dataset do not precisely match vehicle contours, which introduces noise into the overlap metric.
3. RAINY conditions are the most difficult because of water drops on the lens, glare, and blur.

---

## Step 5. High-Level Architecture Design

### Context diagram

```text
                    +--------------+
                    |  Parking     |
                    |  Operator    |
                    +------+-------+
                           | View metrics,
                           | reports, live video
                           v
+----------+   Images      +-----------------------------+
| Cameras  | ------------> |                             |
| (video   |               |   Parking Load Analyst      |
| sources) |               |   (ML service)              |
+----------+               |                             |
                           +-------------+---------------+
                                         |
                          Parking status | (API / UI)
                                         v
                           +---------------------------+
                           | Drivers / Information     |
                           | Displays                  |
                           +---------------------------+
```

**Actors:**
- **Surveillance cameras** — image source (in the current implementation: file upload or folder-based simulation);
- **Parking operator / hardware** — views metrics, starts the simulation, downloads reports through the web interface;
- **Drivers / information displays** — consumers of free-space information through the API.

**Data flows:**
1. Camera -> Backend (image upload) -> Inference Service (detection) -> Backend (occupancy calculation) -> Frontend (visualization);
2. Backend -> PDF report generation on demand;
3. Backend -> SSE stream -> Frontend for real-time updates during the simulation.

---

## Step 6. Modules and Interaction Protocols

### Module diagram

```text
+----------------------------------------------------------------------+
|                      Docker Compose Network                           |
|                                                                       |
|  +----------------+                +----------------------------+     |
|  |   Frontend     |   HTTP REST   |        Backend              |     |
|  |   (Next.js)    |<=============>|        (FastAPI)            |     |
|  |   :3000        |   + SSE       |        :8001                |     |
|  |                |               |                             |     |
|  | page.tsx       |               |  main.py                    |     |
|  |  SSE listener  |               |   POST /process_image       |     |
|  |  frameCache    |               |   POST /simulation/start    |     |
|  |  points[]      |               |   GET  /events (SSE)        |     |
|  |                |               |   GET  /metrics             |     |
|  | Components:    |               |   GET  /system_metrics      |     |
|  |  Interactive   |               |   GET  /report/pdf          |     |
|  |  Simulation    |               |   GET  /prometheus          |     |
|  |  Metrics       |               |                             |     |
|  |  Monitoring    |               |  core.py                    |     |
|  +----------------+               |   simulation_loop()         |     |
|                                   |   call_inference()          |     |
|                                   |   publish_event() -> SSE    |     |
|                                   |                             |     |
|                                   |  state.py                   |     |
|                                   |   camera_configs, metrics   |     |
|                                   |   sys_metrics, frameCache   |     |
|                                   |                             |     |
|                                   |  config_io.py               |     |
|                                   |   load CSV -> slots_payload |     |
|                                   |                             |     |
|                                   |  report.py                  |     |
|                                   |   build_pdf_report()        |     |
|                                   +--------------+--------------+     |
|                                                  |                    |
|                                        HTTP POST | /infer             |
|                                       (multipart | form-data)         |
|                                                  v                    |
|                                   +----------------------------+      |
|                                   |   Inference Service         |      |
|                                   |   (FastAPI + YOLO)          |      |
|                                   |   :8000                     |      |
|                                   |                             |      |
|                                   |  main.py                    |      |
|                                   |   warmup at startup         |      |
|                                   |   POST /infer               |      |
|                                   |   GET  /health              |      |
|                                   |                             |      |
|                                   |  infer.py                   |      |
|                                   |   decode_image()            |      |
|                                   |   detect_vehicles() [YOLO]  |      |
|                                   |   compute_slots_occupancy() |      |
|                                   |   draw_annotated()          |      |
|                                   |                             |      |
|                                   |  geometry.py                |      |
|                                   |   rescale_xywh()            |      |
|                                   |   overlap_frac_slot()       |      |
|                                   |                             |      |
|                                   |  config.py                  |      |
|                                   |   DET_CONF, SLOT_THR, etc.  |      |
|                                   +-----------------------------+      |
|                                                                       |
|  +------------------+          +-------------------+                  |
|  | configs/ (CSV)   |--------->| backend (startup) |                  |
|  | camera1..9.csv   |  read    +-------------------+                  |
|  +------------------+                                                 |
|  +------------------+          +-------------------+                  |
|  | data/day1/       |--------->| simulation_loop() |                  |
|  | camera1..9/*.jpg |  read    +-------------------+                  |
|  +------------------+                                                 |
+-----------------------------------------------------------------------+
```

### How the system works: step-by-step scenarios

**Scenario 1: Interactive processing of a single image**

1. The user opens `http://localhost:3000`, selects a camera (for example, `camera5`), and uploads a JPEG file.
2. The frontend sends `POST /process_image` (multipart: `camera_label` + `image`) to the backend at port 8001.
3. The backend finds the `camera5` configuration in `camera_configs` (loaded from CSV at startup) and forms `slots_payload` (slot list with coordinates plus original size 2592x1944).
4. The backend sends `POST /infer` (multipart: `image` + `slots` JSON) to the inference service at port 8000.
5. The inference service decodes the JPEG into a NumPy array, runs YOLO (`detect_vehicles`), computes overlap with vehicle bounding boxes for each of the 46 `camera5` slots, and draws annotations.
6. The inference service returns JSON, for example: `{metrics: {total:46, occupied:32, free:14, occupancy_percent:69.6}, per_slot: [...], annotated_image: {base64: "..."}}`.
7. The backend stores the result in `metrics["camera5"]` and `latest_frame["camera5"]`, writes latency to `sys_metrics`, and publishes an SSE event.
8. The frontend receives the JSON and displays metric cards, the annotated image, and the per-slot table.

**Scenario 2: Simulation (automatic replay of one day)**

1. The user clicks **Start** -> the frontend sends `POST /simulation/start` with `interval_sec=5`.
2. The backend starts an asynchronous `simulation_loop()` task.
3. At each tick (every 5 seconds), the loop shuffles the camera order (`random.shuffle`), sends a warmup `GET /health` request to the inference service, then reads the next frame from `data/day1/cameraN/`, sends `POST /infer`, and measures latency.
4. Each frame result is published via `publish_event()` -> SSE -> all subscribers.
5. The frontend (`page.tsx`) receives SSE events globally, updates `frameCache`, and appends points to `points[]`.
6. The **Simulation** tab reads `frameCache` and displays the live image; the **Metrics** tab reads `points[]` and builds charts.

**Scenario 3: Monitoring**

1. The **Monitoring** tab requests `GET /system_metrics` every 3 seconds.
2. The backend returns aggregated data from `sys_metrics`: `total_requests`, `total_errors`, `uptime`, `avg/p95 latency`, and a per-camera breakdown.
3. The frontend renders latency timelines, bucketed distributions, and requests-by-camera charts.

### Module responsibilities

| Module | File(s) | Responsibility |
|---|---|---|
| **Frontend** | `page.tsx`, 6 components | Global SSE connection, `frameCache`, 4 tabs (interactive, simulation, metrics, monitoring) |
| **Backend API** | `main.py` | REST endpoints, Prometheus, request routing |
| **State** | `state.py` | In-memory storage: `camera_configs`, `metrics`, `latest_frame`, `sys_metrics`, `sim_state` |
| **Core** | `core.py` | Singleton HTTP client for inference, `simulation_loop`, SSE publish |
| **Config Loader** | `config_io.py` | Parsing camera CSV configurations at startup |
| **Report** | `report.py` | PDF generation: summaries, matplotlib charts, annotated frames |
| **Inference API** | `inference/main.py` | `/infer` and `/health` endpoints, model warmup at startup |
| **Inference Core** | `inference/infer.py` | YOLO detection, slot occupancy calculation, annotation, response generation |
| **Geometry** | `inference/geometry.py` | Coordinate scaling, `overlap_frac_slot` computation |
| **Config** | `inference/config.py` | Default thresholds and model parameters |

### Interaction protocols

| Module pair | Protocol | Data format | Endpoints |
|---|---|---|---|
| Frontend -> Backend | HTTP REST | JSON, multipart/form-data | `POST /process_image`, `POST /simulation/start`, `POST /simulation/stop`, `GET /cameras`, `GET /metrics`, `GET /system_metrics`, `GET /report/pdf` |
| Backend -> Frontend | SSE | JSON over `text/event-stream` | `GET /events` (types: `hello`, `sim_status`, `frame`, `error`) |
| Backend -> Inference | HTTP REST | multipart/form-data (`image` + `slots` JSON + `params` JSON) | `POST /infer` |
| Inference -> Backend | HTTP response | JSON | `{ok, metrics, per_slot, vehicles, annotated_image}` |
| Prometheus -> Backend | HTTP GET | Prometheus text format | `GET /prometheus` |

---

## Step 7. Preliminary Technology Choice and Justification

### Inference Service

| Component | Choice | Justification | Alternative and why it was rejected |
|---|---|---|---|
| ML framework | PyTorch + Ultralytics YOLOv8 | Pretrained on COCO, simple API, GPU/CPU support, active community | TensorFlow + EfficientDet — harder to deploy; SSD/MobileNet — lower accuracy on small objects |
| Model | YOLOv8m (medium) | Balance of speed and accuracy | YOLOv8n — worse mAP on small objects; YOLOv8x — ~3x slower for minimal gain |
| Web framework | FastAPI | Async support, OpenAPI auto-documentation | Flask — no async out of the box; gRPC — harder to debug |
| Image processing | OpenCV (headless) | Fast decoding/encoding, drawing support | Pillow — slower JPEG handling; skimage — no convenient drawing |

### Backend

| Component | Choice | Justification | Alternative and why it was rejected |
|---|---|---|---|
| Web framework | FastAPI | Unified stack with inference, async support for SSE | Django — unnecessary ORM overhead; Express.js — loses a unified Python stack |
| HTTP client | httpx | Async support, timeouts, FastAPI compatibility | requests — synchronous and blocks the event loop |
| PDF generation | ReportLab + matplotlib | Programmatic PDF generation and charts | WeasyPrint — heavier dependencies |
| State storage | In-memory (`dict`) | MVP simplicity, no external dependencies | PostgreSQL — excessive for MVP; Redis — reasonable only when scaling |

### Frontend

| Component | Choice | Justification | Alternative and why it was rejected |
|---|---|---|---|
| Framework | Next.js 14 + React 18 | SSR-ready, TypeScript, convenient structure | CRA — deprecated; Vue.js — smaller dashboard ecosystem |
| Charts | Recharts | Declarative React components | Chart.js — imperative; D3 — excessive |
| Real-time | EventSource (SSE) | Native API, auto-reconnect | WebSocket — bidirectional communication is unnecessary; polling — wasteful |

### Infrastructure

| Component | Choice | Justification | Alternative and why it was rejected |
|---|---|---|---|
| Containerization | Docker | Isolation, reproducibility, GPU support via nvidia-docker | Podman — smaller ecosystem; native install — dependency issues |
| Orchestration | docker-compose | One-command startup, declarative dependencies | Kubernetes — excessive for a coursework project |

---

## References

1. Amato G. et al. *Deep learning for decentralized parking lot occupancy detection.* Expert Systems with Applications, 72, 327–334, 2017.
2. CNRPark+EXT Dataset — http://cnrpark.it/
3. Ultralytics YOLOv8 — https://github.com/ultralytics/ultralytics
4. FastAPI — https://fastapi.tiangolo.com/
5. Next.js — https://nextjs.org/
