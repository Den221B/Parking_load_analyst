"use client";

import React, { useMemo, useState } from "react";
import type { Metrics } from "../lib/types";
import { startSimulation, stopSimulation } from "../lib/api";

function MetricsInline({ metrics }: { metrics: Metrics | null }) {
  if (!metrics) return <div style={{ fontSize: 12, color: "#666" }}>Нет данных</div>;
  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13 }}>
      <span>
        <b>total:</b> {metrics.total}
      </span>
      <span>
        <b>occupied:</b> {metrics.occupied}
      </span>
      <span>
        <b>free:</b> {metrics.free}
      </span>
      <span>
        <b>occupancy:</b> {metrics.occupancy_percent.toFixed(2)}%
      </span>
    </div>
  );
}

export function SimulationPanel(props: {
  cameras: string[];
  liveCamera: string;
  onLiveCameraChange: (v: string) => void;

  running: boolean;
  setRunning: (v: boolean) => void;

  frameCache: Record<string, { img: string; metrics: Metrics | null }>;
}) {
  const { cameras, liveCamera, onLiveCameraChange, running, setRunning, frameCache } = props;

  const [err, setErr] = useState<string>("");

  const liveMetrics = useMemo(() => frameCache[liveCamera]?.metrics ?? null, [frameCache, liveCamera]);
  const liveImage = useMemo(() => frameCache[liveCamera]?.img ?? "", [frameCache, liveCamera]);

  async function onStart() {
    setErr("");
    try {
      await startSimulation({ intervalSec: 5 });
    } catch (e: any) {
      setErr(e?.message || "Ошибка старта симуляции");
    }
  }

  async function onStop() {
    setErr("");
    try {
      await stopSimulation();
    } catch (e: any) {
      setErr(e?.message || "Ошибка остановки симуляции");
    }
  }

  return (
    <div style={{ border: "1px solid #eee", borderRadius: 16, padding: 16, background: "#fafafa" }}>
      <h2 style={{ margin: "0 0 10px 0" }}>Экран B — Симуляция дня (SSE)</h2>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button
          onClick={onStart}
          disabled={running}
          style={{
            padding: "10px 12px",
            borderRadius: 12,
            border: "1px solid #ddd",
            background: running ? "#f0f0f0" : "white",
            cursor: running ? "not-allowed" : "pointer",
            fontWeight: 600
          }}
        >
          Start
        </button>

        <button
          onClick={onStop}
          disabled={!running}
          style={{
            padding: "10px 12px",
            borderRadius: 12,
            border: "1px solid #ddd",
            background: !running ? "#f0f0f0" : "white",
            cursor: !running ? "not-allowed" : "pointer",
            fontWeight: 600
          }}
        >
          Stop
        </button>

        <div style={{ marginLeft: 8, fontSize: 13 }}>
          Статус:{" "}
          <span style={{ fontWeight: 800, color: running ? "green" : "#555" }}>
            {running ? "RUNNING" : "STOPPED"}
          </span>
        </div>
      </div>

      <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
        <label style={{ display: "grid", gap: 6, maxWidth: 360 }}>
          <div style={{ fontSize: 12, color: "#444" }}>Live-камера</div>
          <select
            value={liveCamera}
            onChange={(e) => onLiveCameraChange(e.target.value)}
            style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", background: "white" }}
          >
            {cameras.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        {err ? <div style={{ color: "#b00020", fontSize: 13 }}>{err}</div> : null}

        <div style={{ border: "1px solid #eee", borderRadius: 12, padding: 12, background: "#fff" }}>
          <div style={{ fontSize: 12, color: "#666", marginBottom: 6 }}>Live metrics</div>
          <MetricsInline metrics={liveMetrics} />
        </div>

        {liveImage ? (
          <img
            src={liveImage}
            alt="live annotated"
            style={{ width: "100%", maxWidth: 900, borderRadius: 12, border: "1px solid #eee" }}
          />
        ) : (
          <div style={{ fontSize: 12, color: "#666" }}>
            annotated_image нет/пустой для текущего кадра — просто не показываем.
          </div>
        )}
      </div>
    </div>
  );
}
