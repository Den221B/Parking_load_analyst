"use client";

import React from "react";

export type TabKey = "interactive" | "simulation" | "metrics" | "monitoring";

export function TopTabs(props: {
  active: TabKey;
  onChange: (t: TabKey) => void;
  running: boolean;
  pointsCount: number;
}) {
  const { active, onChange, running, pointsCount } = props;

  const tabStyle = (isActive: boolean): React.CSSProperties => ({
    padding: "10px 14px",
    borderRadius: "14px 14px 0 0",
    border: "1px solid #ddd",
    borderBottom: isActive ? "1px solid transparent" : "1px solid #ddd",
    background: isActive ? "#fff" : "#f3f3f3",
    cursor: "pointer",
    fontWeight: 800,
    display: "flex",
    alignItems: "center",
    gap: 8
  });

  const badgeStyle: React.CSSProperties = {
    fontSize: 12,
    padding: "2px 8px",
    borderRadius: 999,
    border: "1px solid #ddd",
    background: "#fff",
    color: "#333",
    fontWeight: 700
  };

  return (
    <div style={{ display: "grid", gap: 0 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
        <button style={tabStyle(active === "interactive")} onClick={() => onChange("interactive")}>
          Интерактив
        </button>

        <button style={tabStyle(active === "simulation")} onClick={() => onChange("simulation")}>
          Симуляция
          <span
            style={{
              ...badgeStyle,
              borderColor: running ? "#8bd48b" : "#ddd",
              color: running ? "green" : "#333"
            }}
          >
            {running ? "RUNNING" : "STOPPED"}
          </span>
        </button>

        <button style={tabStyle(active === "metrics")} onClick={() => onChange("metrics")}>
          Метрики
          <span style={badgeStyle}>{pointsCount} pts</span>
        </button>

        <button style={tabStyle(active === "monitoring")} onClick={() => onChange("monitoring")}>
          Мониторинг
        </button>
      </div>

      <div
        style={{
          border: "1px solid #ddd",
          borderRadius: "0 16px 16px 16px",
          background: "#fff",
          padding: 12
        }}
      >
        {/* контейнер под контент — сам контент рендерится в page.tsx */}
        {/* тут просто рамка, чтобы вкладки выглядели как “браузер” */}
      </div>
    </div>
  );
}
