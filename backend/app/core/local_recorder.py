import json
from datetime import datetime
from pathlib import Path
from typing import Any, Optional


LOCAL_OUTPUT_DIR = Path(__file__).resolve().parents[2] / "local_outputs"


def _safe_stem(value: str) -> str:
    stem = Path(value).stem
    safe = "".join(char if char.isalnum() or char in ("-", "_", ".") else "_" for char in stem)
    return safe[:80] or "record"


def save_json_record(category: str, payload: Any, source_path: Optional[str] = None) -> Path:
    """Save a JSON-serializable record to the local output directory."""
    output_dir = LOCAL_OUTPUT_DIR / category
    output_dir.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    source_stem = _safe_stem(source_path) if source_path else category
    output_path = output_dir / f"{source_stem}_{timestamp}.json"

    if hasattr(payload, "model_dump"):
        payload = payload.model_dump(mode="json")
    elif hasattr(payload, "dict"):
        payload = payload.dict()

    output_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, default=str),
        encoding="utf-8",
    )
    return output_path
