import asyncio
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

camera_configs: Dict[str, Dict[str, Any]] = {}
runs: Dict[str, Dict[str, Any]] = {}
metrics: Dict[str, List[Dict[str, Any]]] = {}
latest_frame: Dict[str, Dict[str, Any]] = {}

subscribers: List[asyncio.Queue] = []

@dataclass
class SimulationState:
    running: bool = False
    task: Optional[asyncio.Task] = None
    interval_sec: float = 5.0
    cameras: List[str] = field(default_factory=list)

sim_state = SimulationState()
