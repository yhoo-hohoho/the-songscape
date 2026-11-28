"""Serve Songscape and its local Billboard / Spotify data."""

from __future__ import annotations

import base64
import json
import os
import sqlite3
import sys
import threading
import time
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, quote, unquote, urlsplit
from urllib.request import Request, urlopen


APP_DIR = Path(__file__).resolve().parent
DATABASE = APP_DIR.parent / "data" / "songscape.db"
SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token"
SPOTIFY_API = "https://api.spotify.com/v1"
TOKEN: dict[str, Any] = {"value": None, "expires_at": 0.0}
SPOTIFY_CACHE: dict[int, dict[str, Any]] = {}
SPOTIFY_LOCK = threading.Lock()


def database() -> sqlite3.Connection:
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


def request_json(request: Request) -> dict[str, Any]:
    with urlopen(request, timeout=12) as response:
        return json.loads(response.read().decode("utf-8"))


def spotify_token() -> str | None:
    """Keep credentials on the server and cache the app token briefly."""
    client_id = os.environ.get("SPOTIFY_CLIENT_ID")
    client_secret = os.environ.get("SPOTIFY_CLIENT_SECRET")
    if not client_id or not client_secret:
        return None
    if TOKEN["value"] and time.time() < TOKEN["expires_at"]:
        return str(TOKEN["value"])
    credential = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    request = Request(
        SPOTIFY_TOKEN_URL,
        data=b"grant_type=client_credentials",
        headers={"Authorization": f"Basic {credential}", "Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        result = request_json(request)
    except Exception as error:
        print(f"Spotify token request unavailable: {type(error).__name__}", flush=True)
        return None
    token = result.get("access_token")
    if not token:
        return None
    TOKEN["value"] = token
    TOKEN["expires_at"] = time.time() + max(60, int(result.get("expires_in", 3600)) - 60)
    return str(token)


def spotify_request(path: str, token: str) -> dict[str, Any] | None:
    try:
        return request_json(Request(f"{SPOTIFY_API}{path}", headers={"Authorization": f"Bearer {token}"}))
    except Exception as error:
        print(f"Spotify metadata request unavailable: {type(error).__name__}", flush=True)
        return None


def spotify_metadata(track_id: int, title: str, artist: str, stored: dict[str, Any]) -> dict[str, Any]:
    raw_stored = stored.get("raw_response_json")
    if raw_stored:
        try:
            raw = json.loads(raw_stored)
            saved_track = raw.get("track") or {}
            saved_artist = raw.get("artist") or {}
            images = (saved_artist.get("images") or [])
            stored = {
                **stored,
                "artist_image_url": images[0].get("url") if images else None,
                "artist_genres": saved_artist.get("genres") or [],
                "explicit": saved_track.get("explicit"),
                "preview_url": saved_track.get("preview_url"),
            }
        except (TypeError, ValueError):
            pass
    cached = SPOTIFY_CACHE.get(track_id)
    if cached:
        return {**stored, **cached}
    token = spotify_token()
    if not token:
        return stored
    with SPOTIFY_LOCK:
        cached = SPOTIFY_CACHE.get(track_id)
        if cached:
            return {**stored, **cached}
        search = spotify_request(f"/search?q={quote(f'track:{title} artist:{artist}')}&type=track&limit=1", token)
        items = (search or {}).get("tracks", {}).get("items", [])
        if not items:
            return stored
        track = items[0]
        album = track.get("album") or {}
        images = album.get("images") or []
        artists = track.get("artists") or []
        primary_artist = artists[0] if artists else {}
        artist_profile = spotify_request(f"/artists/{primary_artist.get('id')}", token) if primary_artist.get("id") else {}
        artist_images = (artist_profile or {}).get("images") or []
        metadata = {
            "spotify_id": track.get("id"),
            "album_name": album.get("name"),
            "album_release_date": album.get("release_date"),
            "popularity": track.get("popularity"),
            "duration_ms": track.get("duration_ms"),
            "cover_url": images[0].get("url") if images else None,
            "spotify_url": (track.get("external_urls") or {}).get("spotify"),
            "artist_image_url": artist_images[0].get("url") if artist_images else None,
            "artist_genres": (artist_profile or {}).get("genres") or [],
            "explicit": track.get("explicit"),
            "preview_url": track.get("preview_url"),
            "spotify_runtime": True,
        }
        store_spotify_metadata(track_id, title, artist, track, artist_profile or {}, metadata)
        SPOTIFY_CACHE[track_id] = metadata
        return {**stored, **metadata}


def store_spotify_metadata(
    track_id: int,
    title: str,
    artist: str,
    spotify_track: dict[str, Any],
    spotify_artist: dict[str, Any],
    metadata: dict[str, Any],
) -> None:
    """Persist a successful server-side lookup for the next local session."""
    try:
        conn = database()
        try:
            conn.execute(
                """
                INSERT OR REPLACE INTO spotify_metadata
                (track_id, spotify_id, album_name, album_release_date, popularity, duration_ms,
                 cover_url, spotify_url, match_query, match_confidence, fetched_at_utc,
                 raw_response_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    track_id,
                    metadata.get("spotify_id"),
                    metadata.get("album_name"),
                    metadata.get("album_release_date"),
                    metadata.get("popularity"),
                    metadata.get("duration_ms"),
                    metadata.get("cover_url"),
                    metadata.get("spotify_url"),
                    f"track:{title} artist:{artist}",
                    1.0 if spotify_track.get("name", "").casefold() == title.casefold() else 0.7,
                    datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
                    json.dumps({"track": spotify_track, "artist": spotify_artist}, ensure_ascii=False),
                ),
            )
            conn.commit()
        finally:
            conn.close()
    except sqlite3.Error as error:
        print(f"Spotify metadata cache write unavailable: {type(error).__name__}", flush=True)


def public_spotify(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "status": "available" if row.get("spotify_id") or row.get("spotify_url") else "unavailable",
        "trackId": row.get("spotify_id"),
        "albumName": row.get("album_name"),
        "releaseDate": row.get("album_release_date"),
        "popularity": row.get("popularity"),
        "durationMs": row.get("duration_ms"),
        "imageUrl": row.get("cover_url"),
        "externalUrl": row.get("spotify_url"),
        "artistImageUrl": row.get("artist_image_url"),
        "genres": (row.get("artist_genres") or [])[:4],
        "explicit": row.get("explicit"),
        "previewUrl": row.get("preview_url"),
        "runtimeFetched": bool(row.get("spotify_runtime")),
    }


def search_tracks(query: str) -> dict[str, Any]:
    term = " ".join(query.split())
    if len(term) < 2:
        return {"query": term, "results": [], "total": 0}
    like = f"%{term.lower()}%"
    conn = database()
    try:
        rows = conn.execute(
            """
            SELECT t.track_id, t.title, t.artist, t.best_peak_position, t.max_weeks_on_chart,
                   t.first_chart_date, s.album_name, s.cover_url
            FROM track t LEFT JOIN spotify_metadata s ON s.track_id = t.track_id
            WHERE lower(t.title) LIKE ? OR lower(t.artist) LIKE ?
            ORDER BY CASE WHEN lower(t.title) = lower(?) THEN 0 ELSE 1 END,
                     CASE WHEN lower(t.artist) = lower(?) THEN 0 ELSE 1 END,
                     t.best_peak_position ASC, t.max_weeks_on_chart DESC, t.title ASC
            LIMIT 12
            """,
            (like, like, term, term),
        ).fetchall()
        results = [
            {
                "id": f"db-{row['track_id']}", "databaseId": row["track_id"], "title": row["title"],
                "artist": row["artist"], "peakRank": row["best_peak_position"],
                "weeks": row["max_weeks_on_chart"], "firstChartDate": row["first_chart_date"],
                "albumName": row["album_name"], "imageUrl": row["cover_url"],
            }
            for row in rows
        ]
        return {"query": term, "results": results, "total": len(results)}
    finally:
        conn.close()


def get_track(track_id: int) -> dict[str, Any] | None:
    conn = database()
    try:
        row = conn.execute(
            """
            SELECT t.track_id, t.title, t.artist, t.first_chart_date, t.last_chart_date,
                   t.best_peak_position, t.peak_chart_date, t.max_weeks_on_chart, t.chart_appearances,
                   s.spotify_id, s.album_name, s.album_release_date, s.popularity, s.duration_ms,
                   s.cover_url, s.spotify_url, s.raw_response_json
            FROM track t LEFT JOIN spotify_metadata s ON s.track_id = t.track_id WHERE t.track_id = ?
            """,
            (track_id,),
        ).fetchone()
        if not row:
            return None
        points = [dict(point) for point in conn.execute(
            """SELECT chart_date AS date, position AS rank, previous_position AS previousPosition,
                      peak_position AS peakPosition, weeks_on_chart AS weeksOnChart
               FROM hot100_weekly WHERE track_id = ? ORDER BY chart_date""",
            (track_id,),
        ).fetchall()]
        events = [
            {
                "date": event["event_date"],
                "label": event["event_label"],
                "detail": event["notes"] or f"Source-linked {event['event_type']} context.",
                "relation": "Verified public context supplied for this chart profile.",
                "sourceUrl": event["source_url"],
                "sourceLabel": "Public source",
            }
            for event in conn.execute(
                """SELECT event_date, event_type, event_label, source_url, notes
                   FROM breakout_event WHERE track_id = ? ORDER BY event_date, event_id""",
                (track_id,),
            ).fetchall()
        ]
        peak_index = next((index for index, point in enumerate(points) if point["rank"] == row["best_peak_position"]), 0)
        metadata = spotify_metadata(track_id, row["title"], row["artist"], dict(row))
        return {
            "id": f"db-{row['track_id']}", "databaseId": row["track_id"], "title": row["title"],
            "artist": row["artist"], "chartTitle": row["title"], "spotify": public_spotify(metadata),
            "chartPoints": points,
            "lifecycle": {
                "firstChartDate": row["first_chart_date"], "lastChartDate": row["last_chart_date"],
                "peakRank": row["best_peak_position"], "peakChartDate": row["peak_chart_date"],
                "weeksToPeak": peak_index, "totalWeeks": row["max_weeks_on_chart"],
                "chartAppearances": row["chart_appearances"],
            },
            "events": events,
            "sources": {"billboard": "mhollingshead/billboard-hot-100 public weekly archive", "spotify": "Spotify Web API metadata when available"},
        }
    finally:
        conn.close()


class SongscapeHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(APP_DIR), **kwargs)

    def send_json(self, status: HTTPStatus, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        path = urlsplit(self.path)
        if path.path == "/api/search":
            self.send_json(HTTPStatus.OK, search_tracks(parse_qs(path.query).get("q", [""])[0]))
            return
        if path.path.startswith("/api/track/"):
            raw_id = unquote(path.path.rsplit("/", 1)[-1]).removeprefix("db-")
            try:
                payload = get_track(int(raw_id))
            except (ValueError, sqlite3.Error):
                payload = None
            self.send_json(HTTPStatus.OK if payload else HTTPStatus.NOT_FOUND, payload or {"error": "Track not found."})
            return
        super().do_GET()

    def log_message(self, message: str, *args: Any) -> None:
        sys.stdout.write("[songscape] " + message % args + "\n")


def main() -> None:
    if not DATABASE.exists():
        raise SystemExit(f"Database missing: {DATABASE}")
    host = os.environ.get("SONGSCAPE_HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", os.environ.get("SONGSCAPE_PORT", "8084")))
    print(f"The Songscape is running at http://{host}:{port}")
    ThreadingHTTPServer((host, port), SongscapeHandler).serve_forever()


if __name__ == "__main__":
    main()
