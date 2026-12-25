import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";

const execFileAsync = promisify(execFile);
const now = new Date().toISOString();
let previous = {};
try { previous = JSON.parse(await fs.readFile("data/external-sports-knowledge.json", "utf8")); } catch {}
const out = {
  schema_version: 1,
  generated_at: now,
  policy: "Historical and reference data only. Never treat as confirmed current fixture data. Every record retains source, licence and retrieval timestamp.",
  sources: { ...(previous.sources || {}) },
  team_results: (previous.team_results || []).filter(row => !["football", "basketball"].includes(row.sport)),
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

// EloCross: international national-team results and Elo ratings. Only ingest the openly licensed CSV results.
const eloSports = [
  ["football", "soccer", "CC0-1.0"],
  ["rugby", "rugby", "CC-BY-SA-4.0"],
  ["basketball", "basketball", "CC-BY-SA-4.0"],
  ["volleyball", "volleyball", "CC-BY-SA-4.0"],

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
await fs.writeFile("data/external-sports-knowledge.json", JSON.stringify(out) + "\n");
console.log("External sports knowledge:", JSON.stringify({
  elo_results: out.team_results.length,
  archived_cricket_matches_retained: out.cricket_match_summaries.length,
  nfl_reference_retained: Boolean(out.nfl_reference),
  errors: out.errors.length
}));
