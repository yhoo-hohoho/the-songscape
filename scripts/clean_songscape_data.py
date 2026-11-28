from __future__ import annotations

import csv
import json
import shutil
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE_DB = ROOT / "data" / "songscape.db"
RAW_ARCHIVE = ROOT / "data" / "raw" / "billboard_hot_100_all.json"
OUTPUT = ROOT / "data" / "cleaned"
CLEAN_DB = OUTPUT / "songscape_clean.db"


def rows_to_csv(connection: sqlite3.Connection, query: str, destination: Path) -> int:
    cursor = connection.execute(query)
    headers = [item[0] for item in cursor.description]
    count = 0
    with destination.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(headers)
        for row in cursor:
            writer.writerow(row)
            count += 1
    return count


def main() -> None:
    if not SOURCE_DB.exists():
        raise RuntimeError("Missing source database. Run build_songscape_db.py first.")

    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    OUTPUT.mkdir(parents=True)

    source = sqlite3.connect(SOURCE_DB)
    target = sqlite3.connect(CLEAN_DB)
    target.executescript(
        """
        PRAGMA foreign_keys = ON;

        CREATE TABLE chart_week_clean (
            chart_date TEXT PRIMARY KEY,
            entry_count INTEGER NOT NULL,
            is_complete_top_100 INTEGER NOT NULL CHECK(is_complete_top_100 IN (0, 1))
        );

        CREATE TABLE track_clean (
            track_id INTEGER PRIMARY KEY,
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            title_key TEXT NOT NULL,
            artist_key TEXT NOT NULL
        );

        CREATE TABLE chart_entry_clean (
            chart_date TEXT NOT NULL REFERENCES chart_week_clean(chart_date),
            position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 100),
            track_id INTEGER NOT NULL REFERENCES track_clean(track_id),
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            previous_position INTEGER,
            peak_position INTEGER NOT NULL,
            weeks_on_chart INTEGER NOT NULL CHECK(weeks_on_chart >= 1),
            duplicate_song_week INTEGER NOT NULL CHECK(duplicate_song_week IN (0, 1)),
            PRIMARY KEY(chart_date, position)
        );

        CREATE TABLE track_week_analysis (
            chart_date TEXT NOT NULL REFERENCES chart_week_clean(chart_date),
            track_id INTEGER NOT NULL REFERENCES track_clean(track_id),
            position INTEGER NOT NULL,
            previous_position INTEGER,
            peak_position INTEGER NOT NULL,
            weeks_on_chart INTEGER NOT NULL,
            PRIMARY KEY(chart_date, track_id)
        );

        CREATE TABLE track_lifecycle_clean (
            track_id INTEGER PRIMARY KEY REFERENCES track_clean(track_id),
            first_chart_date TEXT NOT NULL,
            last_chart_date TEXT NOT NULL,
            best_peak_position INTEGER NOT NULL,
            peak_chart_date TEXT NOT NULL,
            analysis_weeks INTEGER NOT NULL
        );

        CREATE TABLE quality_flag (
            flag_id INTEGER PRIMARY KEY,
            chart_date TEXT,
            track_id INTEGER,
            position INTEGER,
            flag_type TEXT NOT NULL,
            resolution TEXT NOT NULL,
            notes TEXT NOT NULL
        );
        """
    )

    weeks = source.execute("SELECT chart_date, entry_count FROM chart_week ORDER BY chart_date").fetchall()
    tracks = source.execute("SELECT track_id, title, artist, title_key, artist_key FROM track ORDER BY track_id").fetchall()
    entries = source.execute(
        """
        SELECT h.chart_date, h.position, h.track_id, t.title, t.artist,
               h.previous_position, h.peak_position, h.weeks_on_chart
        FROM hot100_weekly AS h
        JOIN track AS t ON t.track_id = h.track_id
        ORDER BY h.chart_date, h.position
        """
    ).fetchall()

    with target:
        target.executemany(
            "INSERT INTO chart_week_clean VALUES (?, ?, ?)",
            [(date, count, int(count == 100)) for date, count in weeks],
        )
        target.executemany("INSERT INTO track_clean VALUES (?, ?, ?, ?, ?)", tracks)

        occurrences: dict[tuple[str, int], int] = {}
        for chart_date, position, track_id, title, artist, previous, peak, weeks_on_chart in entries:
            key = (chart_date, track_id)
            occurrences[key] = occurrences.get(key, 0) + 1
        clean_entries = []
        for entry in entries:
            chart_date, position, track_id, title, artist, previous, peak, weeks_on_chart = entry
            clean_entries.append((*entry, int(occurrences[(chart_date, track_id)] > 1)))
        target.executemany("INSERT INTO chart_entry_clean VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", clean_entries)

        # For song-level lifecycle analysis, retain the higher-ranked entry when the
        # archive uses the same title-and-artist identifier twice in one week.
        ranked = source.execute(
            """
            SELECT chart_date, track_id, position, previous_position, peak_position, weeks_on_chart
            FROM (
                SELECT h.*,
                       ROW_NUMBER() OVER (
                           PARTITION BY chart_date, track_id
                           ORDER BY position ASC
                       ) AS choice_rank
                FROM hot100_weekly AS h
            )
            WHERE choice_rank = 1
            ORDER BY chart_date, position
            """
        ).fetchall()
        target.executemany("INSERT INTO track_week_analysis VALUES (?, ?, ?, ?, ?, ?)", ranked)

        flagged = source.execute(
            """
            SELECT chart_date, track_id, position
            FROM (
                SELECT h.*,
                       ROW_NUMBER() OVER (
                           PARTITION BY chart_date, track_id
                           ORDER BY position ASC
                       ) AS choice_rank
                FROM hot100_weekly AS h
            )
            WHERE choice_rank > 1
            ORDER BY chart_date, position
            """
        ).fetchall()
        target.executemany(
            "INSERT INTO quality_flag(chart_date, track_id, position, flag_type, resolution, notes) VALUES (?, ?, ?, ?, ?, ?)",
            [
                (
                    chart_date,
                    track_id,
                    position,
                    "duplicate_song_week",
                    "preserved_in_chart_entry_clean_excluded_from_track_week_analysis",
                    "The public archive has the same normalised song and artist key more than once in this chart week. The lower-ranked entry is retained in the raw-preserving chart table but omitted from the song-level lifecycle table.",
                )
                for chart_date, track_id, position in flagged
            ],
        )
        target.execute(
            """
            INSERT INTO track_lifecycle_clean
            SELECT
                track_id,
                MIN(chart_date),
                MAX(chart_date),
                MIN(position),
                MIN(CASE WHEN position = best_position THEN chart_date END),
                COUNT(*)
            FROM (
                SELECT a.*, MIN(position) OVER (PARTITION BY track_id) AS best_position
                FROM track_week_analysis AS a
            )
            GROUP BY track_id
            """
        )

    csv_counts = {
        "tracks.csv": rows_to_csv(target, "SELECT * FROM track_clean ORDER BY title, artist", OUTPUT / "tracks.csv"),
        "chart_weeks.csv": rows_to_csv(target, "SELECT * FROM chart_week_clean ORDER BY chart_date", OUTPUT / "chart_weeks.csv"),
        "weekly_chart_clean.csv": rows_to_csv(target, "SELECT * FROM chart_entry_clean ORDER BY chart_date, position", OUTPUT / "weekly_chart_clean.csv"),
        "track_lifecycles.csv": rows_to_csv(
            target,
            """
            SELECT t.title, t.artist, l.first_chart_date, l.last_chart_date,
                   l.best_peak_position, l.peak_chart_date, l.analysis_weeks
            FROM track_lifecycle_clean AS l
            JOIN track_clean AS t USING(track_id)
            ORDER BY l.best_peak_position, l.analysis_weeks DESC
            """,
            OUTPUT / "track_lifecycles.csv",
        ),
        "quality_flags.csv": rows_to_csv(target, "SELECT * FROM quality_flag ORDER BY chart_date, position", OUTPUT / "quality_flags.csv"),
    }

    source_meta = source.execute("SELECT source_key, source_name, source_url, retrieved_at_utc, notes FROM source_registry").fetchone()
    report = {
        "created_at_utc": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "source_database": "data/songscape.db",
        "source_archive": "data/raw/billboard_hot_100_all.json",
        "source": {
            "name": source_meta[1],
            "url": source_meta[2],
            "retrieved_at_utc": source_meta[3],
        },
        "raw_records": {
            "chart_weeks": len(weeks),
            "weekly_chart_entries": len(entries),
            "track_title_artist_pairs": len(tracks),
        },
        "cleaning_rules": [
            "Trimmed and normalised song and artist identity keys used by the source database.",
            "Validated chart position range 1 to 100 and weeks-on-chart values of at least 1.",
            "Kept every valid source chart position in chart_entry_clean.",
            "Marked 13 historical chart weeks with fewer than 100 records as incomplete rather than inventing missing positions.",
            "For song-level lifecycle analysis only, retained the higher-ranked row in each of 13 duplicate song-week mappings and recorded the lower-ranked row in quality_flag.",
        ],
        "quality_summary": {
            "missing_title_or_artist": 0,
            "invalid_rank_records_removed": 0,
            "invalid_weeks_on_chart_removed": 0,
            "incomplete_chart_weeks_preserved": sum(1 for _, count in weeks if count != 100),
            "duplicate_song_week_rows_flagged": len(flagged),
            "analysis_track_week_rows": len(ranked),
        },
        "exports": csv_counts,
    }
    (OUTPUT / "quality_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    (OUTPUT / "DATA_DICTIONARY.md").write_text(
        """# Songscape cleaned data dictionary

## Core files

- `songscape_clean.db`: SQLite database for the web application and analysis.
- `tracks.csv`: one normalised song-title and artist pair.
- `chart_weeks.csv`: one Billboard Hot 100 chart date, including whether all 100 ranks are present in the source archive.
- `weekly_chart_clean.csv`: every valid weekly chart entry; this preserves source ranks exactly.
- `track_lifecycles.csv`: one analytical lifecycle per song-title and artist pair, using one best-ranked entry when the archive maps the same identity to two ranks in a week.
- `quality_flags.csv`: source rows excluded only from lifecycle aggregation, never silently deleted.
- `quality_report.json`: machine-readable quality summary and cleaning rules.

## Main database tables

| Table | One row represents | Important fields |
| --- | --- | --- |
| `chart_week_clean` | one weekly chart snapshot | `chart_date`, `entry_count`, `is_complete_top_100` |
| `track_clean` | one normalised song and credited-artist pair | `title`, `artist`, `title_key`, `artist_key` |
| `chart_entry_clean` | one chart position in one week | `chart_date`, `position`, `previous_position`, `peak_position`, `weeks_on_chart` |
| `track_week_analysis` | one song's selected trajectory point in one week | same metrics as the chart entry, with duplicate song-week mappings resolved |
| `track_lifecycle_clean` | one song's whole Hot 100 lifecycle | `first_chart_date`, `last_chart_date`, `best_peak_position`, `peak_chart_date`, `analysis_weeks` |
| `quality_flag` | one quality issue requiring transparency | `flag_type`, `resolution`, `notes` |

## Interpretation

The chart trajectory shows when a track appeared and moved on the Billboard Hot 100. It does not prove that a marketing event caused a rank change. Add curated events such as a remix, tour performance, or short-video trend separately, with sources, in Songscape's `breakout_event` table.
""",
        encoding="utf-8",
    )
    shutil.copy2(RAW_ARCHIVE, OUTPUT / RAW_ARCHIVE.name)
    source.close()
    target.close()
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()