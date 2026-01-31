import csv
import json
from pathlib import Path
from typing import Any, Dict

from .state import camera_configs, metrics

def load_configs(config_dir: str, default_orig_size: Dict[str, int]):
    config_path = Path(config_dir)
    print(f"[CONFIG] loading from: {config_path.resolve()}")

    if not config_path.exists():
        print("[CONFIG] folder not found")
        return

    csv_paths = sorted(config_path.glob("*.csv"))
    print(f"[CONFIG] found {len(csv_paths)} csv files")

    for p in csv_paths:
        cam = p.stem  # camera1.csv -> camera1
        slots = []
        with p.open("r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                slots.append({
                    "slot_id": int(row["SlotId"]),
                    "x": int(row["X"]),
                    "y": int(row["Y"]),
                    "w": int(row["W"]),
                    "h": int(row["H"]),
                })

        slots_payload = {"orig_size": default_orig_size, "slots": slots}

        params = {}
        params_path = config_path / f"{cam}.params.json"
        if params_path.exists():
            params = json.loads(params_path.read_text(encoding="utf-8"))

        camera_configs[cam] = {"slots_payload": slots_payload, "params": params}
        metrics.setdefault(cam, [])

        print(f"[CONFIG] loaded {cam}: {len(slots)} slots")
