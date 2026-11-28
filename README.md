# Songscape data layer

This folder contains the local database for the Songscape course project.

## What is included

- `data/songscape.db`: SQLite database built from the public weekly Billboard Hot 100 archive.
- `data/raw/billboard_hot_100_all.json`: source archive snapshot.
- `data/source_manifest.json`: retrieval time, source URL, row counts, and SHA-256 checksum.
- `scripts/build_songscape_db.py`: downloads the Hot 100 archive and builds the database.
- `scripts/enrich_spotify.py`: optional Spotify metadata enrichment script.

## Database design

- `track`: one song and credited-artist pair, with first/last chart date, best peak, peak date, and total chart appearances.
- `hot100_weekly`: one song's rank on one weekly Hot 100 chart.
- `chart_week`: one weekly chart snapshot.
- `spotify_metadata`: optional matched Spotify ID, album, cover, release date, popularity, and URL.
- `breakout_event`: editable table for curated events such as a remix, live performance, music video, or short-form-video moment.
- `breakout_profile`: view that joins chart lifecycle metrics with Spotify metadata.

## Run

```powershell
python scripts/build_songscape_db.py
```

The Spotify script requires a registered Spotify developer application and local environment variables. Do not put credentials in this repository.

```powershell
$env:SPOTIFY_CLIENT_ID = "..."
$env:SPOTIFY_CLIENT_SECRET = "..."
python scripts/enrich_spotify.py
```

## Run the Songscape app

The first interactive product prototype lives in `songscape-app/`. Its local Python server serves the interface and exposes a read-only API over the Billboard database. Spotify credentials remain on the server process and are never sent to the browser.

```powershell
cd songscape-app
python server.py
```

Open the local URL printed by the server (default: `http://127.0.0.1:8085`). The prototype includes three mapped songs — `All Too Well (10 Minute Version)`, `Super Shy`, and `All I Want for Christmas Is You` — across The Listening Room, The Breakout Lab, The Echo Atlas, and The Kept Line. Saved personal scenes are stored in the browser under a song-specific `localStorage` key.

The server also provides:

- `GET /api/search?q=<song or artist>`: up to 12 matching Billboard song-artist records.
- `GET /api/track/<track_id>`: chart lifecycle, weekly points, and cached or server-enriched Spotify metadata.

When `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` are present in the environment, a missing Spotify record is fetched and cached by the local server. Without credentials, the chart-search experience still works and the client receives a quiet metadata-unavailable state.

To add another song later, add one `songId` entry in `songscape-app/data.js` with its Billboard database ID, Spotify metadata, editorial context, verified public-context milestones, and four Atlas scene definitions. The interface reads the selected song through that shared configuration rather than hard-coding a separate page per song.

## Publish The Songscape

`render.yaml` is ready for a public Render deployment: connect this folder to a GitHub repository, create a new Blueprint from the repository, and Render will provide a public `https://...onrender.com` link. The deployed site keeps the search API and the full Billboard SQLite archive. Add `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` as Render environment variables if live Spotify enrichment is needed.

## Course-project scope

Use the full Hot 100 archive for chart trajectories. Select 3 to 5 songs for the presentation and enter their notable breakout events into `breakout_event`. This gives Breakout Lab real data without claiming that a chart movement proves causality.
