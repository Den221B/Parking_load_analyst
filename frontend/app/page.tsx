"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { fetchCameras } from "../src/lib/api";
import type { Point } from "../src/lib/types";

import { CameraSelector } from "../src/components/CameraSelector";
import { InteractivePanel } from "../src/components/InteractivePanel";
import { SimulationPanel } from "../src/components/SimulationPanel";
import { MetricsPanel } from "../src/components/MetricsPanel";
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

  function onPoint(p: Point) {
    setPoints((prev) => {
      const next = [...prev, p];
      if (next.length > 5000) return next.slice(-5000);
      return next;
    });
  }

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

            {/* Экран B: симуляция (селектор камеры уже внутри SimulationPanel) */}
            {activeTab === "simulation" ? (
              <SimulationPanel
                cameras={cameras}
                liveCamera={liveCamera}
                onLiveCameraChange={setLiveCamera}
                onPoint={onPoint}
                running={running}
                setRunning={setRunning}
              />
            ) : null}

            {/* Экран C: метрики (селектор камеры уже внутри MetricsPanel) */}
            {activeTab === "metrics" ? (
              <MetricsPanel
                cameras={cameras}
                selectedCamera={metricsCamera}
                onSelectedCameraChange={setMetricsCamera}
                points={points}
              />
            ) : null}
          </div>
        </div>
      </div>

      <div style={{ marginTop: 18, fontSize: 12, color: "#888" }}>
        Точки метрик копятся на фронте из SSE <code>frame.point</code> и остаются после Stop.
      </div>
    </div>
  );
}
