import fs from "node:fs/promises";

const now = new Date();
const day = now.toISOString().slice(0, 10);
const HOUR = 60 * 60 * 1000;
const timeout = ms => AbortSignal.timeout(ms);
async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "ExpertCoupon-source-diversification/1.0" }, signal: timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
  return response.json();
}
async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return fallback; }
}
async function writeJson(file, value) {
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2) + "\n");
}
const norm = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/\b(the|fc|afc|cf|sc|ac|club)\b/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
const validTeam = value => Boolean(String(value || "").trim()) && !/^(tbd|tbc|tba|unknown|home team|away team|team [ab])$/i.test(String(value).trim());

async function collectSportingEvents(existingFixtures) {
  const cachePath = "data/sporting-events-cache.json";
  const statusPath = "data/sporting-events-status.json";
  let cache = await readJson(cachePath, { generated_at: null, events: [] });
  let status = await readJson(statusPath, { provider: "Sporting Events", requests_made: 0 });
  const slot = Math.floor(now.getTime() / (4 * HOUR));
  const cacheAge = cache.generated_at ? now.getTime() - Date.parse(cache.generated_at) : Infinity;
  const cacheFresh = Number.isFinite(cacheAge) && cacheAge >= 0 && cacheAge <= 8 * HOUR;
  if (status.last_attempt_slot !== slot) {
    status = { ...status, last_attempt_slot: slot, last_attempt_at: now.toISOString(), state: "request_started", requests_made: 0 };
    const feeds = [
      ["football", "https://sporting-events.org/data/football.json"],
      ["basketball", "https://sporting-events.org/data/nba.json"]
    ];
    const events = [];
    const errors = [];
    for (const [sport, url] of feeds) {
      try {
        status.requests_made++;
        const payload = await fetchJson(url);
        if (!Array.isArray(payload.events)) throw new Error("Unexpected events payload");
        for (const event of payload.events) events.push({ ...event, _sport: sport, _feed_url: url, _generated_at: payload.generated || null });
      } catch (error) { errors.push({ sport, url, error: String(error).slice(0, 240) }); }
    }
    if (events.length) {
      cache = { generated_at: now.toISOString(), events, errors };
      await writeJson(cachePath, cache);
    } else if (!cacheFresh) {
      cache = { generated_at: null, events: [], errors };
    }
    status = {
      ...status,
      state: errors.length ? (events.length ? "partial" : cacheFresh ? "cached_fallback" : "unavailable") : "completed",
      errors, events_seen: events.length, completed_at: now.toISOString()
    };
    await writeJson(statusPath, status);
  }
  const usableCache = cache.generated_at && cacheFresh || cache.generated_at && now.getTime() - Date.parse(cache.generated_at) <= 8 * HOUR;
  const matches = [];
  let rejected = 0, footballCrossChecks = 0, nbaAdded = 0, nbaEnriched = 0;
  const teamKey = value => {
    const valueNorm = norm(value).replace(/\b(the|fc|afc|cf|sc|ac|club)\b/g, " ").replace(/\s+/g, " ").trim();
    const aliases = new Map([["la clippers", "los angeles clippers"], ["los angeles clippers", "los angeles clippers"]]);
    return aliases.get(valueNorm) || valueNorm;
  };
  const findExisting = (sport, home, away, kickoff) => {
    const h = teamKey(home), a = teamKey(away), t = kickoff.getTime();
    return existingFixtures.find(match => {
      if (match.sport !== sport || teamKey(match.home) !== h || teamKey(match.away) !== a) return false;
      const existingTime = Date.parse(match.date || "");
      return Number.isFinite(existingTime) && Math.abs(existingTime - t) <= 36 * HOUR;
    }) || null;
  };
  if (usableCache) for (const event of cache.events || []) {
    const sport = event._sport;
    if (!["football", "basketball"].includes(sport) || event.status !== "scheduled") continue;
    const home = String(event.home_team || "").trim();
    const away = String(event.away_team || "").trim();
    const date = String(event.date_utc || "").slice(0, 10);
    const time = String(event.time_utc || "").slice(0, 5);
    if (!validTeam(home) || !validTeam(away) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { rejected++; continue; }
    const kickoff = new Date(date + "T" + time + ":00Z");
    if (!Number.isFinite(kickoff.getTime()) || kickoff <= now || kickoff.getTime() > now.getTime() + 45 * 24 * HOUR) { rejected++; continue; }
    const sourceUrl = sport === "basketball" ? "https://sporting-events.org/data/nba/" : "https://sporting-events.org/data/";
    const eventUrl = String(event.url || "").startsWith("https://sporting-events.org/event/") ? event.url : sourceUrl;
    const ext = `sporting-events:${sport}:${event.match ?? norm(home)+"-"+norm(away)}:${date}`;
    const existing = findExisting(sport, home, away, kickoff);
    const sourceRecord = {
      source: "Sporting Events", source_url: sourceUrl, verified_at: cache.generated_at || now.toISOString(),
      external_id: ext, event_url: eventUrl, license: "Free with attribution"
    };
    if (sport === "football") {
      // The general football feed does not identify the league reliably. It may
      // corroborate an existing fixture, but it must not create generic "Football" cards.
      if (!existing) { rejected++; continue; }
      existing.sources = [...new Set([...(existing.sources || (existing.source ? [existing.source] : [])), "Sporting Events"])];
      existing.source_urls = [...new Set([...(existing.source_urls || []), sourceUrl, eventUrl])];
      const records = [...(existing.source_records || []), sourceRecord];
      existing.source_records = [...new Map(records.map(row => [`${row.source}|${row.external_id}`, row])).values()];
      existing.sporting_events_event_url = eventUrl;
      footballCrossChecks++;
      continue;
    }
    if (existing) {
      existing.sources = [...new Set([...(existing.sources || (existing.source ? [existing.source] : [])), "Sporting Events"])];
      existing.source_urls = [...new Set([...(existing.source_urls || []), sourceUrl, eventUrl])];
      const records = [...(existing.source_records || []), sourceRecord];
      existing.source_records = [...new Map(records.map(row => [`${row.source}|${row.external_id}`, row])).values()];
      existing.sporting_events_event_url = eventUrl;
      nbaEnriched++;
      continue;
    }
    matches.push({
      id: ext, sport: "basketball", home, away, date: kickoff.toISOString(), competition: "NBA",
      status: "upcoming", venue: event.city || null, country: event.country || "United States",
      source: "Sporting Events", source_url: sourceUrl, source_urls: [sourceUrl, eventUrl],
      source_records: [sourceRecord], sporting_events_event_url: eventUrl,
      verified_at: cache.generated_at || now.toISOString(),
      source_data_quality: { kickoff_precision: "minute", timezone: "UTC", status_from_provider: event.status, attribution_required: true }
    });
    nbaAdded++;
  }
  status = {
    ...status, cache_age_hours: Number.isFinite(cacheAge) ? Math.round(cacheAge / HOUR * 10) / 10 : null,
    cache_used: Boolean(usableCache), accepted_new_nba_fixtures: nbaAdded,
    football_cross_checks: footballCrossChecks, nba_existing_fixtures_enriched: nbaEnriched,
    rejected_missing_past_or_out_of_window: rejected
  };
  await writeJson(statusPath, status);
  return matches;
}

async function collectOpenFootball(existingFixtures) {
  const cachePath = "data/openfootball-cache.json";
  const statusPath = "data/openfootball-status.json";
  let cache = await readJson(cachePath, { generated_at: null, fixtures: [] });
  let status = await readJson(statusPath, { provider: "OpenFootball", requests_made: 0 });
  if (status.last_attempt_date !== day) {
    const season = now.getUTCFullYear() + "-" + String((now.getUTCFullYear() + 1) % 100).padStart(2, "0");
    const files = ["en.1.json", "en.2.json", "de.1.json", "es.1.json", "fr.1.json", "it.1.json", "nl.1.json", "pt.1.json"];
    const fixtures = [];
    const errors = [];
    status = { ...status, last_attempt_date: day, last_attempt_at: now.toISOString(), state: "request_started", requests_made: 0 };
    for (const file of files) {
      const url = `https://raw.githubusercontent.com/openfootball/football.json/master/${season}/${file}`;
      try {
        status.requests_made++;
        const payload = await fetchJson(url);
        if (!Array.isArray(payload.matches)) throw new Error("Unexpected matches payload");
        for (const match of payload.matches) {
          const date = String(match.date || "").slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !validTeam(match.team1) || !validTeam(match.team2)) continue;
          fixtures.push({ date, home: match.team1, away: match.team2, competition: payload.name || file, file, score: match.score || null });
        }
      } catch (error) { errors.push({ file, error: String(error) }); }
    }
    if (fixtures.length) {
      cache = { generated_at: now.toISOString(), season, fixtures, errors };
      await writeJson(cachePath, cache);
    }
    status = { ...status, state: errors.length ? (fixtures.length ? "partial" : "error") : "completed", errors, fixtures_seen: fixtures.length, completed_at: now.toISOString() };
    await writeJson(statusPath, status);
  }
  const recordsAdded = [];
  for (const row of cache.fixtures || []) {
    const rowTime = Date.parse(row.date + "T12:00:00Z");
    const home = norm(row.home), away = norm(row.away);
    const target = existingFixtures.find(match => {
      if (match.sport !== "football" || norm(match.home) !== home || norm(match.away) !== away) return false;
      const matchTime = Date.parse(match.date || "");
      return Number.isFinite(matchTime) && Math.abs(matchTime - rowTime) <= 36 * HOUR;
    });
    if (!target) continue;
    const sourceUrl = `https://github.com/openfootball/football.json/blob/master/${cache.season}/${row.file}`;
    const externalId = `openfootball:${cache.season}:${row.file}:${row.date}:${home}:${away}`;
    target.sources = [...new Set([...(target.sources || []), "OpenFootball"])];
    target.source_urls = [...new Set([...(target.source_urls || []), sourceUrl])];
    target.source_records = [...(target.source_records || []), {
      source: "OpenFootball", source_url: sourceUrl, verified_at: cache.generated_at || now.toISOString(),
      external_id: externalId, date_precision: "date_only", role: "independent_fixture_date_cross_check"
    }];
    recordsAdded.push(externalId);
  }
  status = { ...status, matched_existing_fixtures: recordsAdded.length, unmatched_fixture_dates: Math.max(0, (cache.fixtures || []).length - recordsAdded.length) };
  await writeJson(statusPath, status);
  return { recordsAdded: recordsAdded.length, fixturesSeen: (cache.fixtures || []).length };
}

function parseCsv(text) {
  const rows = []; let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field.replace(/\r$/, "")); if (row.some(Boolean)) rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const headers = (rows.shift() || []).map(x => x.trim());
  return rows.map(values => Object.fromEntries(headers.map((key, i) => [key, values[i] ?? ""])));
}

async function collectForecastZonePriors() {
  const outputPath = "data/football-statistical-priors.json";
  const statusPath = "data/forecast-zone-status.json";
  let existing = await readJson(outputPath, null);
  let status = await readJson(statusPath, {});
  if (status.last_attempt_date !== day || !existing) {
    const files = [
      ["league_seasons", "https://forecast.zone/api/data/dataset.league-seasons.csv"],
      ["bundesliga", "https://forecast.zone/api/data/dataset.team-seasons.bundesliga-4na7kwm4.csv"],
      ["eredivisie", "https://forecast.zone/api/data/dataset.team-seasons.eredivisie-cbwhba9m.csv"],
      ["la_liga", "https://forecast.zone/api/data/dataset.team-seasons.la-liga-e3gbxabh.csv"],
      ["ligue_1", "https://forecast.zone/api/data/dataset.team-seasons.ligue-1-sarnpy9y.csv"],
      ["mls", "https://forecast.zone/api/data/dataset.team-seasons.major-league-soccer-39m6bjsm.csv"],
      ["premier_league", "https://forecast.zone/api/data/dataset.team-seasons.premier-league-c2ke88qt.csv"],
      ["primeira_liga", "https://forecast.zone/api/data/dataset.team-seasons.primeira-liga-vnfvs87e.csv"],
      ["pro_league", "https://forecast.zone/api/data/dataset.team-seasons.pro-league-438c8yhz.csv"],
      ["serie_a", "https://forecast.zone/api/data/dataset.team-seasons.serie-a-ytzm7dja.csv"],
      ["super_lig", "https://forecast.zone/api/data/dataset.team-seasons.super-lig-jy5bp8b2.csv"]
    ];
    const datasets = {}; const errors = [];
    for (const [id, url] of files) {
      try {
        const response = await fetch(url, { headers: { accept: "text/csv", "user-agent": "ExpertCoupon-licensed-statistical-reference/1.0" }, signal: timeout(15000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        datasets[id] = parseCsv(await response.text());
      } catch (error) { errors.push({ id, url, error: String(error) }); }
    }
    if (Object.keys(datasets).length) {
      existing = {
        schema_version: 1, generated_at: now.toISOString(),
        policy: "Season-level context only. Never treat aggregate values as match-specific statistics, live form, confirmed lineups, or match predictions. Use match counts and data_to freshness.",
        source: "Forecast.Zone", source_url: "https://forecast.zone/data", upstream_dependency: "API-Football",
        attribution: "Data: Forecast.Zone (forecast.zone), CC BY 4.0",
        license: "CC-BY-4.0", methodology_url: "https://forecast.zone/methodology",
        datasets
      };
      await writeJson(outputPath, existing);
    }
    status = { provider: "Forecast.Zone", last_attempt_date: day, state: errors.length ? (Object.keys(datasets).length ? "partial" : "error") : "completed", datasets_collected: Object.keys(datasets), errors, completed_at: now.toISOString() };
    await writeJson(statusPath, status);
  }
  return { datasets: Object.keys(existing?.datasets || {}).length, rows: Object.values(existing?.datasets || {}).reduce((n, rows) => n + rows.length, 0) };
}

export async function collectDiversifiedSources(fixtures) {
  const sporting = await collectSportingEvents(fixtures);
  const openfootball = await collectOpenFootball(fixtures);
  const forecast = await collectForecastZonePriors();
  console.log("Diversified sources:", JSON.stringify({
    sporting_events_fixtures: sporting.length,
    openfootball_date_cross_checks: openfootball.recordsAdded,
    openfootball_fixtures_seen: openfootball.fixturesSeen,
    forecast_zone_datasets: forecast.datasets,
    forecast_zone_rows: forecast.rows
  }));
  return sporting;
}
