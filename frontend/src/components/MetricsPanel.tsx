"use client";

import React, { useMemo, useState } from "react";
import type { Point } from "../lib/types";
import { getBackendUrl } from "../lib/api";
import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from "recharts";

function fmtTime(ts_ms: number) {
  const d = new Date(ts_ms);
  return d.toLocaleTimeString();
}

async function downloadPdf(params: {
  camera_label: string;
  source: string;
  include_images: boolean;
  last_n: number;
}) {
  const base = getBackendUrl();
  const qs = new URLSearchParams({
    camera_label: params.camera_label,
    source: params.source,
    include_images: String(params.include_images),
    last_n: String(params.last_n)
  });

  const url = `${base}/report/pdf?${qs.toString()}`;
  const res = await fetch(url);

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`PDF download failed: ${res.status} ${text}`);
  }

  const blob = await res.blob();

  const cd = res.headers.get("content-disposition") || "";
  const m = cd.match(/filename="([^"]+)"/i);
  const filename = m?.[1] || `parking_report_${params.camera_label}_${params.source}.pdf`;

  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}

export function MetricsPanel(props: {
  cameras: string[];
  selectedCamera: string;
  onSelectedCameraChange: (v: string) => void;
  points: Point[];
}) {
  const { cameras, selectedCamera, onSelectedCameraChange, points } = props;

  const [lastN, setLastN] = useState<number>(120); // последние N точек для графиков

  // Параметры PDF
  const [pdfCamera, setPdfCamera] = useState<string>("all");
  const [pdfIncludeImages, setPdfIncludeImages] = useState<boolean>(true);
  const [pdfLastN, setPdfLastN] = useState<number>(100000);
  const [pdfSource, setPdfSource] = useState<string>("simulation");
  const [pdfLoading, setPdfLoading] = useState<boolean>(false);
  const [pdfErr, setPdfErr] = useState<string>("");

  const filtered = useMemo(() => {
    const arr = selectedCamera ? points.filter((p) => p.camera_label === selectedCamera) : points;
    const out = lastN > 0 ? arr.slice(-lastN) : arr;
    return out.map((p) => ({ ...p, t: fmtTime(p.ts_ms) }));
  }, [points, selectedCamera, lastN]);

  const agg = useMemo(() => {
    const map = new Map<number, { ts_ms: number; total: number; occupied: number }>();
    for (const p of points) {
      const key = p.ts_ms;
      const cur = map.get(key) || { ts_ms: key, total: 0, occupied: 0 };
      cur.total += p.total || 0;
      cur.occupied += p.occupied || 0;
      map.set(key, cur);
    }
    const arr = Array.from(map.values())
      .sort((a, b) => a.ts_ms - b.ts_ms)
      .map((x) => ({
        ts_ms: x.ts_ms,
        t: fmtTime(x.ts_ms),
        occupancy_percent: x.total > 0 ? (x.occupied / x.total) * 100 : 0
      }));

    return lastN > 0 ? arr.slice(-lastN) : arr;
  }, [points, lastN]);

  async function onDownloadPdf() {
    setPdfErr("");
    setPdfLoading(true);
    try {
      await downloadPdf({
        camera_label: pdfCamera,
        source: pdfSource,
        include_images: pdfIncludeImages,
        last_n: pdfLastN
      });
    } catch (e: any) {
      setPdfErr(e?.message || "Не удалось скачать PDF");
    } finally {
      setPdfLoading(false);
    }
  }

  return (
    <div style={{ border: "1px solid #eee", borderRadius: 16, padding: 16, background: "#fafafa" }}>
      <h2 style={{ margin: "0 0 10px 0" }}>Экран C — Метрики</h2>

      {/* Управление графиками */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ display: "grid", gap: 6, minWidth: 240 }}>
          <div style={{ fontSize: 12, color: "#444" }}>Камера для графика</div>
          <select
            value={selectedCamera}
            onChange={(e) => onSelectedCameraChange(e.target.value)}
            style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", background: "white" }}
          >
            {cameras.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "grid", gap: 6 }}>
          <div style={{ fontSize: 12, color: "#444" }}>Диапазон (графики)</div>
          <select
            value={String(lastN)}
            onChange={(e) => setLastN(Number(e.target.value))}
            style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", background: "white" }}
          >
            <option value="60">последние 60</option>
            <option value="120">последние 120</option>
            <option value="300">последние 300</option>
            <option value="0">всё за запуск</option>
          </select>
        </label>

        <div style={{ fontSize: 12, color: "#666" }}>
          Точек собрано: <b>{points.length}</b>
        </div>
      </div>

      {/* PDF отчёт */}
      <div style={{ marginTop: 12, border: "1px solid #eee", borderRadius: 12, padding: 12, background: "#fff" }}>
        <div style={{ fontSize: 12, color: "#666", marginBottom: 8 }}>PDF отчёт</div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
          <label style={{ display: "grid", gap: 6, minWidth: 240 }}>
            <div style={{ fontSize: 12, color: "#444" }}>camera_label</div>
            <select
              value={pdfCamera}
              onChange={(e) => setPdfCamera(e.target.value)}
              style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", background: "white" }}
            >
              <option value="all">all</option>
              {cameras.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "grid", gap: 6, minWidth: 160 }}>
            <div style={{ fontSize: 12, color: "#444" }}>source</div>
            <select
              value={pdfSource}
              onChange={(e) => setPdfSource(e.target.value)}
              style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", background: "white" }}
            >
              <option value="simulation">simulation</option>
              <option value="interactive">interactive</option>
            </select>
          </label>

          <label style={{ display: "grid", gap: 6, minWidth: 160 }}>
            <div style={{ fontSize: 12, color: "#444" }}>last_n</div>
            <input
              type="number"
              value={pdfLastN}
              onChange={(e) => setPdfLastN(Number(e.target.value || 0))}
              style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", background: "white" }}
            />
          </label>

          <label style={{ display: "flex", gap: 8, alignItems: "center", paddingBottom: 6 }}>
            <input
              type="checkbox"
              checked={pdfIncludeImages}
              onChange={(e) => setPdfIncludeImages(e.target.checked)}
            />
            <span style={{ fontSize: 13 }}>include_images</span>
          </label>

          <button
            onClick={onDownloadPdf}
            disabled={pdfLoading}
            style={{
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px solid #ddd",
              background: pdfLoading ? "#f0f0f0" : "white",
              cursor: pdfLoading ? "not-allowed" : "pointer",
              fontWeight: 700
            }}
          >
            {pdfLoading ? "Готовлю PDF..." : "Скачать PDF"}
          </button>
        </div>

        {pdfErr ? <div style={{ color: "#b00020", fontSize: 13, marginTop: 8 }}>{pdfErr}</div> : null}
      </div>

      {/* Графики */}
      <div style={{ height: 280, marginTop: 14, border: "1px solid #eee", borderRadius: 12, background: "#fff" }}>
        <div style={{ padding: "10px 12px", fontSize: 12, color: "#666" }}>
          occupancy_percent по камере: <b>{selectedCamera}</b>
        </div>
        <div style={{ height: 230, padding: "0 8px 8px 8px" }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={filtered}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="t" minTickGap={24} />
              <YAxis domain={[0, 100]} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="occupancy_percent" name="occupancy%" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ height: 280, marginTop: 14, border: "1px solid #eee", borderRadius: 12, background: "#fff" }}>
        <div style={{ padding: "10px 12px", fontSize: 12, color: "#666" }}>
          Вся парковка (aggregate(occupied)/aggregate(total)*100)
        </div>
        <div style={{ height: 230, padding: "0 8px 8px 8px" }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={agg}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="t" minTickGap={24} />
              <YAxis domain={[0, 100]} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="occupancy_percent" name="parking occupancy%" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
