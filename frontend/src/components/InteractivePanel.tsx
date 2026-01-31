"use client";

import React, { useMemo, useState } from "react";
import type { ProcessImageResponse } from "../lib/types";
import { processImage } from "../lib/api";

function MetricsView({ metrics }: { metrics: any }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
      {[
        ["total", metrics?.total],
        ["occupied", metrics?.occupied],
        ["free", metrics?.free],
        ["occupancy%", metrics?.occupancy_percent]
      ].map(([k, v]) => (
        <div
          key={String(k)}
          style={{
            border: "1px solid #eee",
            borderRadius: 12,
            padding: 12,
            background: "#fff"
          }}
        >
          <div style={{ fontSize: 12, color: "#666" }}>{k}</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>
            {typeof v === "number" ? (k === "occupancy%" ? `${v.toFixed(2)}%` : v) : "—"}
          </div>
        </div>
      ))}
    </div>
  );
}

export function InteractivePanel(props: { cameraLabel: string; disabled?: boolean }) {
  const { cameraLabel, disabled } = props;

  const [file, setFile] = useState<File | null>(null);
  const [paramsJson, setParamsJson] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string>("");
  const [data, setData] = useState<ProcessImageResponse | null>(null);

  const annotatedSrc = useMemo(() => {
    const img = data?.result?.annotated_image;
    if (!img?.base64) return "";
    const ct = img.content_type || "image/jpeg";
    return `data:${ct};base64,${img.base64}`;
  }, [data]);

  async function onProcess() {
    setErr("");
    setData(null);

    if (!cameraLabel) return setErr("Выберите камеру.");
    if (!file) return setErr("Загрузите изображение.");

    setLoading(true);
    try {
      const res = await processImage({
        cameraLabel,
        file,
        paramsJson: paramsJson.trim() ? paramsJson.trim() : undefined
      });
      setData(res);
    } catch (e: any) {
      setErr(e?.message || "Ошибка обработки");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ border: "1px solid #eee", borderRadius: 16, padding: 16, background: "#fafafa" }}>
      <h2 style={{ margin: "0 0 10px 0" }}>Экран A — Интерактив</h2>

      <div style={{ display: "grid", gap: 10 }}>
        <label style={{ display: "grid", gap: 6 }}>
          <div style={{ fontSize: 12, color: "#444" }}>Upload image (jpg/png)</div>
          <input
            type="file"
            accept="image/png,image/jpeg"
            disabled={disabled || loading}
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </label>

        <label style={{ display: "grid", gap: 6 }}>
          <div style={{ fontSize: 12, color: "#444" }}>params_json (опционально)</div>
          <textarea
            value={paramsJson}
            disabled={disabled || loading}
            onChange={(e) => setParamsJson(e.target.value)}
            placeholder='{"threshold": 0.5}'
            rows={3}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #ddd", fontFamily: "monospace" }}
          />
        </label>

        <button
          onClick={onProcess}
          disabled={disabled || loading}
          style={{
            padding: "10px 12px",
            borderRadius: 12,
            border: "1px solid #ddd",
            background: loading ? "#f0f0f0" : "white",
            cursor: loading ? "not-allowed" : "pointer",
            fontWeight: 600
          }}
        >
          {loading ? "Обработка..." : "Обработать"}
        </button>

        {err ? <div style={{ color: "#b00020", fontSize: 13 }}>{err}</div> : null}

        {data?.result?.metrics ? (
          <div style={{ display: "grid", gap: 12 }}>
            <MetricsView metrics={data.result.metrics} />

            {annotatedSrc ? (
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ fontSize: 12, color: "#444" }}>annotated image</div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={annotatedSrc}
                  alt="annotated"
                  style={{ width: "100%", maxWidth: 900, borderRadius: 12, border: "1px solid #eee" }}
                />
              </div>
            ) : (
              <div style={{ fontSize: 12, color: "#666" }}>
                annotated_image отсутствует или пустой — это ок для MVP.
              </div>
            )}

            {data.result.per_slot?.length ? (
              <div style={{ overflow: "auto", border: "1px solid #eee", borderRadius: 12, background: "#fff" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: "#f7f7f7" }}>
                      <th style={{ textAlign: "left", padding: 10, borderBottom: "1px solid #eee" }}>slot_id</th>
                      <th style={{ textAlign: "left", padding: 10, borderBottom: "1px solid #eee" }}>occupied</th>
                      <th style={{ textAlign: "left", padding: 10, borderBottom: "1px solid #eee" }}>score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.result.per_slot.map((s, idx) => (
                      <tr key={idx}>
                        <td style={{ padding: 10, borderBottom: "1px solid #f0f0f0" }}>{String(s.slot_id)}</td>
                        <td style={{ padding: 10, borderBottom: "1px solid #f0f0f0" }}>
                          {s.occupied ? "true" : "false"}
                        </td>
                        <td style={{ padding: 10, borderBottom: "1px solid #f0f0f0" }}>
                          {typeof s.score === "number" ? s.score.toFixed(4) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
