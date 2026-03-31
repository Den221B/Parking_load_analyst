import asyncio
import json
import os
import random
import time
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from fastapi import HTTPException

from .state import subscribers, sim_state, camera_configs, metrics, latest_frame, sys_metrics

def now_ms() -> int:
    return int(time.time() * 1000)

async def publish_event(event: Dict[str, Any]):
    dead = []
    for q in subscribers:
        try:
            q.put_nowait(event)
        except Exception:
            dead.append(q)
    for q in dead:
        try:
            subscribers.remove(q)
        except ValueError:
            pass

async def call_inference(
    inference_url: str,
    image_bytes: bytes,
    slots_payload: Dict[str, Any],
    camera_label: Optional[str] = None,
    params: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    files = {"image": ("frame.jpg", image_bytes, "image/jpeg")}
    data = {"slots": json.dumps(slots_payload, ensure_ascii=False)}
    if params:
        data["params"] = json.dumps(params, ensure_ascii=False)
    if camera_label:
        data["camera_label"] = camera_label

    async with httpx.AsyncClient(timeout=60.0) as client:
        r = await client.post(f"{inference_url}/infer", files=files, data=data)
        if r.status_code != 200:
            raise HTTPException(status_code=502, detail=f"Inference error: {r.status_code} {r.text}")
        return r.json()

def list_frames(sim_data_dir: str, camera_label: str):
    cam_dir = Path(sim_data_dir) / camera_label
    if not cam_dir.exists():
        return []
    return sorted([p for p in cam_dir.iterdir() if p.suffix.lower() in [".jpg", ".jpeg", ".png"]])

async def simulation_loop(inference_url: str, sim_data_dir: str):
    cams = sim_state.cameras
    frames = {c: list_frames(sim_data_dir, c) for c in cams}
    active = [c for c in cams if frames.get(c)]

    if not active:
        await publish_event({"type": "sim_status", "running": False, "error": "No frames found"})
        sim_state.running = False
        return

    idx = {c: 0 for c in active}

    max_ticks = min(len(frames[c]) for c in active)

    await publish_event({
        "type": "sim_status",
        "running": True,
        "cameras": active,
        "interval_sec": sim_state.interval_sec,
        "max_ticks": max_ticks
    })

    tick = 0
    while sim_state.running and tick < max_ticks:
        tick_ts = now_ms()

        cam_order = list(active)
        random.shuffle(cam_order)

        for cam in cam_order:
            if not sim_state.running:
                break

            fs = frames[cam]
            p = fs[idx[cam] % len(fs)]
            idx[cam] += 1

            with p.open("rb") as f:
                img = f.read()

            cfg = camera_configs[cam]
            params = cfg.get("params") or {}

            try:
                t0 = time.perf_counter()
                result = await call_inference(
                    inference_url=inference_url,
                    image_bytes=img,
                    slots_payload=cfg["slots_payload"],
                    camera_label=cam,
                    params=params,
                )
                infer_latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
            except Exception as e:
                sys_metrics.record({
                    "ts_ms": tick_ts,
                    "camera_label": cam,
                    "latency_ms": 0,
                    "source": "simulation",
                    "error": True,
                })
                await publish_event({
                    "type": "error",
                    "camera_label": cam,
                    "tick": tick,
                    "message": str(e)
                })
                continue

            latest_frame[cam] = result
            m = result.get("metrics", {})

            point = {
                "ts_ms": tick_ts,
                "tick": tick,
                "camera_label": cam,
                "total": m.get("total"),
                "occupied": m.get("occupied"),
                "free": m.get("free"),
                "occupancy_percent": m.get("occupancy_percent"),
                "latency_ms": infer_latency_ms,
                "source": "simulation",
                "frame_name": p.name 
            }
            metrics[cam].append(point)

            sys_metrics.record({
                "ts_ms": tick_ts,
                "camera_label": cam,
                "latency_ms": infer_latency_ms,
                "source": "simulation",
                "error": False,
            })

            await publish_event({
                "type": "frame",
                "camera_label": cam,
                "tick": tick,
                "point": point,
                "result": result
            })

        tick += 1

        if sim_state.running and tick < max_ticks:
            await asyncio.sleep(sim_state.interval_sec)

    sim_state.running = False
    await publish_event({"type": "sim_status", "running": False, "max_ticks": max_ticks})

