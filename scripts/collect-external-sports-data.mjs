import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readIndexedJson, writeIndexedJson } from "./indexed-match-store.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";

const execFileAsync = promisify(execFile);
const now = new Date().toISOString();
let previous = {};
try { previous = await readIndexedJson("data/external-sports-knowledge.json"); } catch { try { previous = JSON.parse(await fs.readFile("data/external-sports-knowledge.json", "utf8")); } catch {} }
const out = {
  schema_version: 1,
  generated_at: now,
  policy: "Historical and reference data only. Never treat as confirmed current fixture data. Every record retains source, licence and retrieval timestamp.",
  sources: { ...(previous.sources || {}) },
  team_results: (previous.team_results || []).filter(row => !["football", "basketball"].includes(row.sport) || row.source === "OpenFootball World"),
  cricket_match_summaries: previous.cricket_match_summaries || [],
  nfl_player_stats: previous.nfl_player_stats || [],
  nfl_reference: previous.nfl_reference || { status: "paused; previous archive retained" },
  errors: []
};
const csvRows = text => {
  const rows = [];
  let row = [], field = "", quoted = false;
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
};
const safeFetch = async (url, options = {}) => {
  const response = await fetch(url, { headers: { "user-agent": "ExpertCoupon-OpenSportsResearch/1.0", accept: "*/*", ...(options.headers || {}) }, signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error("HTTP " + response.status + " " + url);
  return response;
};
const norm = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();


/**
 * OpenFootball World: Algerian Ligue 1 2025/26 historical results.
 * Historical reference only; never create current fixtures from this feed.
 * The dataset is CC0 and cites RSSSF as its underlying season source.
 */
const algeriaWorldStatusPath = "data/openfootball-world-algeria-status.json";
const algeriaWorldUrl = "https://raw.githubusercontent.com/openfootball/world/master/africa/algeria/2025-26_dz1.txt";
let algeriaWorldStatus = {};
try { algeriaWorldStatus = JSON.parse(await fs.readFile(algeriaWorldStatusPath, "utf8")); } catch {}
if (algeriaWorldStatus.last_attempt_date !== now.slice(0, 10)) {
  try {
    const response = await safeFetch(algeriaWorldUrl, { headers: { accept: "text/plain" } });
    const body = await response.text();
    const rows = [];
    let currentYear = 2025;
    let currentMonth = 0;
    const months = new Map(["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m, i) => [m, i]));
    let currentDate = null;
    for (const line of body.split(/\r?\n/)) {
      const dateMatch = line.match(/^\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+([A-Z][a-z]{2})\s+(\d{1,2})(?:\s+(\d{4}))?\s*$/);
      if (dateMatch) {
        const month = months.get(dateMatch[1]);
        if (dateMatch[3]) currentYear = Number(dateMatch[3]);
        else if (month < currentMonth - 5) currentYear++;
        currentMonth = month;
        const stamp = new Date(Date.UTC(currentYear, month, Number(dateMatch[2])));
        currentDate = Number.isFinite(stamp.getTime()) ? stamp.toISOString().slice(0, 10) : null;
        continue;
      }
      const match = line.match(/^\s*(.+?)\s+v\s+(.+?)\s+(\d{1,2})\s*-\s*(\d{1,2})\s*$/);
      if (!match || !currentDate) continue;
      const home = match[1].trim(), away = match[2].trim();
      if (!home || !away || home.length > 90 || away.length > 90) continue;
      rows.push({
        sport: "football", level: "club", country: "Algeria",
        competition: "Algerian Ligue Professionnelle 1",
        date: currentDate, home, away,
        home_score: Number(match[3]), away_score: Number(match[4]),
        source: "OpenFootball World", source_url: algeriaWorldUrl,
        source_record_url: "https://www.rsssf.org/tablesa/alg2026.html",
        license: "CC0-1.0", retrieved_at: now,
        result: Number(match[3]) > Number(match[4]) ? "home_win"
          : Number(match[3]) < Number(match[4]) ? "away_win" : "draw"
      });
    }
    const unique = [...new Map(rows.map(row =>
      [row.date + "|" + norm(row.home) + "|" + norm(row.away), row])).values()];
    if (unique.length < 100) throw new Error("OpenFootball World Algeria dataset failed minimum coverage validation: " + unique.length + " rows");
    out.team_results = out.team_results.filter(row => row.source !== "OpenFootball World");
    out.team_results.push(...unique);
    out.sources["openfootball-world-algeria"] = {
      status: "collected", rows: unique.length, url: algeriaWorldUrl,
      upstream_reference: "https://www.rsssf.org/tablesa/alg2026.html",
      license: "CC0-1.0", scope: "Algerian Ligue 1 2025/26 historical results only",
      current_fixtures: false, retrieved_at: now
    };
    algeriaWorldStatus = {
      provider: "OpenFootball World", state: "completed",
      last_attempt_date: now.slice(0, 10), retrieved_at: now,
      rows: unique.length, errors: []
    };
  } catch (error) {
    algeriaWorldStatus = {
      provider: "OpenFootball World", state: "error_no_retry_today",
      last_attempt_date: now.slice(0, 10), retrieved_at: now,
      error: String(error).slice(0, 240)
    };
    out.errors.push({ source: "OpenFootball World / Algeria", error: String(error) });
  }
  await fs.writeFile(algeriaWorldStatusPath, JSON.stringify(algeriaWorldStatus, null, 2) + "\n");
} else if (algeriaWorldStatus.state === "completed") {
  // Historical rows were retained from the previous committed knowledge file above.
}

// EloCross: international national-team results and Elo ratings. Only ingest the openly licensed CSV results.
const eloSports = [
  ["football", "soccer", "CC0-1.0"],
  ["basketball", "basketball", "CC-BY-SA-4.0"]
];
for (const [sport, slug, license] of eloSports) {
  const url = "https://elocross.com/" + slug + "/matches.csv";
  try {
    const response = await safeFetch(url, { headers: { accept: "text/csv" } });
    const rows = csvRows(await response.text());
    const historyCutoff = new Date(Date.now() - 8 * 365.25 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let added = 0;
    for (const row of rows) {
      const date = String(row.date || "").slice(0, 10);
      const home = row.home, away = row.away;
      const hs = Number(row.home_score), as = Number(row.away_score);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < historyCutoff || !home || !away || !Number.isFinite(hs) || !Number.isFinite(as)) continue;
      out.team_results.push({
        sport, level: "national_team", date, home, away, home_score: hs, away_score: as,
        competition: row.competition || null, neutral: row.neutral === "1",
        source: "EloCross", source_url: url, source_record_url: row.source_url || null,
        license: row.license || license, retrieved_at: now,
        result: hs > as ? "home_win" : hs < as ? "away_win" : "draw"
      });
      added++;
    }
    out.sources["elocross-" + sport] = { status: "collected", rows: added, url, license, scope: "national teams only", retrieved_at: now };
  } catch (error) {
    out.sources["elocross-" + sport] = { status: "error", url, license, error: String(error), retrieved_at: now };
    out.errors.push({ source: "EloCross/" + sport, error: String(error) });
  }
}

// Cricket is paused for new collection. Existing internal cricket summaries are retained unchanged.
out.sources.cricsheet = previous.sources?.cricsheet
  ? { ...previous.sources.cricsheet, status: "paused; historical archive retained" }
  : { status: "paused; no historical archive existed" };

// NFL is outside the active football/basketball scope. Preserve any prior internal reference without new requests.
out.sources.nflverse = previous.sources?.nflverse
  ? { ...previous.sources.nflverse, status: "paused; historical reference retained" }
  : { status: "paused; no historical reference existed" };

await fs.mkdir("data", { recursive: true });
await writeIndexedJson("data/external-sports-knowledge.json", out, {
  team_results: { chunkSize: 400, key: row => row.id || row.event_id || [row.sport, row.date, row.home, row.away].join("|") },
  cricket_match_summaries: { chunkSize: 100, key: row => row.id || row.match_id || row.event_id || [row.date, row.venue, Array.isArray(row.teams) ? row.teams.join("-") : row.teams].join("|") },
  nfl_player_stats: { chunkSize: 400, key: row => row.id || [row.game_id, row.player_id, row.week, row.season, row.player_name].join("|") }
});
console.log("External sports knowledge:", JSON.stringify({
  elo_results: out.team_results.length,
  archived_cricket_matches_retained: out.cricket_match_summaries.length,
  nfl_reference_retained: Boolean(out.nfl_reference),
  errors: out.errors.length
}));
