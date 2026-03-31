"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { fetchCameras, getBackendUrl } from "../src/lib/api";
import type { Metrics, Point, SseEvent } from "../src/lib/types";

import { CameraSelector } from "../src/components/CameraSelector";
import { InteractivePanel } from "../src/components/InteractivePanel";
import { SimulationPanel } from "../src/components/SimulationPanel";
import { MetricsPanel } from "../src/components/MetricsPanel";
import { MonitoringPanel } from "../src/components/MonitoringPanel";
import { TopTabs, type TabKey } from "../src/components/TopTabs";

export default function Page() {
  const [cameras, setCameras] = useState<string[]>([]);

  // состояния выбора камеры по вкладкам
  const [selectedCameraA, setSelectedCameraA] = useState<string>(""); // интерактив
  const [liveCamera, setLiveCamera] = useState<string>(""); // симуляция
  const [metricsCamera, setMetricsCamera] = useState<string>(""); // метрики

  const [running, setRunning] = useState<boolean>(false);
  const [points, setPoints] = useState<Point[]>([]);
  const [err, setErr] = useState<string>("");

  const [activeTab, setActiveTab] = useState<TabKey>("interactive");

  // --- SSE frame cache (lifted from SimulationPanel) ---
  const [frameCache, setFrameCache] = useState<
    Record<string, { img: string; metrics: Metrics | null }>
  >({});
  const lastFrameAtRef = useRef<number>(0);

  const backendUrl = useMemo(
    () => process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8001",
    []
  );

  useEffect(() => {
    const ac = new AbortController();
    (async () => {
      try {
        setErr("");
        const cams = await fetchCameras(ac.signal);
        setCameras(cams);

        const first = cams[0] || "";
        setSelectedCameraA((v) => v || first);
        setLiveCamera((v) => v || first);
        setMetricsCamera((v) => v || first);
      } catch (e: any) {
        setErr(e?.message || "Не удалось загрузить камеры");
      }
    })();
    return () => ac.abort();
  }, []);

  // --- Global SSE connection (always alive) ---
  const liveCameraRef = useRef(liveCamera);
  liveCameraRef.current = liveCamera;

  useEffect(() => {
    const eventsUrl = `${getBackendUrl()}/events`;
    const es = new EventSource(eventsUrl);

    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as SseEvent;

        if (data.type === "sim_status") {
          const isRunning = Boolean((data as any).running);
          setRunning(isRunning);
          return;
        }

        if (data.type === "frame") {
          const f = data as any;
          const cameraLabel = f.camera_label as string;

          lastFrameAtRef.current = Date.now();

          // accumulate points
          if (f.point) {
            const p = f.point as Point;
            setPoints((prev) => {
              const next = [...prev, p];
              return next.length > 5000 ? next.slice(-5000) : next;
            });
          }

          // update frame cache
          const m: Metrics | null = (f.result?.metrics ?? null) as Metrics | null;
          const imgObj = f.result?.annotated_image;
          const base64 = imgObj?.base64;
          const img =
            base64 && typeof base64 === "string" && base64.length > 0
              ? `data:${imgObj?.content_type || "image/jpeg"};base64,${base64}`
              : "";

          setFrameCache((prev) => ({
            ...prev,
            [cameraLabel]: { img, metrics: m },
          }));
          return;
        }
      } catch {}
    };

    es.onerror = () => {
      // EventSource auto-reconnects
    };

    return () => es.close();
  }, []);

  // --- stale detection ---
  useEffect(() => {
    const t = setInterval(() => {
      if (!running) return;
      const last = lastFrameAtRef.current;
      if (!last) return;
      if (Date.now() - last > 10_000) {
        setRunning(false);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [running]);

  // авто-переход на симуляцию при старте
  const prevRunningRef = useRef<boolean>(false);
  useEffect(() => {
    const prev = prevRunningRef.current;
    prevRunningRef.current = running;

    if (!prev && running) {
      setActiveTab("simulation");
    }
  }, [running]);

  return (
    <div style={{ padding: 18, maxWidth: 1100, margin: "0 auto" }}>
      <h1 style={{ margin: "6px 0 4px 0" }}>Parking MVP</h1>
      <div style={{ fontSize: 13, color: "#666", marginBottom: 14 }}>
        BACKEND: <b>{backendUrl}</b>
      </div>

      {err ? (
        <div
          style={{
            padding: 12,
            border: "1px solid #ffd6d6",
            background: "#fff5f5",
            borderRadius: 12,
            marginBottom: 12,
            color: "#b00020"
          }}
        >
          {err}
        </div>
      ) : null}

      <div style={{ position: "relative" }}>
        <TopTabs active={activeTab} onChange={setActiveTab} running={running} pointsCount={points.length} />

        <div
          style={{
            marginTop: -12,
            border: "1px solid #ddd",
            borderTop: "none",
            borderRadius: "0 16px 16px 16px",
            background: "#fff"
          }}
        >
          <div style={{ padding: 12 }}>
            {/* Экран A: выбор камеры + интерактив */}
            {activeTab === "interactive" ? (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ maxWidth: 360 }}>
                  <CameraSelector
                    cameras={cameras}
                    value={selectedCameraA}
                    onChange={setSelectedCameraA}
                    label="Камера (интерактив)"
                  />
                </div>
                <InteractivePanel cameraLabel={selectedCameraA} disabled={!selectedCameraA} />
              </div>
            ) : null}

            {/* Экран B: симуляция */}
            {activeTab === "simulation" ? (
              <SimulationPanel
                cameras={cameras}
                liveCamera={liveCamera}
                onLiveCameraChange={setLiveCamera}
                running={running}
                setRunning={setRunning}
                frameCache={frameCache}
              />
            ) : null}

            {/* Экран C: метрики */}
            {activeTab === "metrics" ? (
              <MetricsPanel
                cameras={cameras}
                selectedCamera={metricsCamera}
                onSelectedCameraChange={setMetricsCamera}
                points={points}
              />
            ) : null}

            {/* Экран D: мониторинг системы */}
            {activeTab === "monitoring" ? (
              <MonitoringPanel />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
