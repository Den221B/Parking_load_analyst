import asyncio
import json
import logging
import os
import time
import uuid
from typing import Dict, Optional

from fastapi import FastAPI, File, Form, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse, Response
from prometheus_fastapi_instrumentator import Instrumentator

from .state import camera_configs, runs, metrics, latest_frame, subscribers, sim_state, sys_metrics
from .config_io import load_configs
from .core import call_inference, publish_event, simulation_loop, now_ms
from .report import build_pdf_report

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-5s [%(name)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("backend")

INFERENCE_URL = os.getenv("INFERENCE_URL", "http://localhost:8000")
SIM_DATA_DIR = os.getenv("SIM_DATA_DIR", "./data/day1")
CONFIG_DIR = os.getenv("CONFIG_DIR", "./configs")
DEFAULT_ORIG_W = int(os.getenv("DEFAULT_ORIG_W", "2592"))
DEFAULT_ORIG_H = int(os.getenv("DEFAULT_ORIG_H", "1944"))

app = FastAPI(title="Parking MVP Backend", version="0.1")

Instrumentator().instrument(app).expose(app, endpoint="/prometheus")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup():
    load_configs(CONFIG_DIR, {"w": DEFAULT_ORIG_W, "h": DEFAULT_ORIG_H})

@app.get("/health")
def health():
    return {"ok": True, "cameras_loaded": sorted(camera_configs.keys()), "configs_count": len(camera_configs)}

@app.get("/cameras")
def cameras():
    return {"cameras": sorted(camera_configs.keys())}

def ensure_camera(camera_label: str):
    if camera_label not in camera_configs:
        raise HTTPException(404, f"Unknown camera_label: {camera_label}")

@app.post("/process_image")
async def process_image(
    camera_label: str = Form(...),
    image: UploadFile = File(...),
    params_json: Optional[str] = Form(None),
):
    ensure_camera(camera_label)
    img_bytes = await image.read()
    t0 = time.perf_counter()

    extra_params = {}
    if params_json:
        extra_params = json.loads(params_json)

    cfg = camera_configs[camera_label]
    merged_params = {**(cfg.get("params") or {}), **extra_params}

    result = await call_inference(
        inference_url=INFERENCE_URL,
        image_bytes=img_bytes,
        slots_payload=cfg["slots_payload"],
        camera_label=camera_label,
        params=merged_params if merged_params else None,
    )

    latency_ms = (time.perf_counter() - t0) * 1000.0
    run_id = str(uuid.uuid4())
    meta = {"run_id": run_id, "ts_ms": now_ms(), "camera_label": camera_label, "result": result}
    runs[run_id] = meta
    latest_frame[camera_label] = result

    m = result.get("metrics", {})
    point = {
        "ts_ms": meta["ts_ms"],
        "camera_label": camera_label,
        "total": m.get("total"),
        "occupied": m.get("occupied"),
        "free": m.get("free"),
        "occupancy_percent": m.get("occupancy_percent"),
        "latency_ms": round(latency_ms, 1),
        "source": "interactive",
    }
    metrics[camera_label].append(point)

    sys_metrics.record({
        "ts_ms": meta["ts_ms"],
        "camera_label": camera_label,
        "latency_ms": round(latency_ms, 1),
        "source": "interactive",
        "error": False,
    })

    await publish_event({"type": "frame", "camera_label": camera_label, "point": point, "result": result})

    m_occ = m.get("occupied", 0)
    m_total = m.get("total", 0)
    logger.info(
        "process_image camera=%s latency_ms=%.0f occupied=%s/%s status=ok run_id=%s",
        camera_label, latency_ms, m_occ, m_total, run_id,
    )

    return JSONResponse({"ok": True, "run_id": run_id, "result": result})

@app.post("/simulation/start")
async def sim_start(interval_sec: float = Form(2.0), cameras_json: Optional[str] = Form(None)):
    if sim_state.running:
        return {"ok": True, "running": True}

    cams = sorted(camera_configs.keys())
    if cameras_json:
        cams = json.loads(cameras_json)

    sim_state.interval_sec = float(interval_sec)
    sim_state.cameras = cams
    sim_state.running = True
    sim_state.task = asyncio.create_task(simulation_loop(INFERENCE_URL, SIM_DATA_DIR))
    logger.info("simulation_start cameras=%s interval=%.1f", cams, sim_state.interval_sec)
    return {"ok": True, "running": True, "cameras": cams, "interval_sec": sim_state.interval_sec}

@app.post("/simulation/stop")
async def sim_stop():
    sim_state.running = False
    sim_state.task = None
    logger.info("simulation_stop")
    return {"ok": True, "running": False}

@app.get("/metrics")
def get_metrics(camera_label: Optional[str] = None):
    if camera_label:
        ensure_camera(camera_label)
        return {"camera_label": camera_label, "points": metrics.get(camera_label, [])}
    return {"points": metrics}

@app.get("/system_metrics")
def get_system_metrics(last_n: int = 500):
    """System / operational metrics for the monitoring dashboard."""
    log = sys_metrics.request_log[-last_n:]
    uptime_sec = time.time() - sys_metrics.start_ts

    latencies = [e["latency_ms"] for e in log if "latency_ms" in e]
    avg_latency = sum(latencies) / len(latencies) if latencies else 0
    p95_latency = sorted(latencies)[int(len(latencies) * 0.95)] if len(latencies) >= 2 else avg_latency

    cam_stats: Dict[str, Dict] = {}
    for e in log:
        cam = e.get("camera_label", "unknown")
        if cam not in cam_stats:
            cam_stats[cam] = {"count": 0, "errors": 0, "latencies": []}
        cam_stats[cam]["count"] += 1
        if e.get("error"):
            cam_stats[cam]["errors"] += 1
        if "latency_ms" in e:
            cam_stats[cam]["latencies"].append(e["latency_ms"])
    for v in cam_stats.values():
        lats = v.pop("latencies")
        v["avg_latency_ms"] = round(sum(lats) / len(lats), 1) if lats else 0

    return {
        "total_requests": sys_metrics.total_requests,
        "total_errors": sys_metrics.total_errors,
        "uptime_sec": round(uptime_sec, 1),
        "avg_latency_ms": round(avg_latency, 1),
        "p95_latency_ms": round(p95_latency, 1),
        "per_camera": cam_stats,
        "log": log,
    }

@app.get("/events")
async def sse_events():
    q: asyncio.Queue = asyncio.Queue()
    subscribers.append(q)

    async def gen():
        try:
            yield f"data: {json.dumps({'type':'hello','cameras': sorted(camera_configs.keys())})}\n\n"
            while True:
                ev = await q.get()
                yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
        finally:
            try:
                subscribers.remove(q)
            except ValueError:
                pass

    return StreamingResponse(gen(), media_type="text/event-stream")

@app.get("/report/pdf")
def report_pdf(
    camera_label: str = "all",
    source: str = "simulation",
    include_images: bool = True,
    last_n: int = 100000,
):
    pdf_bytes = build_pdf_report(
        camera_label=camera_label,
        source=source,
        include_images=include_images,
        last_n=last_n,
    )

    filename = f"parking_report_{camera_label}_{source}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
