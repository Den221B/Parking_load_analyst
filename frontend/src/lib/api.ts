import type { CamerasResponse, ProcessImageResponse, SystemMetricsResponse } from "./types";

export function getBackendUrl(): string {
  const url = process.env.NEXT_PUBLIC_BACKEND_URL;
  return url?.replace(/\/+$/, "") || "http://localhost:8001";
}

export async function fetchCameras(signal?: AbortSignal): Promise<string[]> {
  const res = await fetch(`${getBackendUrl()}/cameras`, { signal });
  if (!res.ok) throw new Error(`GET /cameras failed: ${res.status}`);
  const data = (await res.json()) as CamerasResponse;
  return data.cameras || [];
}

export async function processImage(args: {
  cameraLabel: string;
  file: File;
  paramsJson?: string;
}): Promise<ProcessImageResponse> {
  const fd = new FormData();
  fd.append("camera_label", args.cameraLabel);
  fd.append("image", args.file);
  if (args.paramsJson) fd.append("params_json", args.paramsJson);

  const res = await fetch(`${getBackendUrl()}/process_image`, {
    method: "POST",
    body: fd
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`POST /process_image failed: ${res.status} ${text}`);
  }
  return (await res.json()) as ProcessImageResponse;
}

export async function startSimulation(args?: {
  intervalSec?: number;
  camerasJson?: string;
}): Promise<void> {
  const fd = new FormData();
  if (args?.intervalSec != null) fd.append("interval_sec", String(args.intervalSec));
  if (args?.camerasJson) fd.append("cameras_json", args.camerasJson);

  const res = await fetch(`${getBackendUrl()}/simulation/start`, {
    method: "POST",
    body: fd
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`POST /simulation/start failed: ${res.status} ${text}`);
  }
}

export async function stopSimulation(): Promise<void> {
  const res = await fetch(`${getBackendUrl()}/simulation/stop`, { method: "POST" });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`POST /simulation/stop failed: ${res.status} ${text}`);
  }
}

export async function fetchSystemMetrics(signal?: AbortSignal): Promise<SystemMetricsResponse> {
  const res = await fetch(`${getBackendUrl()}/system_metrics?last_n=500`, { signal });
  if (!res.ok) throw new Error(`GET /system_metrics failed: ${res.status}`);
  return (await res.json()) as SystemMetricsResponse;
}
