"use client";

import React from "react";

export function CameraSelector(props: {
  cameras: string[];
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  const { cameras, value, onChange, label } = props;

  return (
    <label style={{ display: "grid", gap: 6 }}>
      <div style={{ fontSize: 12, color: "#444" }}>{label ?? "Камера"}</div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          padding: "10px 12px",
          borderRadius: 10,
          border: "1px solid #ddd",
          background: "white"
        }}
      >
        {cameras.length === 0 ? (
          <option value="">(нет камер)</option>
        ) : (
          cameras.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))
        )}
      </select>
    </label>
  );
}
