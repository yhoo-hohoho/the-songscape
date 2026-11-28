from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

from build_songscape_db import RAW_DIR, SOURCE_URL, download_archive, load_database


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    active = RAW_DIR / "billboard_hot_100_all.json"
    staged = RAW_DIR / "billboard_hot_100_latest.json"
    history = RAW_DIR / "history"

    download_archive(staged)
    payload = json.loads(staged.read_text(encoding="utf-8"))
    if not isinstance(payload, list) or not payload:
        raise ValueError("Downloaded archive is not a non-empty list.")
    if not all("date" in item and "data" in item for item in payload):
        raise ValueError("Downloaded archive is missing expected chart fields.")

    if active.exists():
        history.mkdir(exist_ok=True)
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        shutil.copy2(active, history / f"billboard_hot_100_all_{timestamp}.json")
    staged.replace(active)
    manifest = load_database(active)
    manifest["update_source"] = SOURCE_URL
    manifest["archive_latest_chart_date"] = max(item["date"] for item in payload)
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()