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
