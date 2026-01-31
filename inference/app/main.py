from __future__ import annotations

import os
import torch
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import JSONResponse

from app.infer import infer_once, warmup_detector
from app.config import DET_MODEL
app = FastAPI(title="Parking Occupancy Inference (YOLO + overlap)", version="1.0.0")


@app.on_event("startup")
def _startup() -> None:
    model_name = os.getenv("DET_MODEL", DET_MODEL)
    warmup_detector(model_name=model_name)


@app.get("/health")
def health():
    out = {"ok": True}
    try:
        out["torch"] = torch.__version__
        out["cuda_available"] = bool(torch.cuda.is_available())
        if torch.cuda.is_available():
            out["gpu"] = torch.cuda.get_device_name(0)
    except Exception:
        pass
    return out


@app.post("/infer")
async def infer(
    image: UploadFile = File(...),
    slots: str = Form(...),
    params: str | None = Form(None),
    camera_label: str | None = Form(None),
):
    try:
        image_bytes = await image.read()
        result = infer_once(
            image_bytes=image_bytes,
            slots_raw_json=slots,
            params_raw_json=params,
            camera_label=camera_label,
        )
        return JSONResponse(result)
    except Exception as e:
        return JSONResponse(status_code=400, content={"ok": False, "error": str(e)})
