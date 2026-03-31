export type CamerasResponse = { cameras: string[] };

export type Metrics = {
  total: number;
  occupied: number;
  free: number;
  occupancy_percent: number;
};

export type AnnotatedImage = {
  content_type: string;
  base64: string;
};

export type PerSlot = {
  slot_id: string | number;
  occupied: boolean;
  score?: number;
};

export type ProcessImageResponse = {
  result: {
    metrics: Metrics;
    annotated_image?: AnnotatedImage | null;
    per_slot?: PerSlot[];
  };
};

export type Point = {
  ts_ms: number;
  camera_label: string;
  total: number;
  occupied: number;
  free: number;
  occupancy_percent: number;
  latency_ms?: number;
};

export type SystemMetricsResponse = {
  total_requests: number;
  total_errors: number;
  uptime_sec: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  per_camera: Record<string, { count: number; errors: number; avg_latency_ms: number }>;
  log: Array<{ ts_ms: number; camera_label: string; latency_ms: number; source: string; error: boolean }>;
};

export type SseHello = { type: "hello"; cameras?: string[] };
export type SseSimStatus = { type: "sim_status"; running: boolean };
export type SseFrame = {
  type: "frame";
  camera_label: string;
  point?: Point;
  result?: {
    metrics?: Metrics;
    annotated_image?: AnnotatedImage | null;
    per_slot?: PerSlot[];
  };
};

export type SseEvent = SseHello | SseSimStatus | SseFrame | { type: string; [k: string]: any };
