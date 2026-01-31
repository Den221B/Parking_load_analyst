from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Tuple, Dict, Any, List


@dataclass(frozen=True)
class Size:
    w: int
    h: int


@dataclass(frozen=True)
class BoxXYXY:
    x1: float
    y1: float
    x2: float
    y2: float

    def clip(self, W: int, H: int) -> Optional["BoxXYXY"]:
        x1 = max(0.0, min(float(W - 1), self.x1))
        y1 = max(0.0, min(float(H - 1), self.y1))
        x2 = max(0.0, min(float(W), self.x2))
        y2 = max(0.0, min(float(H), self.y2))
        if x2 <= x1 or y2 <= y1:
            return None
        return BoxXYXY(x1, y1, x2, y2)

    def area(self) -> float:
        return max(0.0, self.x2 - self.x1) * max(0.0, self.y2 - self.y1)


def xywh_to_xyxy(x: float, y: float, w: float, h: float) -> BoxXYXY:
    return BoxXYXY(x, y, x + w, y + h)


def rescale_xywh(
    x: float, y: float, w: float, h: float, orig: Size, new: Size
) -> Tuple[float, float, float, float]:
    sx = new.w / orig.w
    sy = new.h / orig.h
    return (x * sx, y * sy, w * sx, h * sy)


def inter_area(a: BoxXYXY, b: BoxXYXY) -> float:
    x1 = max(a.x1, b.x1)
    y1 = max(a.y1, b.y1)
    x2 = min(a.x2, b.x2)
    y2 = min(a.y2, b.y2)
    if x2 <= x1 or y2 <= y1:
        return 0.0
    return float((x2 - x1) * (y2 - y1))


def overlap_frac_slot(slot: BoxXYXY, veh: BoxXYXY) -> float:
    sA = slot.area()
    if sA <= 0.0:
        return 0.0
    return inter_area(slot, veh) / sA


def bbox_json_vehicle(
    x1: float, y1: float, x2: float, y2: float, cls_name: str, conf: float
) -> Dict[str, Any]:
    return {
        "x1": float(x1),
        "y1": float(y1),
        "x2": float(x2),
        "y2": float(y2),
        "cls": str(cls_name),
        "conf": float(conf),
    }