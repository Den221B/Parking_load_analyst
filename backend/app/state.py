import asyncio
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

camera_configs: Dict[str, Dict[str, Any]] = {}
runs: Dict[str, Dict[str, Any]] = {}
metrics: Dict[str, List[Dict[str, Any]]] = {}
latest_frame: Dict[str, Dict[str, Any]] = {}

subscribers: List[asyncio.Queue] = []

@dataclass
class SystemMetrics:
    """Accumulates operational metrics for the monitoring dashboard."""
    request_log: List[Dict[str, Any]] = field(default_factory=list)
    total_requests: int = 0
    total_errors: int = 0
    start_ts: float = field(default_factory=lambda: __import__("time").time())

    def record(self, entry: Dict[str, Any]):
        self.request_log.append(entry)
        self.total_requests += 1
        if entry.get("error"):
            self.total_errors += 1
        # keep last 5000 entries to avoid unbounded memory
        if len(self.request_log) > 5000:
            self.request_log = self.request_log[-5000:]

sys_metrics = SystemMetrics()

@dataclass
class SimulationState:
    running: bool = False
    task: Optional[asyncio.Task] = None
    interval_sec: float = 5.0
    cameras: List[str] = field(default_factory=list)

sim_state = SimulationState()
