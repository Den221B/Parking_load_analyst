# Parking Load Analyst
Computer Vision–based Parking Occupancy Analysis

Parking Load Analyst is a computer vision system for analyzing parking lot occupancy using images from surveillance cameras.
The system detects vehicles, determines occupied and free parking slots, aggregates occupancy metrics, visualizes results, and generates reports.

---

## Features

- vehicle detection using a pretrained YOLO model;
- parking slot occupancy estimation based on geometric analysis;
- interactive image processing mode;
- autonomous mode (video stream simulation);
- per-camera and aggregated occupancy metrics;
- occupancy visualization and analytics;
- automatic PDF report generation;
- client–server architecture.

---

## System Architecture

The project is implemented as a client–server web application with a clear separation of responsibilities.

```
PARK/
├── backend/        # Backend service (FastAPI)
│   ├── app/        # Core backend logic
│   ├── configs/    # Camera and parking slot configurations (CSV)
│   ├── Dockerfile
│   └── requirements.txt
│
├── inference/      # Neural network inference service (YOLO)
├── frontend/       # Web interface
├── data/           # One-day dataset split by cameras
├── docker-compose.yml
└── README.md
```

### Backend
- implemented using FastAPI;
- manages application logic and system state;
- communicates with the inference service;
- collects and aggregates occupancy metrics;
- controls interactive and autonomous modes;
- generates PDF reports.

### Inference Service
- isolated neural network inference service;
- uses a pretrained YOLOv8 model;
- performs vehicle detection only;
- returns detection results and metrics via HTTP;
- can be deployed independently (including GPU-based setups).

### Frontend
- web-based user interface;
- interactive processing of images;
- autonomous mode simulating continuous video processing;
- visualization of parking occupancy and metrics.

---

## Processing Logic

```
Camera → Vehicle Detection → Slot Overlap Analysis → Metrics & Visualization
```

The neural network is used only for vehicle detection.
Parking slot occupancy is determined algorithmically based on the overlap between detected vehicles and predefined parking slots.
This approach improves robustness and allows easy adaptation to different parking layouts without retraining the model.

---

## Data and Configuration

### Simulation Data (`backend/data`)
The `backend/data` directory contains a single day of observations, organized by camera.
Each camera has its own folder with a sequence of images used to simulate a video stream in autonomous mode.

### Camera Configurations (`backend/configs`)
The `backend/configs` directory contains CSV configuration files, one per camera.
Each file defines the geometry of parking slots for a specific camera.

The data structure and configuration format follow the original project and dataset from which the data was taken,
ensuring compatibility and easy extensibility.

---

## Running the Project

The project is fully containerized and runs using Docker Compose.

```bash
docker-compose up --build
```

After startup, backend, frontend, and inference services will be available,
and the web interface can be accessed via a browser.

---

## Project Context

This project was developed as part of an academic internship for the course
"Artificial Intelligence Systems"
and demonstrates a practical application of computer vision techniques
for real-world infrastructure monitoring.
