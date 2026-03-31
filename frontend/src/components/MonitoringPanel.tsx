"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { SystemMetricsResponse } from "../lib/types";
import { fetchSystemMetrics } from "../lib/api";
import {
  LineChart, Line, BarChart, Bar, CartesianGrid, XAxis, YAxis,
  Tooltip, ResponsiveContainer, Legend, Cell
} from "recharts";

function fmtTime(ts_ms: number) {
  return new Date(ts_ms).toLocaleTimeString();
}

function fmtUptime(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function StatCard(props: { label: string; value: string; color?: string }) {
  return (
    <div style={{
      border: "1px solid #eee", borderRadius: 12, padding: 14, background: "#fff",
      display: "grid", gap: 4, minWidth: 120
    }}>
      <div style={{ fontSize: 12, color: "#666" }}>{props.label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: props.color || "#111" }}>{props.value}</div>
    </div>
  );
}

export function MonitoringPanel() {
  const [data, setData] = useState<SystemMetricsResponse | null>(null);
  const [err, setErr] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);

  const load = useCallback(async () => {
    try {
      setErr("");
      const d = await fetchSystemMetrics();
      setData(d);
    } catch (e: any) {
      setErr(e?.message || "Failed to load system metrics");
    }
  }, []);

  useEffect(() => {
    load();
    if (!autoRefresh) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load, autoRefresh]);

  // --- Latency over time chart ---
  const latencyTimeline = useMemo(() => {
    if (!data?.log) return [];
    return data.log.filter(e => !e.error).map(e => ({
      t: fmtTime(e.ts_ms),
      latency_ms: e.latency_ms,
      camera: e.camera_label,
    }));
  }, [data]);

  // --- Per-camera bar chart ---
  const cameraData = useMemo(() => {
    if (!data?.per_camera) return [];
    return Object.entries(data.per_camera)
      .map(([cam, stats]) => ({
        camera: cam,
        requests: stats.count,
        errors: stats.errors,
        avg_latency: stats.avg_latency_ms,
      }))
      .sort((a, b) => a.camera.localeCompare(b.camera));
  }, [data]);

  // --- Latency distribution (histogram-ish buckets) ---
  const latencyBuckets = useMemo(() => {
    if (!data?.log) return [];
    const lats = data.log.filter(e => !e.error).map(e => e.latency_ms);
    if (!lats.length) return [];
    const buckets = [
      { label: "<500ms", min: 0, max: 500, count: 0 },
      { label: "500-1s", min: 500, max: 1000, count: 0 },
      { label: "1-2s", min: 1000, max: 2000, count: 0 },
      { label: "2-5s", min: 2000, max: 5000, count: 0 },
      { label: ">5s", min: 5000, max: Infinity, count: 0 },
    ];
    for (const l of lats) {
      const b = buckets.find(b => l >= b.min && l < b.max);
      if (b) b.count++;
    }
    return buckets;
  }, [data]);

  const bucketColors = ["#27ae60", "#2ecc71", "#f39c12", "#e67e22", "#e74c3c"];

  return (
    <div style={{ border: "1px solid #eee", borderRadius: 16, padding: 16, background: "#fafafa" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Мониторинг системы</h2>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <input type="checkbox" checked={autoRefresh} onChange={e => setAutoRefresh(e.target.checked)} />
          auto-refresh (3s)
        </label>
        <button onClick={load} style={{
          padding: "6px 12px", borderRadius: 8, border: "1px solid #ddd",
          background: "#fff", cursor: "pointer", fontSize: 13
        }}>
          Обновить
        </button>
      </div>

      {err ? <div style={{ color: "#b00020", fontSize: 13, marginBottom: 8 }}>{err}</div> : null}

      {!data ? (
        <div style={{ color: "#666", fontSize: 13 }}>Загрузка...</div>
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {/* Summary cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
            <StatCard label="Uptime" value={fmtUptime(data.uptime_sec)} />
            <StatCard label="Всего запросов" value={String(data.total_requests)} />
            <StatCard label="Ошибки" value={String(data.total_errors)}
              color={data.total_errors > 0 ? "#e74c3c" : "#27ae60"} />
            <StatCard label="Avg latency" value={`${data.avg_latency_ms.toFixed(0)} ms`} />
            <StatCard label="P95 latency" value={`${data.p95_latency_ms.toFixed(0)} ms`}
              color={data.p95_latency_ms > 5000 ? "#e74c3c" : "#111"} />
          </div>

          {/* Latency timeline */}
          {latencyTimeline.length > 0 && (
            <div style={{ border: "1px solid #eee", borderRadius: 12, background: "#fff" }}>
              <div style={{ padding: "10px 12px", fontSize: 12, color: "#666" }}>
                Latency по запросам (ms)
              </div>
              <div style={{ height: 220, padding: "0 8px 8px 8px" }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={latencyTimeline}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="t" minTickGap={32} fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Line type="monotone" dataKey="latency_ms" name="latency (ms)"
                      dot={false} stroke="#e74c3c" strokeWidth={1.5} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {/* Per-camera requests + latency */}
            {cameraData.length > 0 && (
              <div style={{ border: "1px solid #eee", borderRadius: 12, background: "#fff" }}>
                <div style={{ padding: "10px 12px", fontSize: 12, color: "#666" }}>
                  Запросов по камерам
                </div>
                <div style={{ height: 220, padding: "0 8px 8px 8px" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cameraData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="camera" fontSize={11} angle={-30} textAnchor="end" height={50} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="requests" name="requests" fill="#3498db" />
                      <Bar dataKey="errors" name="errors" fill="#e74c3c" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Latency distribution */}
            {latencyBuckets.length > 0 && (
              <div style={{ border: "1px solid #eee", borderRadius: 12, background: "#fff" }}>
                <div style={{ padding: "10px 12px", fontSize: 12, color: "#666" }}>
                  Распределение latency
                </div>
                <div style={{ height: 220, padding: "0 8px 8px 8px" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={latencyBuckets}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="count" name="requests">
                        {latencyBuckets.map((_, i) => (
                          <Cell key={i} fill={bucketColors[i]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>

          {/* Per-camera avg latency table */}
          {cameraData.length > 0 && (
            <div style={{ overflow: "auto", border: "1px solid #eee", borderRadius: 12, background: "#fff" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: "#f7f7f7" }}>
                    <th style={{ textAlign: "left", padding: 10, borderBottom: "1px solid #eee" }}>Камера</th>
                    <th style={{ textAlign: "right", padding: 10, borderBottom: "1px solid #eee" }}>Запросов</th>
                    <th style={{ textAlign: "right", padding: 10, borderBottom: "1px solid #eee" }}>Ошибок</th>
                    <th style={{ textAlign: "right", padding: 10, borderBottom: "1px solid #eee" }}>Avg latency</th>
                  </tr>
                </thead>
                <tbody>
                  {cameraData.map(c => (
                    <tr key={c.camera}>
                      <td style={{ padding: 10, borderBottom: "1px solid #f0f0f0" }}>{c.camera}</td>
                      <td style={{ padding: 10, borderBottom: "1px solid #f0f0f0", textAlign: "right" }}>{c.requests}</td>
                      <td style={{ padding: 10, borderBottom: "1px solid #f0f0f0", textAlign: "right",
                        color: c.errors > 0 ? "#e74c3c" : "#666" }}>{c.errors}</td>
                      <td style={{ padding: 10, borderBottom: "1px solid #f0f0f0", textAlign: "right" }}>
                        {c.avg_latency.toFixed(0)} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
