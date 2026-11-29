(() => {
  "use strict";

  const app = document.getElementById("app");
  const songs = window.SONGSCAPE_SONGS || {};
  const defaultSongId = "all-too-well-10-minute-version";
  const state = { view: "room", track: null, atlasSongId: defaultSongId, query: "", results: [], searching: false, error: "", page: 0, turn: "", turningPage: null, constructionTitle: "", building: false, made: false, draft: { line: "", detail: "", place: "", scent: "", space: "" } };

  const esc = (value = "") => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
  const date = (value) => value ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${value}T12:00:00`)) : "—";
  const shortDate = (value) => value ? new Intl.DateTimeFormat("en", { month: "short", year: "2-digit" }).format(new Date(`${value}T12:00:00`)) : "—";
  const cat = (name = "") => `<span class="paper-cat ${name}" role="img" aria-label="A small paper cat"><i></i><b></b><em aria-hidden="true"></em></span>`;

  function defaultSong() {
    return songs[defaultSongId] || Object.values(songs)[0];
  }

  function trackDatabaseId(track) {
    return String(track?.databaseId || track?.id || "").replace(/^db-/, "");
  }

  function atlasEntryForTrack(track) {
    const databaseId = trackDatabaseId(track);
    return Object.values(songs).find((item) => String(item.databaseId) === databaseId) || null;
  }

  function activeAtlasSong() {
    return atlasEntryForTrack(state.track) || songs[state.atlasSongId] || defaultSong();
  }

  const song = () => activeAtlasSong();

  function configuredTrack(item = activeAtlasSong()) {
    return {
      id: item.id,
      databaseId: item.databaseId,
      title: item.title,
      artist: item.artist,
      editorial: item.editorial,
      spotify: item.spotify,
      chartPoints: item.breakout?.chartPoints || [],
      lifecycle: item.breakout?.lifecycle || {},
      milestones: item.breakout?.milestones || []
    };
  }

  function blankDraft() {
    return { line: "", detail: "", place: "", scent: "", space: "" };
  }

  function keptStorageKey(item = activeAtlasSong()) {
    return `songscape:${item.id}:kept-line`;
  }

  function loadDraftForAtlas(item = activeAtlasSong()) {
    state.draft = blankDraft();
    state.made = false;
    state.building = false;
    try {
      const saved = JSON.parse(localStorage.getItem(keptStorageKey(item)) || "null");
      if (saved?.line) {
        state.draft = { ...state.draft, ...saved };
        state.made = true;
      }
    } catch (_) {}
  }

  function savedKeepsakes() {
    return Object.values(songs).map((item) => {
      try {
        const saved = JSON.parse(localStorage.getItem(keptStorageKey(item)) || "null");
        return saved?.line?.trim() ? { item, saved } : null;
      } catch (_) {
        return null;
      }
    }).filter(Boolean).sort((a, b) => new Date(b.saved.savedAt || 0) - new Date(a.saved.savedAt || 0));
  }

  function activateAtlasSong(item, { restore = false } = {}) {
    if (!item) return;
    const changed = state.atlasSongId !== item.id;
    state.atlasSongId = item.id;
    state.page = 0;
    state.turn = "open";
    if (changed || restore) loadDraftForAtlas(item);
  }

  function mapped(track = state.track) {
    return Boolean(atlasEntryForTrack(track || configuredTrack()));
  }

  function activeTrack() { return state.track || configuredTrack(); }

  function apiTrack(payload) {
    const base = payload.track || payload || {};
    const points = payload.chartPoints || [];
    const peakPoint = points.reduce((best, item) => !best || Number(item.rank) < Number(best.rank) ? item : best, null);
    const sourceLifecycle = payload.lifecycle || {};
    const lifecycle = { firstChartDate: sourceLifecycle.firstChartDate || base.firstChartDate || points[0]?.date, peakRank: sourceLifecycle.peakRank || base.peakRank || peakPoint?.rank, peakChartDate: sourceLifecycle.peakChartDate || base.peakChartDate || peakPoint?.date, totalWeeks: sourceLifecycle.totalWeeks || base.totalWeeks || points.length, lastChartDate: sourceLifecycle.lastChartDate || base.lastChartDate || points.at(-1)?.date, type: "weekly chart lifecycle" };
    const spotify = payload.spotify || {};
    const mappedEntry = atlasEntryForTrack(base);
    const mappedSpotify = mappedEntry && spotify.status !== "available" ? mappedEntry.spotify : {};
    return {
      id: base.id || payload.id, databaseId: base.databaseId || trackDatabaseId(base), title: base.title || payload.title, artist: base.artist || payload.artist, chartPoints: points, lifecycle,
      editorial: mappedEntry ? mappedEntry.editorial : { whatThisSongHolds: `A public listening record for ${base.title}: when it entered the Hot 100, how high it rose, and how long it stayed in the weekly archive.`, albumContext: `The local Billboard archive records a peak of No. ${lifecycle.peakRank || "—"} across ${lifecycle.totalWeeks || "—"} weeks.`, moods: ["charted", "observed", "in motion", "open archive"] },
      spotify: {
        status: spotify.status === "available" ? spotify.status : mappedSpotify.status || spotify.status,
        imageUrl: spotify.album?.imageUrl || spotify.imageUrl || mappedSpotify.imageUrl,
        albumName: spotify.album?.name || spotify.albumName || mappedSpotify.albumName,
        releaseDate: spotify.album?.releaseDate || spotify.releaseDate || mappedSpotify.releaseDate,
        popularity: spotify.popularity ?? mappedSpotify.popularity,
        durationMs: spotify.durationMs ?? mappedSpotify.durationMs,
        externalUrl: spotify.externalUrl || mappedSpotify.externalUrl,
        artistImageUrl: spotify.primaryArtist?.imageUrl || spotify.artistImageUrl || mappedSpotify.artistImageUrl,
        artistGenres: spotify.primaryArtist?.genres || spotify.genres || mappedSpotify.artistGenres || [],
        explicit: spotify.explicit ?? mappedSpotify.explicit,
        previewUrl: spotify.previewUrl || mappedSpotify.previewUrl,
        reason: spotify.reason || (spotify.status === "unavailable" ? "Spotify metadata is not cached for this chart record yet." : "")
      },
      milestones: [
        ...(mappedEntry?.breakout?.milestones || []),
        ...(payload.events || []).map((event) => ({
          date: event.date,
          label: event.label,
          detail: event.detail,
          relation: event.relation || "Source-linked public context.",
          sourceUrl: event.sourceUrl,
          sourceLabel: event.sourceLabel || "Source"
        }))
      ]
    };
  }

  function nav(light, context = "") {
    return `<nav class="site-nav ${light ? "site-nav--light" : ""}" aria-label="Primary navigation"><button class="brand-mark" data-go="room" aria-label="Go to The Listening Room"><span class="brand-mark__glyph"></span><span>The Songscape</span></button><div class="nav-center"><span>The Listening Room</span>${context ? `<span class="nav-song">${esc(context)}</span>` : ""}</div><button class="nav-action" data-go="lab">The Breakout Lab</button></nav>`;
  }

  function roomKeepsakes() {
    const keepsakes = savedKeepsakes();
    if (!keepsakes.length) return "";
    return `<section class="room-keepsakes" aria-labelledby="keepsakes-heading"><div class="room-keepsakes__heading"><div><p class="eyebrow">Private keepsakes</p><h2 id="keepsakes-heading">Saved in the room.</h2></div><p>Open a card to return to its song.</p></div><div class="room-keepsakes__rail">${keepsakes.map(({ item, saved }) => {
      const details = [saved.detail, saved.place, saved.scent, saved.space].filter(Boolean).slice(0, 2).join(" · ");
      return `<button type="button" class="room-keepsake room-keepsake--${esc(item.atlas?.palette || "red")}" data-go="kept" data-atlas-id="${esc(item.id)}" aria-label="Open your kept line for ${esc(item.title)}"><span class="room-keepsake__scene">${personalScene(saved, item)}</span><span class="room-keepsake__copy"><span class="room-keepsake__label">The kept line</span><strong>${esc(item.title)}</strong><em>${esc(saved.line)}</em>${details ? `<small>${esc(details)}</small>` : ""}<span class="room-keepsake__open">Open card <i>→</i></span></span></button>`;
    }).join("")}</div></section>`;
  }

  function room() {
    return `<main id="app-main" class="app-shell room-view">${nav(false, "A room for every song")}<section class="room-main"><header class="room-intro"><p class="eyebrow">The Listening Room</p><h1><span>Leave with a song.</span><span>Return with a place.</span></h1><p>One listening room for every song in the archive: enter through the public life of music, then keep the private version.</p></header><div class="room-scene"><button class="room-object journey-window" data-go="lab"><span class="window-frame"><span class="window-rain"></span><span class="window-hills"></span><span class="chart-light-road"></span></span><span class="window-label"><span class="object-kicker">Public listening</span><strong class="object-title">The Breakout Lab</strong><span class="object-subtitle">Search the full Billboard archive and trace any song's chart life.</span><span class="object-hint">Enter the lab</span></span></button><div class="turntable-core" aria-hidden="true"><div class="turntable-body"><div class="turntable-vinyl"></div><div class="turntable-arm"></div></div><p class="turntable-caption">Pick a song<br>follow the trace</p></div><button class="room-object atlas-desk" data-go="atlas-shelf"><span class="desk-top"><span class="atlas-book-object"><span class="atlas-book-object__page"><span class="atlas-book-object__scene"></span></span><span class="atlas-book-object__page"><span class="atlas-book-object__scene"></span></span></span><span class="desk-photo"></span><span class="desk-ticket">THE ECHO ATLAS<br>ONE SONG, ONE PLACE</span></span><span class="atlas-label"><span class="object-kicker">Private listening</span><strong class="object-title">The Echo Atlas</strong><span class="object-subtitle">A shelf of songs becoming personal illustrated memory books.</span><span class="object-hint">Find a book</span></span></button></div>${roomKeepsakes()}<footer class="room-footer"><span>Billboard weekly archive · Spotify metadata when available</span><span>Public lives ↔ private keepsakes</span></footer></section></main>`;
  }

  function cover(track) {
    const entry = atlasEntryForTrack(track);
    const localFallback = entry?.id === defaultSongId ? "assets/all-too-well-red-taylors-version.jpg" : "";
    const image = track.spotify?.imageUrl || localFallback;
    const alt = track.spotify?.albumName || `${track.title} album artwork`;
    if (!image) return `<div class="dossier-cover dossier-cover--unavailable" role="img" aria-label="Spotify album artwork is not available for this record"><span class="cover-placeholder"></span></div>`;
    return `<div class="dossier-cover"><img src="${esc(image)}" data-fallback="${esc(localFallback)}" referrerpolicy="no-referrer" alt="${esc(alt)}" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback=''}else{this.parentElement.classList.add('dossier-cover--unavailable');this.remove()}"></div>`;
  }

  function duration(milliseconds) {
    if (!Number.isFinite(Number(milliseconds))) return "—";
    const seconds = Math.round(Number(milliseconds) / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function chart(points) {
    if (!points.length) return `<div class="empty-chart">No weekly points are available for this chart record.</div>`;
    const w = 760, h = 295, pad = { x: 42, y: 18 }, max = Math.max(100, ...points.map((point) => Number(point.rank) || 100));
    const x = (index) => pad.x + index / Math.max(points.length - 1, 1) * (w - pad.x * 2);
    const y = (rank) => pad.y + (Number(rank) - 1) / Math.max(max - 1, 1) * (h - pad.y * 2);
    const path = points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(point.rank).toFixed(1)}`).join(" ");
    const peak = points.reduce((best, point) => !best || Number(point.rank) < Number(best.rank) ? point : best, null);
    const peakIndex = points.indexOf(peak);
    const ranks = [1, Math.round(max / 2), max];
    const guides = ranks.map((rank) => `<g><line x1="${pad.x}" x2="${w - pad.x}" y1="${y(rank)}" y2="${y(rank)}" class="chart-grid-line"/><text x="0" y="${y(rank) + 3}" class="chart-axis-label">#${rank}</text></g>`).join("");
    const labels = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((value, index, list) => list.indexOf(value) === index).map((index) => `<text x="${x(index)}" y="${h - 1}" text-anchor="middle" class="chart-axis-label">${esc(shortDate(points[index].date))}</text>`).join("");
    return `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Billboard Hot 100 rank over time, one at the top">${guides}<path d="${path}" class="chart-path-shadow"/><path d="${path}" class="chart-path"/>${points.map((point) => `<circle cx="${x(points.indexOf(point))}" cy="${y(point.rank)}" r="${point === peak ? 7 : 4}" class="chart-dot ${point === peak ? "chart-dot--peak" : ""}"/>`).join("")}<text x="${x(peakIndex)}" y="${Math.max(13, y(peak.rank) - 13)}" text-anchor="middle" class="chart-point-label">PEAK #${peak.rank}</text>${labels}</svg>`;
  }

  function searchRow(result) {
    return `<button class="search-result" data-track-id="${esc(result.id)}"><span><b>${esc(result.title)}</b><small>${esc(result.artist)}</small></span><span><strong>#${esc(result.peakRank || "—")}</strong><small>${esc(result.totalWeeks || result.weeks || "—")} weeks</small></span></button>`;
  }

  function spotifyContext(spotify) {
    if (spotify.status !== "available") return "";
    const facts = [
      ["Album", spotify.albumName],
      ["Released", spotify.releaseDate ? date(spotify.releaseDate) : ""],
      ["Genre", (spotify.artistGenres || []).slice(0, 2).join(" / ")],
      ["Content", spotify.explicit === true ? "Explicit" : spotify.explicit === false ? "Clean" : ""]
    ].filter(([, value]) => value);
    return facts.length ? `<div class="spotify-context" aria-label="Spotify metadata">${facts.map(([label, value]) => `<span><b>${esc(label)}</b>${esc(value)}</span>`).join("")}</div>` : "";
  }

  function validNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function dayDistance(start, end) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start || "") || !/^\d{4}-\d{2}-\d{2}$/.test(end || "")) return null;
    return Math.round((new Date(`${end}T12:00:00`) - new Date(`${start}T12:00:00`)) / 86400000);
  }

  function moodCues(track) {
    const points = track.chartPoints || [];
    const firstRank = validNumber(points[0]?.rank);
    const weeks = validNumber(track.lifecycle?.totalWeeks) || points.length;
    const weeksToPeak = validNumber(track.lifecycle?.weeksToPeak);
    const configured = atlasEntryForTrack(track)?.editorial?.moods || [];
    const cues = [...configured];
    if (firstRank && firstRank <= 10) cues.push("immediate");
    if (weeksToPeak !== null && weeksToPeak >= 8) cues.push("slow-burn");
    if (weeks >= 30) cues.push("long-listen");
    if (!cues.length) cues.push("chart-led", "in motion");
    return [...new Set(cues)].slice(0, 4);
  }

  function tuneFacts(track) {
    const spotify = track.spotify || {};
    const facts = [
      spotify.durationMs ? duration(spotify.durationMs) : "",
      spotify.releaseDate ? `released ${spotify.releaseDate.slice(0, 4)}` : "",
      spotify.explicit === true ? "explicit" : spotify.explicit === false ? "clean" : "",
      spotify.albumName ? spotify.albumName : ""
    ].filter(Boolean);
    return [...new Set(facts)].slice(0, 4);
  }

  function songNote(track) {
    const entry = atlasEntryForTrack(track);
    if (entry) return entry.editorial.whatThisSongHolds;
    const spotify = track.spotify || {};
    const album = spotify.albumName ? `from ${spotify.albumName}` : "from the local chart archive";
    const runtime = spotify.durationMs ? ` Its recorded runtime is ${duration(spotify.durationMs)}.` : "";
    return `${track.title} is the Spotify-matched recording ${album} by ${track.artist}.${runtime}`;
  }

  function profilePanel(track) {
    const spotify = track.spotify || {};
    const artistVisual = spotify.artistImageUrl
      ? `<img src="${esc(spotify.artistImageUrl)}" referrerpolicy="no-referrer" alt="${esc(track.artist)}" onerror="this.remove()">`
      : `<span class="artist-placeholder"><i></i><b></b></span>`;
    const mood = moodCues(track);
    const tune = tuneFacts(track);
    return `<section class="song-profile-panel"><div class="artist-portrait-card">${artistVisual}<span class="artist-portrait-card__label">${esc(track.artist)}</span></div><div class="song-profile-panel__copy"><p class="eyebrow">The song in focus</p><h2>Mood, tune,<br>and the note it keeps.</h2><p class="song-profile-panel__note">${esc(songNote(track))}</p><div class="song-profile-panel__details"><div><span class="detail-label">Mood cues</span><p class="detail-tags">${mood.map((value) => `<span>${esc(value)}</span>`).join("")}</p></div><div><span class="detail-label">Tune</span><p class="detail-tags detail-tags--quiet">${tune.length ? tune.map((value) => `<span>${esc(value)}</span>`).join("") : "<span>Spotify profile loading</span>"}</p></div></div></div></section>`;
  }

  function chartSignals(track) {
    const points = track.chartPoints || [];
    const first = points[0] || {};
    const firstRank = validNumber(first.rank);
    const peakRank = validNumber(track.lifecycle?.peakRank);
    const peakIndex = points.findIndex((point) => validNumber(point.rank) === peakRank);
    const weeks = validNumber(track.lifecycle?.totalWeeks) || points.length;
    const releaseGap = dayDistance(track.spotify?.releaseDate, track.lifecycle?.firstChartDate);
    const signals = [];
    if (firstRank && peakRank) {
      if (peakIndex === 0) signals.push(`It entered at its best recorded position, No. ${peakRank}, making the opening week the defining chart moment.`);
      else signals.push(`It moved from No. ${firstRank} to No. ${peakRank} over ${peakIndex} weekly appearances, which reads as a ${peakIndex >= 8 ? "slow-build" : "fast-rising"} run.`);
    }
    if (weeks) signals.push(weeks >= 30 ? `Its ${weeks}-week run shows sustained weekly listening after the first wave.` : `Its ${weeks}-week run concentrates attention into a shorter chart window.`);
    if (releaseGap !== null && releaseGap >= 0) signals.push(`The first Hot 100 appearance came ${releaseGap === 0 ? "in the same release window" : `${releaseGap} days after the recorded Spotify release`}.`);
    if (track.spotify?.albumName) signals.push(`Spotify places the record on ${track.spotify.albumName}, adding album-era context to the route.`);
    return signals.slice(0, 4);
  }

  function chartReading(track) {
    const signals = chartSignals(track);
    const hasVerifiedContext = (track.milestones || []).some((item) => item.sourceUrl);
    return `<section class="editorial-band editorial-band--reading"><div><p class="eyebrow">Why it traveled</p><h2>The signals<br>around the song.</h2></div><div class="reading-copy"><p class="reading-lede">${hasVerifiedContext ? "The run can be read through the observed chart pattern, with source-linked release and public moments below." : "The route below is derived from Billboard and Spotify fields; source-linked campaign context can be added as the library grows."}</p><ul class="reading-signals">${signals.map((signal) => `<li>${esc(signal)}</li>`).join("")}</ul></div></section>`;
  }

  function labDeck(track) {
    const spotify = track.spotify || {};
    const spotifyLink = spotify.externalUrl
      ? `<a class="spotify-link" href="${esc(spotify.externalUrl)}" target="_blank" rel="noreferrer">Open in Spotify</a>`
      : `<p class="metadata-note">${esc(spotify.reason || "Spotify metadata is not available for this record yet.")}</p>`;
    return `<section class="lab-hero">
      <div class="lab-media-stack">${cover(track)}${spotify.artistImageUrl ? `<img class="artist-portrait" src="${esc(spotify.artistImageUrl)}" alt="${esc(track.artist)} via Spotify">` : ""}</div>
      <div class="dossier-copy">
        <p class="eyebrow">The Breakout Lab · chart profile</p>
        <h1>${esc(track.title)}</h1>
        <p class="artist-line">by <strong>${esc(track.artist)}</strong>${spotify.albumName ? ` · ${esc(spotify.albumName)}` : ""}</p>
        <hr class="dossier-hr">
        <p class="dossier-prose">${esc(track.editorial.whatThisSongHolds)}</p>
        <ul class="mood-list">${(track.editorial.moods || []).map((mood) => `<li>${esc(mood)}</li>`).join("")}</ul>
        <div class="meta-ribbon">
          <div class="meta-item"><span class="meta-label">Peak</span><span class="meta-value">#${esc(track.lifecycle.peakRank || "—")}</span><span class="meta-small">${esc(date(track.lifecycle.peakChartDate))}</span></div>
          <div class="meta-item"><span class="meta-label">Chart life</span><span class="meta-value">${esc(track.lifecycle.totalWeeks || "—")} weeks</span><span class="meta-small">first seen ${esc(date(track.lifecycle.firstChartDate))}</span></div>
          <div class="meta-item"><span class="meta-label">Spotify record</span><span class="meta-value">${spotify.status === "available" ? esc(duration(spotify.durationMs)) : "Pending"}</span><span class="meta-small">${spotify.status === "available" ? `popularity ${spotify.popularity ?? "—"}` : "server enrichment"}</span></div>
        </div>
        ${spotifyContext(spotify)}
        ${spotifyLink}
      </div>
    </section>`;
  }

  function lab() {
    const track = activeTrack(), isMapped = mapped(track), moments = track.milestones || [];
    return `<main id="app-main" class="app-shell lab-view">${nav(true, track.title)}<section class="lab-main"><button class="back-link" data-go="room">Back to The Listening Room</button><section class="lab-search-panel"><div><p class="eyebrow">Search the archive</p><h2>Any song in the room can enter the lab.</h2><p>Search 32,778 song-and-artist records from the local Billboard Hot 100 archive. Spotify adds album and artist context when it is available.</p></div><form class="lab-search-form" data-form="search"><input name="query" value="${esc(state.query)}" autocomplete="off" placeholder="Search a song or artist" aria-label="Search a song or artist"><button class="solid-action" type="submit">Search</button></form><div class="search-results" aria-live="polite">${state.searching ? `<p class="search-status">Searching the archive…</p>` : state.error ? `<p class="search-status search-status--error">${esc(state.error)}</p>` : state.results.length ? state.results.map(searchRow).join("") : state.query ? `<p class="search-status">No matching chart record found.</p>` : `<p class="search-status">Try “All Too Well”, “Blinding Lights”, or an artist name.</p>`}</div></section>${labDeck(track)}${profilePanel(track)}${chartReading(track)}<section class="chart-section"><div class="chart-topline"><div><p class="eyebrow">Billboard Hot 100</p><h2>The chart life</h2></div><p class="chart-description">Rank 1 is plotted at the top. Each point is a weekly appearance in the local archive, so the line shows an observable route.</p></div><div class="chart-journey"><div class="chart-paper"><div class="chart-caption"><span>Weekly rank</span><span>${esc(date(track.lifecycle.firstChartDate))} → ${esc(date(track.lifecycle.lastChartDate))}</span></div>${chart(track.chartPoints || [])}</div><div class="stat-rail"><div class="stat-cell"><span class="stat-label">Peak position</span><strong class="stat-number">#${esc(track.lifecycle.peakRank || "—")}</strong><span class="stat-detail">${esc(date(track.lifecycle.peakChartDate))}</span></div><div class="stat-cell"><span class="stat-label">Weeks listed</span><strong class="stat-number">${esc(track.lifecycle.totalWeeks || "—")}</strong><span class="stat-detail">observed weekly appearances</span></div><div class="stat-cell"><span class="stat-label">First chart date</span><strong class="stat-number stat-number--date">${esc(shortDate(track.lifecycle.firstChartDate))}</strong><span class="stat-detail">archive entry</span></div><div class="stat-cell"><span class="stat-label">Lifecycle</span><strong class="stat-number stat-number--small">${esc(track.lifecycle.type || "chart route")}</strong><span class="stat-detail">summary derived from ranks</span></div></div></div></section>${moments.length ? `<section class="moments-section"><div class="moment-heading"><div><p class="eyebrow">Verified public context</p><h2>What appeared around it</h2></div><p class="causality-note">Each marker links to its public source. It provides context for the run without claiming a single event caused the movement.</p></div><ol class="moments-list">${moments.map((item) => `<li class="moment"><time class="moment-date">${esc(date(item.date))}</time><div class="moment-content"><h3>${esc(item.label)}</h3><p>${esc(item.detail)}</p><p class="moment-relation">${esc(item.relation)}</p>${item.sourceUrl ? `<a class="source-link" href="${esc(item.sourceUrl)}" target="_blank" rel="noreferrer">${esc(item.sourceLabel || "Source")}</a>` : ""}</div></li>`).join("")}</ol></section>` : ""}<section class="method-strip"><p>Data: public Billboard weekly archive. Spotify fields come from a local server-side cache when configured. No Spotify credential is sent to the browser.</p><span>${esc((track.chartPoints || []).length)} observed weeks</span></section><section class="lab-atlas-call"><div><p class="eyebrow">The Echo Atlas</p><h2>${isMapped ? "Follow the cat into the book." : "This map is still taking shape."}</h2><p>${isMapped ? "This profile has a finished four-page Atlas. A paper cat and a small chart bring you between the two views." : "The Breakout Lab is ready for this song. Its private four-page Atlas can be added to the shelf next."}</p></div><button class="atlas-portal" data-go="${isMapped ? "atlas" : "construction"}"><span class="atlas-portal__book"></span>${cat("paper-cat--lab")}<span>${isMapped ? "Open The Atlas" : "Constructing the map"}</span></button></section></section></main>`;
  }

  function shelfBook(item, tone) {
    const active = activeAtlasSong().id === item.id;
    const spine = `<span class="shelf-book__spine"><i>${esc(item.atlas.bookTitle)}</i><small>${esc(item.artist)}</small></span>`;
    return `<button class="shelf-book shelf-book--${tone} shelf-book--mapped ${active ? "shelf-book--active" : ""}" data-go="atlas" data-atlas-id="${esc(item.id)}" aria-label="Open ${esc(item.atlas.bookTitle)} in The Echo Atlas">${spine}${active ? cat("paper-cat--shelf") : ""}</button>`;
  }

  function shelf() {
    const library = [
      [songs["all-too-well-10-minute-version"], "red"],
      [songs["super-shy"], "blue"],
      [songs["all-i-want-for-christmas-is-you"], "gold"]
    ].filter(([item]) => item);
    return `<main id="app-main" class="app-shell shelf-view">${nav(false, "The Echo Atlas")}<section class="atlas-shelf-main"><button class="back-link shelf-back" data-go="room">Back to The Listening Room</button><header class="shelf-heading-copy"><p class="eyebrow">The Echo Atlas</p><h1>A shelf for songs<br>you did not leave behind.</h1><p>Every volume begins in The Breakout Lab. These three books are ready to open; the remaining spines leave room for maps you make next.</p></header><div class="atlas-shelf-scene"><div class="shelf-stars"></div><div class="shelf-lamp"><span></span></div><div class="shelf-board"><div class="shelf-board__label">THE ECHO ATLAS <small>private listening library</small></div><div class="shelf-books">${library.map(([item, tone]) => shelfBook(item, tone)).join("")}<div class="shelf-book shelf-book--moss" aria-hidden="true"><span class="shelf-book__spine"><i>Next Map</i><small>future atlas</small></span></div><div class="shelf-book shelf-book--brick" aria-hidden="true"><span class="shelf-book__spine"><i>Still Here</i><small>future atlas</small></span></div></div></div><div class="shelf-table"><div class="shelf-note">A chart becomes<br>one small room.</div>${cat("paper-cat--shelf-floor")}</div></div><div class="shelf-legend"><span><b></b>Mapped books</span><span><b></b>Reserved for future maps</span><span>Choose a spine to enter its story</span></div></section></main>`;
  }

  function scene(scene, index) {
    const kind = scene.art;
    const objects = {
      road: `<span class="scene-sun"></span><span class="scene-hills"></span><span class="scene-road"></span><span class="scene-house"></span><span class="scene-tree tree-a"></span><span class="scene-tree tree-b"></span>`,
      kitchen: `<span class="scene-wall"></span><span class="scene-window"></span><span class="scene-table"></span><span class="scene-cup"></span><span class="scene-key"></span><span class="scene-coat"></span>`,
      rain: `<span class="scene-moon"></span><span class="scene-rainfall"></span><span class="scene-taxi"></span><span class="scene-platform"></span><span class="scene-ticket"></span>`,
      room: `<span class="scene-lamp"></span><span class="scene-record"></span><span class="scene-chair"></span><span class="scene-table"></span><span class="scene-vinyl-sleeve"></span>`,
      courtyard: `<span class="scene-sun"></span><span class="scene-courtyard-building"></span><span class="scene-court"></span><span class="scene-court-net"></span><span class="scene-ball"></span>`,
      ledge: `<span class="scene-ledge-wall"></span><span class="scene-ledge-window"></span><span class="scene-ledge-door"></span><span class="scene-ledge-sill"></span><span class="scene-cup"></span>`,
      phone: `<span class="scene-phone-wall"></span><span class="scene-phone-desk"></span><span class="scene-phone-handset"></span><span class="scene-phone-message"></span><span class="scene-phone-star"></span>`,
      crosswalk: `<span class="scene-crosswalk-city"></span><span class="scene-crosswalk-road"></span><span class="scene-crosswalk-lines"></span><span class="scene-crosswalk-signal"></span>`,
      snow: `<span class="scene-snowfall"></span><span class="scene-snow-house"></span><span class="scene-snow-window"></span><span class="scene-scarf"></span>`,
      tree: `<span class="scene-tree-room"></span><span class="scene-tree-shape"></span><span class="scene-tree-lights"></span><span class="scene-present"></span><span class="scene-record"></span>`,
      ribbon: `<span class="scene-ribbon-table"></span><span class="scene-wish-list"></span><span class="scene-ribbon-bow"></span><span class="scene-pen"></span>`,
      carol: `<span class="scene-carol-sky"></span><span class="scene-snowfall"></span><span class="scene-porch"></span><span class="scene-porch-light"></span><span class="scene-roof"></span>`
    }[kind] || "";
    const cats = { road: "paper-cat--road", kitchen: "paper-cat--kitchen", rain: "paper-cat--rain", room: "paper-cat--room", courtyard: "paper-cat--courtyard", ledge: "paper-cat--ledge", phone: "paper-cat--phone", crosswalk: "paper-cat--crosswalk", snow: "paper-cat--snow", tree: "paper-cat--tree", ribbon: "paper-cat--ribbon", carol: "paper-cat--carol" };
    return `<div class="book-paper-scene book-paper-scene--${esc(kind)}"><span class="scene-sky"></span><span class="scene-ground"></span><span class="scene-shadow"></span>${objects}${cat(cats[kind] || "paper-cat--road")}<span class="scene-cutout scene-cutout--one"></span><span class="scene-cutout scene-cutout--two"></span></div>`;
  }

  function atlasScenePage(page, pageIndex, className = "popbook__page--right", hidden = false) {
    return `<article class="popbook__page ${className}"${hidden ? ' aria-hidden="true"' : ""}>${scene(page, pageIndex)}<span class="popbook__page-number">${String(pageIndex + 1).padStart(2, "0")}</span></article>`;
  }

  function atlas() {
    const item = song(), page = item.atlas.scenes[state.page] || item.atlas.scenes[0];
    const turningSheet = state.turningPage ? atlasScenePage(state.turningPage.page, state.turningPage.index, "popbook__turning-sheet", true) : "";
    return `<main id="app-main" class="app-shell atlas-view atlas-view--enhanced atlas-view--${esc(item.atlas.palette || "red")}">${nav(false, `${item.title} · The Echo Atlas`)}<section class="atlas-main atlas-main--enhanced"><button class="back-link atlas-back" data-go="atlas-shelf">Back to the shelf</button><header class="atlas-intro atlas-intro--enhanced"><div><p class="eyebrow">The Echo Atlas · ${esc(item.artist)}</p><h1>${esc(item.atlas.bookTitle)}</h1></div><p>${esc(item.atlas.bookSubtitle)}<br><span>Four folded scenes held together by one small cat.</span></p></header><div class="popbook-stage"><div class="popbook-stage__glow"></div><div class="popbook" data-page="${state.page}"><div class="popbook__cover popbook__cover--left"><span>THE<br>ECHO<br>ATLAS</span></div><article class="popbook__page popbook__page--left"><div class="atlas-page-copy"><span class="atlas-page-kicker">Chapter ${esc(page.chapter)}</span><h2>${esc(page.title)}</h2><p class="scene-subtitle">${esc(page.subtitle)}</p><p>${esc(page.copy)}</p><div class="atlas-page-tags"><span>${esc(item.atlas.bookTitle)}</span><span>${esc(item.atlas.label)}</span><span>page ${state.page + 1} / ${item.atlas.scenes.length}</span></div></div><div class="page-count"><span>The Echo Atlas</span><span>${String(state.page + 1).padStart(2, "0")} — ${String(item.atlas.scenes.length).padStart(2, "0")}</span></div></article>${atlasScenePage(page, state.page)}${turningSheet}<div class="popbook__spine"></div><div class="popbook__cover popbook__cover--right"></div></div></div><div class="atlas-controls atlas-controls--enhanced"><div class="atlas-dots" role="tablist">${item.atlas.scenes.map((entry, index) => `<button data-page="${index}" aria-label="Open ${esc(entry.title)}" aria-current="${index === state.page}"></button>`).join("")}</div><div class="atlas-actions"><button class="cat-chart-return" data-go="lab" title="Return to The Breakout Lab">${cat("paper-cat--chart")}<span class="mini-chart-lines"><i></i><i></i><i></i></span><span>The Breakout Lab</span></button>${state.page === item.atlas.scenes.length - 1 ? `<button class="text-action" data-go="kept">Create The Kept Line</button>` : ""}<button class="round-action" data-step="-1" ${state.page === 0 ? "disabled" : ""} aria-label="Previous page">←</button><button class="round-action" data-step="1" ${state.page === item.atlas.scenes.length - 1 ? "disabled" : ""} aria-label="Next page">→</button></div></div></section></main>`;
  }

  function construction() {
    const track = activeTrack();
    const title = state.constructionTitle || track.title;
    return `<main id="app-main" class="app-shell construction-view">${nav(false, "The Echo Atlas")}<section class="construction-main"><button class="back-link atlas-back" data-go="lab">Back to The Breakout Lab</button><div class="construction-card"><div class="construction-orbit"><span></span><span></span><span></span>${cat("paper-cat--construction")}</div><p class="eyebrow">The Echo Atlas</p><h1>Constructing<br>the map…</h1><p><strong>${esc(title)}</strong> has a place on the shelf. Its private four-page book will be added when you choose to map it next.</p><div><button class="solid-action" data-go="lab">Return to the Lab</button><button class="outline-action construction-outline" data-go="atlas-shelf">Browse the shelf</button></div></div></section></main>`;
  }

  function contains(text, values) { return values.some((value) => text.includes(value)); }

  function personalScene(draft, item = activeAtlasSong()) {
    const text = `${draft.line} ${draft.detail} ${draft.place} ${draft.scent} ${draft.space}`.toLowerCase();
    const sweater = contains(text, ["sweater", "jumper", "knit", "coat", "scarf", "cardigan", "毛衣", "针织", "大衣", "围巾", "开衫"]);
    const taxi = contains(text, ["taxi", "cab", "car", "出租车", "车"]);
    const scent = contains(text, ["perfume", "scent", "diptyque", "le labo", "香水", "檀香", "香味", "wood", "cedar", "musk"]);
    const rain = contains(text, ["rain", "rainy", "storm", "下雨", "雨"]);
    const coffee = contains(text, ["coffee", "tea", "cafe", "咖啡", "茶"]);
    const night = contains(text, ["night", "midnight", "凌晨", "夜"]);
    const ticket = contains(text, ["ticket", "receipt", "pass", "票", "车票", "小票"]);
    const letter = contains(text, ["letter", "note", "postcard", "信", "纸条", "明信片"]);
    const flowers = contains(text, ["flower", "rose", "bouquet", "花", "玫瑰"]);
    const warm = contains(text, ["amber", "warm", "gold", "autumn", "orange", "暖", "金", "秋", "橙"]);
    const objects = [sweater && "knit", taxi && "ride", scent && "scent", coffee && "cup", ticket && "ticket", letter && "note", flowers && "flowers"].filter(Boolean);
    const mood = rain ? "rain-lit" : night ? "after midnight" : warm ? "golden hour" : "daylight";
    return `<div class="kept-composed-scene kept-composed-scene--${esc(item.atlas?.palette || "red")} ${rain ? "kept-composed-scene--rain" : ""} ${night ? "kept-composed-scene--night" : ""} ${warm ? "kept-composed-scene--warm" : ""}"><span class="compose-moon"></span><span class="compose-hills"></span><span class="compose-room"></span>${rain ? `<span class="compose-rain"></span>` : ""}${taxi ? `<span class="compose-taxi"></span>` : ""}${sweater ? `<span class="compose-sweater"><i></i></span>` : ""}${scent ? `<span class="compose-perfume"><i></i><b></b></span>` : ""}${coffee ? `<span class="compose-cup"><i></i></span>` : ""}${ticket ? `<span class="compose-ticket"></span>` : ""}${letter ? `<span class="compose-letter"></span>` : ""}${flowers ? `<span class="compose-flowers"></span>` : ""}<span class="compose-place">${esc(draft.place || draft.space || "a place held in the song")}</span><span class="composition-badge"><b>${esc(mood)}</b><small>${esc(objects.length ? objects.join(" · ") : "memory objects")}</small></span>${cat("paper-cat--generated")}</div>`;
  }

  function kept() {
    const item = activeAtlasSong();
    const hints = item.atlas?.kept || {};
    const d = state.draft;
    const card = state.made ? `${personalScene(d)}<article class="preview-ticket"><span class="preview-ticket__label">The kept line · ${esc(item.atlas.bookTitle)}</span><strong class="preview-ticket__line">${esc(d.line)}</strong><div class="preview-ticket__meta">${[d.detail, d.place, d.scent, d.space].filter(Boolean).map((detail) => `<span>${esc(detail)}</span>`).join("")}</div></article><span class="preview-status">assembled from your details</span>` : `<div class="kept-empty"><span>${cat("paper-cat--empty")}</span><h2>The page is waiting.</h2><p>Start with a line and the physical details around it.</p></div>`;
    return `<main id="app-main" class="app-shell kept-view kept-view--${esc(item.atlas?.palette || "red")}">${nav(true, "The Kept Line")}<section class="kept-main"><button class="back-link" data-go="atlas">${esc(hints.backLabel || `Back to ${item.atlas.bookTitle}`)}</button><header class="kept-header"><div><p class="eyebrow">The Kept Line · ${esc(item.atlas.bookTitle)}</p><h1>A detail becomes<br>a place.</h1></div><p>Give the book a physical detail, a location, a scent, and a feeling. The preview builds a paper scene around what you write.</p></header><div class="kept-layout"><form class="kept-form" data-form="kept"><h2>Create the line</h2><p>Your words choose both atmosphere and the objects appearing in the keepsake.</p><label class="field"><span>The line you keep</span><textarea name="line" required placeholder="${esc(hints.linePlaceholder || "I remember the road was quiet enough to hear the rain.")}">${esc(d.line)}</textarea></label><label class="field"><span>Physical detail</span><input name="detail" value="${esc(d.detail)}" placeholder="${esc(hints.detailPlaceholder || "a charcoal sweater, a paper ticket")}"></label><label class="field"><span>Place</span><input name="place" value="${esc(d.place)}" placeholder="${esc(hints.placePlaceholder || "the back seat of a taxi")}"></label><label class="field"><span>Scent</span><input name="scent" value="${esc(d.scent)}" placeholder="${esc(hints.scentPlaceholder || "sandalwood perfume")}"></label><label class="field"><span>Space and weather</span><input name="space" value="${esc(d.space)}" placeholder="${esc(hints.spacePlaceholder || "rain at one in the morning")}"></label><p class="form-note">The atlas reads your words into light, material, setting, and keepsake objects for this one page.</p><div class="form-actions"><button class="outline-action" type="submit" ${state.building ? "disabled" : ""}>${state.building ? "Composing…" : "Compose the card"}</button>${state.made ? `<button class="outline-action" data-save="true" type="button">Save to The Listening Room</button>` : ""}</div></form><section class="kept-preview ${state.made ? "kept-preview--composed" : ""}" aria-live="polite">${card}</section></div></section></main>`;
  }

  function render() {
    const views = { room, lab, "atlas-shelf": shelf, atlas, construction, kept };
    app.innerHTML = (views[state.view] || room)();
    document.title = state.view === "room" ? "The Songscape" : `The Songscape · ${state.view.replace(/-/g, " ")}`;
    document.body.dataset.turn = state.view === "atlas" ? state.turn : "";
    window.scrollTo({ top: 0, behavior: "instant" });
    const turningSheet = app.querySelector(".popbook__turning-sheet");
    if (turningSheet) {
      window.setTimeout(() => {
        if (!turningSheet.isConnected) return;
        state.turningPage = null;
        state.turn = "";
        document.body.dataset.turn = "";
        turningSheet.remove();
      }, 760);
    }
  }

  function changeAtlasPage(nextPage) {
    const currentPage = state.page;
    if (nextPage === currentPage) return;
    const movingForward = nextPage > currentPage;
    state.turn = movingForward ? "forward" : "back";
    state.turningPage = movingForward && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? { page: song().atlas.scenes[currentPage], index: currentPage }
      : null;
    state.page = nextPage;
    render();
  }

  async function search(query) {
    state.query = String(query || "").trim();
    state.results = [];
    state.error = "";
    if (state.query.length < 2) return render();
    state.searching = true;
    render();
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(state.query)}`);
      if (!response.ok) throw new Error("The local archive search is unavailable right now.");
      const payload = await response.json();
      state.results = payload.items || payload.results || [];
    } catch (error) {
      state.error = error.message || "The local archive search is unavailable right now.";
    }
    state.searching = false;
    render();
  }

  async function openTrack(id) {
    state.searching = true;
    state.error = "";
    render();
    try {
      const response = await fetch(`/api/track/${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error("That chart profile could not be opened.");
      state.track = apiTrack(await response.json());
      const entry = atlasEntryForTrack(state.track);
      if (entry) activateAtlasSong(entry);
      state.view = "lab";
    } catch (error) {
      state.error = error.message || "That chart profile could not be opened.";
    }
    state.searching = false;
    render();
  }

  function save() {
    try { localStorage.setItem(keptStorageKey(), JSON.stringify({ ...state.draft, savedAt: new Date().toISOString() })); } catch (_) {}
    const message = document.createElement("div");
    message.className = "toast is-visible";
    message.innerHTML = `<span>Saved in The Listening Room.</span><button type="button" data-go="room">View it</button>`;
    document.body.append(message);
    setTimeout(() => message.remove(), 2400);
  }

  document.addEventListener("click", (event) => {
    const go = event.target.closest("[data-go]");
    if (go) {
      event.preventDefault();
      const destination = go.dataset.go;
      const requestedAtlas = go.dataset.atlasId ? songs[go.dataset.atlasId] : null;
      if (requestedAtlas) {
        state.track = configuredTrack(requestedAtlas);
        activateAtlasSong(requestedAtlas, { restore: destination === "kept" });
      }
      if (destination === "lab" && (!state.track || !(state.track.chartPoints || []).length)) return openTrack(`db-${song().databaseId}`);
      if (destination === "atlas") {
        const entry = atlasEntryForTrack(activeTrack());
        if (entry) activateAtlasSong(entry);
      }
      state.view = destination;
      if (state.view === "construction") state.constructionTitle = go.dataset.mapTitle || activeTrack().title;
      if (state.view === "atlas") {
        state.page = 0;
        state.turn = "open";
      }
      render();
      return;
    }
    const track = event.target.closest("[data-track-id]");
    if (track) return openTrack(track.dataset.trackId);
    const page = event.target.closest("button[data-page]");
    if (page) {
      changeAtlasPage(Number(page.dataset.page));
      return;
    }
    const step = event.target.closest("[data-step]");
    if (step) {
      const amount = Number(step.dataset.step);
      changeAtlasPage(Math.max(0, Math.min(song().atlas.scenes.length - 1, state.page + amount)));
      return;
    }
    if (event.target.closest("[data-save]")) save();
  });

  document.addEventListener("submit", (event) => {
    if (event.target.matches('[data-form="search"]')) {
      event.preventDefault();
      return search(new FormData(event.target).get("query"));
    }
    if (event.target.matches('[data-form="kept"]')) {
      event.preventDefault();
      const form = new FormData(event.target);
      state.draft = { line: String(form.get("line") || "").trim(), detail: String(form.get("detail") || "").trim(), place: String(form.get("place") || "").trim(), scent: String(form.get("scent") || "").trim(), space: String(form.get("space") || "").trim() };
      state.building = true;
      render();
      setTimeout(() => { state.building = false; state.made = true; render(); }, 1000);
    }
  });

  loadDraftForAtlas(defaultSong());
  render();
})();
