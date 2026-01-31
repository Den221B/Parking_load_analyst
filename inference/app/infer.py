from __future__ import annotations

import base64
import json
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import torch
from ultralytics import YOLO

from . import config
from .geometry import (
    Size,
    BoxXYXY,
    xywh_to_xyxy,
    rescale_xywh,
    overlap_frac_slot,
    bbox_json_vehicle,
)

# COCO class ids (Ultralytics YOLOv8 COCO): 2 car, 3 motorcycle, 5 bus, 7 truck
COCO_VEH_IDS = {2, 3, 5, 7}

# -------- Model cache (1 per process) --------
_MODEL_LOCK = threading.Lock()
_MODEL_CACHE: dict[str, YOLO] = {}


def _safe_json_loads(raw: Optional[str], field_name: str) -> Optional[Dict[str, Any]]:
    if raw is None:
        return None
    s = raw.strip()
    if s == "":
        return None
    try:
        obj = json.loads(s)
    except Exception as e:
        raise ValueError(f"Invalid JSON in '{field_name}': {e}") from e
    if not isinstance(obj, dict):
        raise ValueError(f"'{field_name}' must be a JSON object")
    return obj


def decode_image(file_bytes: bytes) -> np.ndarray:
    arr = np.frombuffer(file_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Failed to decode image")
    return img


def encode_jpeg_base64(img_bgr: np.ndarray, quality: int = 85) -> str:
    quality = int(max(1, min(100, quality)))
    ok, buf = cv2.imencode(".jpg", img_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        raise ValueError("Failed to encode annotated image")
    return base64.b64encode(buf.tobytes()).decode("ascii")


def _normalize_device(device: Any) -> Any:
    if device is None:
        return 0 if torch.cuda.is_available() else "cpu"
    if isinstance(device, int):
        return device
    if isinstance(device, str):
        return device.strip().lower()
    return device


def load_detector(model_name: str) -> YOLO:
    with _MODEL_LOCK:
        m = _MODEL_CACHE.get(model_name)
        if m is None:
            m = YOLO(model_name)
            _MODEL_CACHE[model_name] = m
        return m


def warmup_detector(model_name: str = "yolov8n.pt", device: Any = None) -> None:
    try:
        m = load_detector(model_name)
        dev = _normalize_device(device)
        dummy = np.zeros((320, 320, 3), dtype=np.uint8)
        with torch.inference_mode():
            _ = m.predict(dummy, imgsz=320, conf=0.25, iou=0.5, device=dev, verbose=False)
    except Exception:
        return


def detect_vehicles(
    model: YOLO,
    img_bgr: np.ndarray,
    imgsz: int,
    conf: float,
    iou: float,
    device: Any,
) -> Tuple[List[Tuple[BoxXYXY, int, str, float]], List[Dict[str, Any]]]:
    """
    Returns:
      veh: list of (box, cls_id, cls_name, conf)
      veh_json: list for debug
    """
    imgsz = int(imgsz)
    conf = float(conf)
    iou = float(iou)

    dev = _normalize_device(device)

    with torch.inference_mode():
        res0 = model.predict(img_bgr, imgsz=imgsz, conf=conf, iou=iou, device=dev, verbose=False)[0]

    names = getattr(model.model, "names", None) or {}
    veh: List[Tuple[BoxXYXY, int, str, float]] = []
    veh_json: List[Dict[str, Any]] = []

    for b in res0.boxes:
        cls_id = int(b.cls.item())
        if cls_id not in COCO_VEH_IDS:
            continue
        x1, y1, x2, y2 = b.xyxy[0].cpu().numpy().tolist()
        c = float(b.conf.item())
        cls_name = str(names.get(cls_id, cls_id))

        box = BoxXYXY(float(x1), float(y1), float(x2), float(y2))
        veh.append((box, cls_id, cls_name, c))
        veh_json.append(bbox_json_vehicle(x1, y1, x2, y2, cls_name, c))

    return veh, veh_json


def compute_slots_occupancy(
    img_w: int,
    img_h: int,
    slots_payload: Dict[str, Any],
    vehicles: List[Tuple[BoxXYXY, int, str, float]],
    slot_thr: float,
    veh_in_slot_thr: float,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any], List[BoxXYXY]]:
    """
    Returns:
      per_slot: [{slot_id, occupied, score, best_iou, best_conf, best_cls}, ...]
      metrics: {slots:..., vehicles:...}
      slot_boxes: list of clipped slot boxes for further computations
    """
    orig_size = slots_payload.get("orig_size")
    orig: Optional[Size] = None
    if isinstance(orig_size, dict) and "w" in orig_size and "h" in orig_size:
        orig = Size(int(orig_size["w"]), int(orig_size["h"]))

    new = Size(int(img_w), int(img_h))

    per_slot: List[Dict[str, Any]] = []
    valid_slots = 0
    occupied_slots = 0

    slot_boxes: List[BoxXYXY] = []

    slots_list = slots_payload.get("slots", [])
    if not isinstance(slots_list, list):
        raise ValueError("slots payload: 'slots' must be a list")

    for s in slots_list:
        if not isinstance(s, dict):
            continue

        slot_id = int(s.get("slot_id"))
        x, y, w, h = float(s.get("x")), float(s.get("y")), float(s.get("w")), float(s.get("h"))

        if orig is not None:
            x, y, w, h = rescale_xywh(x, y, w, h, orig, new)

        box = xywh_to_xyxy(x, y, w, h).clip(img_w, img_h)
        if box is None:
            continue

        slot_boxes.append(box)
        valid_slots += 1

        best_iou = 0.0
        best_conf = 0.0
        best_cls = None

        for (vbox, _cls_id, cls_name, vconf) in vehicles:
            iou = overlap_frac_slot(box, vbox)
            if iou > best_iou:
                best_iou = float(iou)
                best_conf = float(vconf)
                best_cls = str(cls_name)

        occ = bool(best_iou >= float(slot_thr))
        if occ:
            occupied_slots += 1

        per_slot.append(
            {
                "slot_id": slot_id,
                "occupied": occ,
                "score": float(best_iou),
                "best_iou": float(best_iou),
                "best_conf": float(best_conf),
                "best_cls": best_cls,
            }
        )

    free_slots = valid_slots - occupied_slots

    vehicles_total = len(vehicles)
    vehicles_in_slots = 0
    vehicles_outside = 0
    thr2 = float(veh_in_slot_thr)

    for (vbox, _, _, _) in vehicles:
        touches = False
        for sbox in slot_boxes:
            if overlap_frac_slot(sbox, vbox) >= thr2:
                touches = True
                break
        if touches:
            vehicles_in_slots += 1
        else:
            vehicles_outside += 1

    metrics = {
        "slots": {
            "total": int(valid_slots),
            "occupied": int(occupied_slots),
            "free": int(free_slots),
            "occupancy_percent": float(occupied_slots * 100.0 / valid_slots) if valid_slots else None,
        },
        "vehicles": {
            "total": int(vehicles_total),
            "in_slots": int(vehicles_in_slots),
            "outside_slots": int(vehicles_outside),
        },
    }
    return per_slot, metrics, slot_boxes


def draw_annotated(
    img_bgr: np.ndarray,
    slots_payload: Dict[str, Any],
    per_slot: List[Dict[str, Any]],
    vehicles: List[Tuple[BoxXYXY, int, str, float]],
    orig_size_default: Optional[Size] = None,
    *,
    draw_slot_metrics: bool = False,
    slot_metrics_font_scale: float = 0.5,
    slot_metrics_thickness: int = 1,
) -> np.ndarray:
    H, W = img_bgr.shape[:2]
    overlay = img_bgr.copy()

    occ_map = {int(r["slot_id"]): bool(r.get("occupied")) for r in per_slot if "slot_id" in r}
    iou_map = {int(r["slot_id"]): float(r.get("best_iou", r.get("score", 0.0))) for r in per_slot if "slot_id" in r}
    conf_map = {int(r["slot_id"]): float(r.get("best_conf", 0.0)) for r in per_slot if "slot_id" in r}

    orig_size = slots_payload.get("orig_size")
    orig: Optional[Size] = None
    if isinstance(orig_size, dict) and "w" in orig_size and "h" in orig_size:
        orig = Size(int(orig_size["w"]), int(orig_size["h"]))
    else:
        orig = orig_size_default

    new = Size(W, H)

    slots_list = slots_payload.get("slots", [])
    if not isinstance(slots_list, list):
        return overlay

    for s in slots_list:
        if not isinstance(s, dict):
            continue
        slot_id = int(s.get("slot_id"))
        x, y, w, h = float(s.get("x")), float(s.get("y")), float(s.get("w")), float(s.get("h"))
        if orig is not None:
            x, y, w, h = rescale_xywh(x, y, w, h, orig, new)

        box = xywh_to_xyxy(x, y, w, h).clip(W, H)
        if box is None:
            continue

        x1, y1, x2, y2 = map(int, [box.x1, box.y1, box.x2, box.y2])
        occ = occ_map.get(slot_id, False)
        color = (0, 0, 255) if occ else (0, 255, 0)
        cv2.rectangle(overlay, (x1, y1), (x2, y2), color, 2)

        if occ and draw_slot_metrics:
            biou = iou_map.get(slot_id, 0.0)
            bconf = conf_map.get(slot_id, 0.0)
            label = f"iou:{biou:.2f} conf:{bconf:.2f}"
            cv2.putText(
                overlay,
                label,
                (x1, max(0, y1 - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                float(slot_metrics_font_scale),
                (0, 0, 255),
                int(slot_metrics_thickness),
                cv2.LINE_AA,
            )
            
    _ = vehicles 
    return overlay


def infer_once(
    image_bytes: bytes,
    slots_raw_json: str,
    params_raw_json: Optional[str],
    camera_label: Optional[str],
) -> Dict[str, Any]:
    t0 = time.perf_counter()

    img_bgr = decode_image(image_bytes)
    H, W = img_bgr.shape[:2]

    slots_payload = _safe_json_loads(slots_raw_json, "slots")
    if slots_payload is None or "slots" not in slots_payload:
        raise ValueError("slots payload must be a JSON object with key 'slots'")

    params = _safe_json_loads(params_raw_json, "params") or {}

    mode = params.get("mode", "detector_overlap")
    if mode != "detector_overlap":
        raise ValueError("Only mode='detector_overlap' is supported in this MVP")

    det_model = str(params.get("det_model", config.DET_MODEL))
    det_conf = float(params.get("det_conf", config.DET_CONF))
    det_iou = float(params.get("det_iou", config.DET_IOU))
    imgsz = int(params.get("imgsz", config.IMGSZ))
    slot_thr = float(params.get("slot_overlap_thr", config.SLOT_OVERLAP_THR))
    veh_in_slot_thr = float(params.get("veh_in_slot_thr", config.VEH_IN_SLOT_THR))
    return_debug = bool(params.get("return_debug", config.RETURN_DEBUG))
    return_annotated = bool(params.get("return_annotated", config.RETURN_ANNOTATED))
    jpeg_quality = int(params.get("jpeg_quality", config.JPEG_QUALITY))

    device = params.get("device", config.DEVICE)

    detector = load_detector(det_model)
    vehicles, vehicles_json = detect_vehicles(
        detector, img_bgr, imgsz=imgsz, conf=det_conf, iou=det_iou, device=device
    )

    per_slot, metrics, _slot_boxes = compute_slots_occupancy(
        img_w=W,
        img_h=H,
        slots_payload=slots_payload,
        vehicles=vehicles,
        slot_thr=slot_thr,
        veh_in_slot_thr=veh_in_slot_thr,
    )

    annotated = None
    if return_annotated:
        ann = draw_annotated(
            img_bgr,
            slots_payload,
            per_slot,
            vehicles,
            draw_slot_metrics=bool(params.get("draw_slot_metrics", False)),
            slot_metrics_font_scale=float(params.get("slot_metrics_font_scale", config.SLOT_METRICS_FONT_SCALE)),
            slot_metrics_thickness=int(params.get("slot_metrics_thickness", config.SLOT_METRICS_THICKNESS)),
        )
        annotated = {"content_type": "image/jpeg", "base64": encode_jpeg_base64(ann, quality=jpeg_quality)}

    latency_ms = (time.perf_counter() - t0) * 1000.0

    resp: Dict[str, Any] = {
        "ok": True,
        "camera_label": camera_label,
        "image_size": {"w": int(W), "h": int(H)},
        "metrics": metrics["slots"],
        "vehicles": metrics["vehicles"],
        "per_slot": per_slot,
        "annotated_image": annotated,
    }

    if return_debug:
        resp["debug"] = {
            "vehicles": vehicles_json,
            "params": {
                "det_model": det_model,
                "det_conf": det_conf,
                "det_iou": det_iou,
                "imgsz": imgsz,
                "slot_overlap_thr": slot_thr,
                "veh_in_slot_thr": veh_in_slot_thr,
                "device": _normalize_device(device),
                "cuda_available": bool(torch.cuda.is_available()),
            },
            "latency_ms": float(latency_ms),
        }

    return resp
