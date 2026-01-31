# backend/app/report.py
# PDF report generator (MVP): summaries + charts + optional latest annotated images
# Requires: reportlab, matplotlib, numpy, pillow (recommended)

from __future__ import annotations

import base64
from io import BytesIO
from typing import Dict, List, Optional, Tuple

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

# Headless matplotlib in Docker
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from .state import camera_configs, metrics, latest_frame


# -----------------------
# small utils
# -----------------------
def _safe_int(x, default: int = 0) -> int:
    try:
        return int(x)
    except Exception:
        return default


def _safe_float(x, default: float = 0.0) -> float:
    try:
        return float(x)
    except Exception:
        return default


def _decode_annotated_image_base64(res: dict) -> Optional[BytesIO]:
    """
    res is inference response dict (latest_frame[camera])
    expects:
      res["annotated_image"]["base64"]
    returns BytesIO (image bytes) or None
    """
    ai = (res or {}).get("annotated_image") or {}
    b64 = ai.get("base64")
    if not b64:
        return None
    try:
        raw = base64.b64decode(b64)
        return BytesIO(raw)
    except Exception:
        return None


# -----------------------
# summaries / aggregation
# -----------------------
def _filter_points(points: List[dict], source: str) -> List[dict]:
    """
    source: "simulation" | "interactive" | "all"
    Note: older points may not have 'source' -> assume "simulation".
    """
    if source == "all":
        return points
    out = []
    for p in points:
        src = p.get("source", "simulation")
        if src == source:
            out.append(p)
    return out


def _compute_summary(points: List[dict]) -> dict:
    """
    points: list of dict with occupancy_percent
    returns count/avg/min/max + last point
    """
    if not points:
        return {"count": 0, "avg": 0.0, "min": 0.0, "max": 0.0, "last": None}

    occ = [_safe_float(p.get("occupancy_percent")) for p in points]
    return {
        "count": len(points),
        "avg": sum(occ) / len(occ),
        "min": min(occ),
        "max": max(occ),
        "last": points[-1],
    }


def _aggregate_total_by_tick(points_by_cam: Dict[str, List[dict]]) -> List[dict]:
    """
    Build total-parking series aggregated by tick (requires 'tick' in points).
    Returns list of points:
      {tick, ts_ms, total, occupied, free, occupancy_percent}
    """
    buckets: Dict[int, dict] = {}
    for cam, pts in points_by_cam.items():
        for p in pts:
            if "tick" not in p:
                continue
            t = _safe_int(p.get("tick"))
            b = buckets.setdefault(
                t,
                {"tick": t, "ts_ms": p.get("ts_ms"), "total": 0, "occupied": 0, "free": 0},
            )
            b["total"] += _safe_int(p.get("total"))
            b["occupied"] += _safe_int(p.get("occupied"))
            b["free"] += _safe_int(p.get("free"))

    out: List[dict] = []
    for t in sorted(buckets.keys()):
        b = buckets[t]
        total = b["total"] if b["total"] > 0 else 1
        occ_pct = (b["occupied"] / total) * 100.0
        out.append(
            {
                "tick": b["tick"],
                "ts_ms": b.get("ts_ms"),
                "total": b["total"],
                "occupied": b["occupied"],
                "free": b["free"],
                "occupancy_percent": round(occ_pct, 2),
                "source": "simulation",
            }
        )
    return out


# -----------------------
# plotting
# -----------------------
def _x_values(points: List[dict], use_tick: bool) -> List[int]:
    if use_tick and points and all("tick" in p for p in points):
        return [_safe_int(p.get("tick")) for p in points]
    return list(range(len(points)))


def _plot_line_png(
    title: str,
    series: Dict[str, List[dict]],
    *,
    use_tick: bool = True,
    y_label: str = "occupancy %",
) -> bytes:
    """
    series: {label -> points}
    """
    fig = plt.figure(figsize=(9.2, 3.4), dpi=150)
    ax = fig.add_subplot(111)

    for label, pts in series.items():
        if not pts:
            continue
        xs = _x_values(pts, use_tick)
        ys = [_safe_float(p.get("occupancy_percent")) for p in pts]
        ax.plot(xs, ys, label=label)

    ax.set_title(title)
    ax.set_xlabel("tick" if use_tick else "index")
    ax.set_ylabel(y_label)
    ax.grid(True, alpha=0.3)

    # legend can get crowded; 9 cams is fine
    if len(series) > 1:
        ax.legend(loc="upper right", fontsize=7, ncol=2)

    out = BytesIO()
    fig.tight_layout()
    fig.savefig(out, format="png")
    plt.close(fig)
    return out.getvalue()


# -----------------------
# PDF builder
# -----------------------
def build_pdf_report(
    *,
    camera_label: str = "all",          # "all" or specific camera
    source: str = "simulation",         # "simulation" | "interactive" | "all"
    include_images: bool = True,        # include latest annotated images
    include_charts: bool = True,        # include occupancy charts
    last_n: int = 100000,               # limit points per camera (from tail)
) -> bytes:
    """
    Returns PDF bytes.
    """
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    page_w, page_h = A4

    # choose cameras
    all_cams = sorted(camera_configs.keys())
    if camera_label == "all":
        cams = all_cams
    else:
        cams = [camera_label] if camera_label in camera_configs else []

    # collect points (filtered)
    points_by_cam: Dict[str, List[dict]] = {}
    for cam in cams:
        pts = (metrics.get(cam) or [])[-last_n:]
        pts = _filter_points(pts, source)
        points_by_cam[cam] = pts

    # total series (by tick) for simulation/all sources
    total_series: List[dict] = []
    if source in ("simulation", "all"):
        total_series = _aggregate_total_by_tick(points_by_cam)

    # -----------------------
    # Page 1: Title + summaries
    # -----------------------
    c.setFont("Helvetica-Bold", 16)
    c.drawString(20 * mm, page_h - 20 * mm, "Parking Report")

    c.setFont("Helvetica", 10)
    c.drawString(
        20 * mm,
        page_h - 26 * mm,
        f"camera_label={camera_label} | source={source} | charts={include_charts} | images={include_images}",
    )

    y = page_h - 38 * mm
    c.setFont("Helvetica-Bold", 12)
    c.drawString(20 * mm, y, "Summary by camera")
    y -= 8 * mm

    c.setFont("Helvetica", 10)
    if not cams:
        c.drawString(20 * mm, y, "No cameras found for this request.")
        y -= 6 * mm
    else:
        for cam in cams:
            summ = _compute_summary(points_by_cam[cam])
            c.drawString(
                20 * mm,
                y,
                f"{cam}: points={summ['count']}  avg={summ['avg']:.2f}%  min={summ['min']:.2f}%  max={summ['max']:.2f}%",
            )
            y -= 6 * mm
            if y < 25 * mm:
                c.showPage()
                y = page_h - 20 * mm
                c.setFont("Helvetica", 10)

    # Total summary (if tick-based series exists)
    if total_series:
        if y < 50 * mm:
            c.showPage()
            y = page_h - 20 * mm

        summ_total = _compute_summary(total_series)
        c.setFont("Helvetica-Bold", 12)
        c.drawString(20 * mm, y, "Total parking (aggregated by tick)")
        y -= 8 * mm
        c.setFont("Helvetica", 10)
        c.drawString(
            20 * mm,
            y,
            f"ticks={summ_total['count']}  avg={summ_total['avg']:.2f}%  min={summ_total['min']:.2f}%  max={summ_total['max']:.2f}%",
        )
        y -= 10 * mm

        tail = total_series[-10:]
        c.setFont("Helvetica-Bold", 10)
        c.drawString(20 * mm, y, "Last ticks: tick | occupied/total | occupancy%")
        y -= 6 * mm
        c.setFont("Helvetica", 10)
        for p in tail:
            c.drawString(
                20 * mm,
                y,
                f"{_safe_int(p.get('tick')):>3} | {_safe_int(p.get('occupied'))}/{_safe_int(p.get('total'))} | {_safe_float(p.get('occupancy_percent')):.2f}%",
            )
            y -= 5 * mm
            if y < 25 * mm:
                c.showPage()
                y = page_h - 20 * mm
                c.setFont("Helvetica", 10)

    # -----------------------
    # Charts page(s)
    # -----------------------
    if include_charts:
        # Build series dicts for charts
        per_cam_series = {cam: points_by_cam[cam] for cam in cams if points_by_cam.get(cam)}
        total_chart_series = {"total_parking": total_series} if total_series else {}

        if per_cam_series or total_chart_series:
            c.showPage()
            y = page_h - 20 * mm
            c.setFont("Helvetica-Bold", 12)
            c.drawString(20 * mm, y, "Charts")
            y -= 10 * mm

            # Total parking chart
            if total_chart_series:
                png = _plot_line_png("Total parking occupancy (%)", total_chart_series, use_tick=True)
                img = ImageReader(BytesIO(png))
                img_w = 185 * mm
                img_h = 65 * mm
                c.drawImage(img, 12.5 * mm, y - img_h, width=img_w, height=img_h, preserveAspectRatio=True, mask="auto")
                y -= (img_h + 10 * mm)

            # Per-camera chart
            if per_cam_series:
                # If too many cameras, legend may be dense; still OK for 9
                png = _plot_line_png("Per-camera occupancy (%)", per_cam_series, use_tick=True)
                img = ImageReader(BytesIO(png))
                img_w = 185 * mm
                img_h = 80 * mm
                if y - img_h < 20 * mm:
                    c.showPage()
                    y = page_h - 20 * mm
                c.drawImage(img, 12.5 * mm, y - img_h, width=img_w, height=img_h, preserveAspectRatio=True, mask="auto")
                y -= (img_h + 10 * mm)
        else:
            # no data to chart; we skip the chart pages silently
            pass

    # -----------------------
    # Latest images page(s)
    # -----------------------
    if include_images and cams:
        c.showPage()
        y = page_h - 20 * mm
        c.setFont("Helvetica-Bold", 12)
        c.drawString(20 * mm, y, "Latest annotated frames")
        y -= 10 * mm

        for cam in cams:
            c.setFont("Helvetica-Bold", 10)
            c.drawString(20 * mm, y, cam)
            y -= 6 * mm

            res = latest_frame.get(cam) or {}
            img_io = _decode_annotated_image_base64(res)

            if img_io:
                try:
                    img = ImageReader(img_io)
                    img_w = 185 * mm
                    img_h = 110 * mm
                    if y - img_h < 15 * mm:
                        c.showPage()
                        y = page_h - 20 * mm
                    c.drawImage(img, 12.5 * mm, y - img_h, width=img_w, height=img_h, preserveAspectRatio=True, mask="auto")
                    y -= (img_h + 10 * mm)
                except Exception:
                    c.setFont("Helvetica", 9)
                    c.drawString(20 * mm, y, "(image decode/render failed)")
                    y -= 8 * mm
            else:
                c.setFont("Helvetica", 9)
                c.drawString(20 * mm, y, "(no image available)")
                y -= 8 * mm

            if y < 25 * mm:
                c.showPage()
                y = page_h - 20 * mm

    c.save()
    return buf.getvalue()
