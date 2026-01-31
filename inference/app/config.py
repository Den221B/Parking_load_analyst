from __future__ import annotations

# ==============================
# Detector (YOLO)
# ==============================

DET_MODEL = "yolov8m.pt"
DET_CONF = 0.20
DET_IOU = 0.5
IMGSZ = 960

# ==============================
# Slot logic
# ==============================

SLOT_OVERLAP_THR = 0.20
VEH_IN_SLOT_THR = 0.05

# ==============================
# Output
# ==============================

RETURN_DEBUG = False
RETURN_ANNOTATED = True
JPEG_QUALITY = 95

# ==============================
# Device
# ==============================

# None => auto: cuda if available else cpu
DEVICE = None

# ==============================
# Drawing (optional)
# ==============================

# draw iou/conf on occupied slots
DRAW_SLOT_METRICS = True
SLOT_METRICS_FONT_SCALE = 0.5
SLOT_METRICS_THICKNESS = 1
