from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
RAW_DIR = DATA_DIR / "raw"
DB_PATH = DATA_DIR / "songscape.db"
SOURCE_URL = "https://raw.githubusercontent.com/mhollingshead/billboard-hot-100/main/all.json"


def normalise(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).casefold()
    value = "".join(char for char in value if not unicodedata.combining(char))
    value = re.sub(r"[^a-z0-9]+", " ", value)
    return " ".join(value.split())


def download_archive(destination: Path) -> None:
    request = Request(SOURCE_URL, headers={"User-Agent": "Songscape-Course-Project/1.0"})
    with urlopen(request, timeout=120) as response:
        destination.write_bytes(response.read())


def create_schema(connection: sqlite3.Connection) -> None:
    connection.executescript(
        """
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS source_registry (
            source_key TEXT PRIMARY KEY,
            source_name TEXT NOT NULL,
            source_url TEXT NOT NULL,
            retrieved_at_utc TEXT NOT NULL,
            notes TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chart_week (
            chart_date TEXT PRIMARY KEY,
            entry_count INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS track (
            track_id INTEGER PRIMARY KEY,
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            title_key TEXT NOT NULL,
            artist_key TEXT NOT NULL,
            first_chart_date TEXT NOT NULL,
            last_chart_date TEXT NOT NULL,
            best_peak_position INTEGER NOT NULL,
            peak_chart_date TEXT NOT NULL,
            max_weeks_on_chart INTEGER NOT NULL,
            chart_appearances INTEGER NOT NULL,
            UNIQUE(title_key, artist_key)
        );

        CREATE TABLE IF NOT EXISTS hot100_weekly (
            chart_date TEXT NOT NULL REFERENCES chart_week(chart_date),
            track_id INTEGER NOT NULL REFERENCES track(track_id),
            position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 100),
            previous_position INTEGER,
            peak_position INTEGER NOT NULL,
            weeks_on_chart INTEGER NOT NULL,
            PRIMARY KEY(chart_date, position)
        );

        CREATE INDEX IF NOT EXISTS idx_hot100_track_date
        ON hot100_weekly(track_id, chart_date);

        CREATE TABLE IF NOT EXISTS spotify_metadata (
            track_id INTEGER PRIMARY KEY REFERENCES track(track_id),
            spotify_id TEXT UNIQUE,
            album_name TEXT,
            album_release_date TEXT,
            popularity INTEGER,
            duration_ms INTEGER,
            cover_url TEXT,
            spotify_url TEXT,
            match_query TEXT,
            match_confidence REAL,
            fetched_at_utc TEXT,
            raw_response_json TEXT
        );

        CREATE TABLE IF NOT EXISTS breakout_event (
            event_id INTEGER PRIMARY KEY,
            track_id INTEGER NOT NULL REFERENCES track(track_id),
            event_date TEXT,
            event_type TEXT NOT NULL,
            event_label TEXT NOT NULL,
            source_url TEXT,
            notes TEXT
        );

        CREATE VIEW IF NOT EXISTS breakout_profile AS
        SELECT
            t.track_id,
            t.title,
            t.artist,
            t.first_chart_date,
            t.last_chart_date,
            t.best_peak_position,
            t.peak_chart_date,
            t.max_weeks_on_chart,
            t.chart_appearances,
            s.album_name,
            s.album_release_date,
            s.popularity,
            s.cover_url,
            s.spotify_url
        FROM track AS t
        LEFT JOIN spotify_metadata AS s ON s.track_id = t.track_id;
        """
    )


def load_database(archive_path: Path) -> dict[str, int]:
    charts = json.loads(archive_path.read_text(encoding="utf-8"))
    if not isinstance(charts, list) or not charts:
        raise ValueError("The archive does not contain a non-empty chart list.")

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if DB_PATH.exists():
        DB_PATH.unlink()

    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    create_schema(connection)
    retrieved_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    connection.execute(
        "INSERT INTO source_registry VALUES (?, ?, ?, ?, ?)",
        (
            "billboard_hot_100_archive",
            "mhollingshead/billboard-hot-100",
            SOURCE_URL,
            retrieved_at,
            "Public GitHub archive of weekly Billboard Hot 100 chart snapshots; use for this non-commercial course project with source attribution.",
        ),
    )

    track_ids: dict[tuple[str, str], int] = {}
    stats: dict[int, dict[str, object]] = {}
    weekly_rows: list[tuple[str, int, int, int | None, int, int]] = []
    chart_rows: list[tuple[str, int]] = []

    for chart in charts:
        chart_date = chart["date"]
        entries = chart["data"]
        chart_rows.append((chart_date, len(entries)))
        for entry in entries:
            title = entry["song"].strip()
            artist = entry["artist"].strip()
            key = (normalise(title), normalise(artist))
            track_id = track_ids.get(key)
            if track_id is None:
                track_id = len(track_ids) + 1
                track_ids[key] = track_id
                stats[track_id] = {
                    "title": title,
                    "artist": artist,
                    "title_key": key[0],
                    "artist_key": key[1],
                    "first_date": chart_date,
                    "last_date": chart_date,
                    "best_peak": entry["this_week"],
                    "peak_date": chart_date,
                    "max_weeks": entry["weeks_on_chart"],
                    "appearances": 0,
                }
            item = stats[track_id]
            item["last_date"] = chart_date
            item["appearances"] = int(item["appearances"]) + 1
            position = entry["this_week"]
            if position < int(item["best_peak"]):
                item["best_peak"] = position
                item["peak_date"] = chart_date
            item["max_weeks"] = max(int(item["max_weeks"]), entry["weeks_on_chart"])
            weekly_rows.append(
                (
                    chart_date,
                    track_id,
                    position,
                    entry.get("last_week"),
                    entry["peak_position"],
                    entry["weeks_on_chart"],
                )
            )

    track_rows = [
        (
            track_id,
            item["title"],
            item["artist"],
            item["title_key"],
            item["artist_key"],
            item["first_date"],
            item["last_date"],
            item["best_peak"],
            item["peak_date"],
            item["max_weeks"],
            item["appearances"],
        )
        for track_id, item in stats.items()
    ]
    with connection:
        connection.executemany("INSERT INTO chart_week VALUES (?, ?)", chart_rows)
        connection.executemany(
            "INSERT INTO track VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            track_rows,
        )
        connection.executemany(
            "INSERT INTO hot100_weekly VALUES (?, ?, ?, ?, ?, ?)", weekly_rows
        )

    manifest = {
        "source": SOURCE_URL,
        "retrieved_at_utc": retrieved_at,
        "archive_sha256": hashlib.sha256(archive_path.read_bytes()).hexdigest(),
        "chart_weeks": len(chart_rows),
        "chart_entries": len(weekly_rows),
        "unique_title_artist_pairs": len(track_rows),
        "database": str(DB_PATH.relative_to(ROOT)).replace("\\", "/"),
    }
    (DATA_DIR / "source_manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )
    connection.close()
    return manifest


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    archive_path = RAW_DIR / "billboard_hot_100_all.json"
    if not archive_path.exists():
        print("Downloading Billboard Hot 100 archive...")
        download_archive(archive_path)
    print("Building SQLite database...")
    manifest = load_database(archive_path)
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Database build failed: {error}", file=sys.stderr)
        raise
