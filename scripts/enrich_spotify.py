from __future__ import annotations

import argparse
import base64
import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "songscape.db"
TOKEN_URL = "https://accounts.spotify.com/api/token"
SEARCH_URL = "https://api.spotify.com/v1/search"


def request_json(request: Request) -> dict:
    with urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def access_token() -> str:
    client_id = os.environ.get("SPOTIFY_CLIENT_ID")
    client_secret = os.environ.get("SPOTIFY_CLIENT_SECRET")
    if not client_id or not client_secret:
        raise RuntimeError(
            "Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET locally before running this script."
        )
    credentials = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    request = Request(
        TOKEN_URL,
        data=b"grant_type=client_credentials",
        headers={
            "Authorization": f"Basic {credentials}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )
    return request_json(request)["access_token"]


def search_track(token: str, title: str, artist: str) -> dict | None:
    query = urlencode({"q": f"track:{title} artist:{artist}", "type": "track", "limit": 1})
    request = Request(SEARCH_URL + "?" + query, headers={"Authorization": f"Bearer {token}"})
    items = request_json(request).get("tracks", {}).get("items", [])
    return items[0] if items else None


def selected_tracks(connection: sqlite3.Connection, ids: list[int], limit: int, refresh: bool):
    conditions = []
    values: list[object] = []
    if ids:
        placeholders = ",".join("?" for _ in ids)
        conditions.append(f"t.track_id IN ({placeholders})")
        values.extend(ids)
    if not refresh:
        conditions.append("t.track_id NOT IN (SELECT track_id FROM spotify_metadata)")
    where = " WHERE " + " AND ".join(conditions) if conditions else ""
    query = f"SELECT t.track_id, t.title, t.artist FROM track AS t{where} ORDER BY t.best_peak_position, t.max_weeks_on_chart DESC LIMIT ?"
    values.append(limit)
    return connection.execute(query, values).fetchall()


def main() -> None:
    parser = argparse.ArgumentParser(description="Add Spotify metadata to selected Songscape tracks.")
    parser.add_argument("--track-id", type=int, action="append", default=[], help="Songscape track_id to enrich; may be repeated.")
    parser.add_argument("--limit", type=int, default=10, help="Maximum tracks to sync when no specific ID is given. Default: 10.")
    parser.add_argument("--refresh", action="store_true", help="Refresh records that already have Spotify metadata.")
    args = parser.parse_args()

    if args.limit < 1 or args.limit > 100:
        raise ValueError("--limit must be between 1 and 100.")
    if not DB_PATH.exists():
        raise RuntimeError("Run scripts/build_songscape_db.py first.")

    token = access_token()
    connection = sqlite3.connect(DB_PATH)
    tracks = selected_tracks(connection, args.track_id, args.limit, args.refresh)
    fetched_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    matched = 0
    missing = 0
    for track_id, title, artist in tracks:
        item = search_track(token, title, artist)
        if not item:
            missing += 1
            continue
        album = item.get("album", {})
        images = album.get("images", [])
        external_urls = item.get("external_urls", {})
        confidence = 1.0 if item.get("name", "").casefold() == title.casefold() else 0.7
        connection.execute(
            """
            INSERT OR REPLACE INTO spotify_metadata
            (track_id, spotify_id, album_name, album_release_date, popularity, duration_ms, cover_url, spotify_url, match_query, match_confidence, fetched_at_utc, raw_response_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                track_id,
                item.get("id"),
                album.get("name"),
                album.get("release_date"),
                item.get("popularity"),
                item.get("duration_ms"),
                images[0].get("url") if images else None,
                external_urls.get("spotify"),
                f"track:{title} artist:{artist}",
                confidence,
                fetched_at,
                json.dumps(item, ensure_ascii=False),
            ),
        )
        matched += 1
    connection.commit()
    connection.close()
    print(json.dumps({"requested": len(tracks), "matched": matched, "not_found": missing, "fetched_at_utc": fetched_at}, indent=2))


if __name__ == "__main__":
    main()