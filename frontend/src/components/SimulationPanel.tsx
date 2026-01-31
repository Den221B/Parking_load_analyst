"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Metrics, Point, SseEvent } from "../lib/types";
import { getBackendUrl, startSimulation, stopSimulation } from "../lib/api";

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

  onPoint: (p: Point) => void;

  running: boolean;
  setRunning: (v: boolean) => void;
}) {
  const { cameras, liveCamera, onLiveCameraChange, onPoint, running, setRunning } = props;

  const [err, setErr] = useState<string>("");
  const [stale, setStale] = useState<boolean>(false);

  const [liveMetrics, setLiveMetrics] = useState<Metrics | null>(null);
  const [liveImage, setLiveImage] = useState<string>("");

  const esRef = useRef<EventSource | null>(null);

  const lastFrameAtRef = useRef<number>(0);
  const intervalSecRef = useRef<number>(5);

  const cacheRef = useRef<Record<string, { img: string; metrics: Metrics | null }>>({});

  const eventsUrl = useMemo(() => `${getBackendUrl()}/events`, []);

  useEffect(() => {
    const cached = cacheRef.current[liveCamera];
    if (cached) {
      setLiveMetrics(cached.metrics);
      setLiveImage(cached.img);
    } else {
      setLiveMetrics(null);
      setLiveImage("");
    }
  }, [liveCamera]);

  useEffect(() => {
    setErr("");

    const es = new EventSource(eventsUrl);
    esRef.current = es;

    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as SseEvent;

        if (data.type === "sim_status") {
          const isRunning = Boolean((data as any).running);
          setRunning(isRunning);


          if (!isRunning) {
            setStale(false);
          }
          return;
        }

        if (data.type === "frame") {
          const f = data as any;
          const cameraLabel = f.camera_label as string;

          lastFrameAtRef.current = Date.now();
          setStale(false);

          if (f.point) onPoint(f.point as Point);

          const m: Metrics | null = (f.result?.metrics ?? null) as Metrics | null;

          const imgObj = f.result?.annotated_image;
          const base64 = imgObj?.base64;
          const img =
            base64 && typeof base64 === "string" && base64.length > 0
              ? `data:${imgObj?.content_type || "image/jpeg"};base64,${base64}`
              : "";

          cacheRef.current[cameraLabel] = { img, metrics: m };

          if (cameraLabel === liveCamera) {
            setLiveMetrics(m);
            setLiveImage(img);
          }
          return;
        }

        if (data.type === "hello") {
          return;
        }
      } catch {
      }
    };

    es.onerror = () => {
      setErr("SSE соединение разорвано (events). Обычно само восстановится.");
    };

    return () => {
      es.close();
      esRef.current = null;
    };
  }, [eventsUrl, onPoint, setRunning, liveCamera]);

  useEffect(() => {
  const t = setInterval(() => {
    if (!running) return;

    const last = lastFrameAtRef.current;
    if (!last) return;

    const maxSilenceMs = intervalSecRef.current * 2 * 1000;

    if (Date.now() - last > maxSilenceMs) {
      setRunning(false);
      setStale(true);
    }
  }, 1000);

  return () => clearInterval(t);
}, [running, setRunning]);


  async function onStart() {
    setErr("");
    setStale(false);

    intervalSecRef.current = 5;

    lastFrameAtRef.current = 0;

    try {
      await startSimulation({ intervalSec: intervalSecRef.current });
    } catch (e: any) {
      setErr(e?.message || "Ошибка старта симуляции");
    }
  }

  async function onStop() {
    setErr("");
    setStale(false);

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

        {stale ? (
          <div style={{ color: "#b00020", fontSize: 13, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span>
              Нет новых кадров &gt; {intervalSecRef.current * 2}с — считаю, что симуляция закончилась.
            </span>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: "8px 10px",
                borderRadius: 10,
                border: "1px solid #ddd",
                background: "white",
                cursor: "pointer",
                fontWeight: 600
              }}
            >
              Переподключиться
            </button>
          </div>
        ) : null}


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
