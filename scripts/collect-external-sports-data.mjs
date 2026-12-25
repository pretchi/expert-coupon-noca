import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";

const execFileAsync = promisify(execFile);
const now = new Date().toISOString();
const out = {
  schema_version: 1,
  generated_at: now,
  policy: "Historical and reference data only. Never treat as confirmed current fixture data. Every record retains source, licence and retrieval timestamp.",
  sources: {},
  team_results: [],
  cricket_match_summaries: [],
  nfl_player_stats: [],
  nfl_reference: { status: "not_checked" },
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
  ["handball", "handball", "CC-BY-SA-4.0"],
  ["ice_hockey", "ice-hockey", "CC-BY-SA-4.0"],
  ["cricket", "cricket", "CC-BY-SA-4.0"]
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

// Cricsheet: compact recent-played archive, not the 150 MB all-time archive.
try {
  const url = "https://cricsheet.org/downloads/recently_played_7_json.zip";
  const response = await safeFetch(url);
  const bytes = Buffer.from(await response.arrayBuffer());
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-cricsheet-"));
  const zipPath = path.join(temp, "recent.zip");
  const extractPath = path.join(temp, "json");
  await fs.mkdir(extractPath);
  await fs.writeFile(zipPath, bytes);
  await execFileAsync("unzip", ["-oq", zipPath, "-d", extractPath], { maxBuffer: 8 * 1024 * 1024 });
  const files = [];
  async function walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith(".json")) files.push(full);
    }
  }
  await walk(extractPath);
  for (const file of files) {
    try {
      const match = JSON.parse(await fs.readFile(file, "utf8"));
      const info = match.info || {};
      const teams = info.teams || [];
      const innings = match.innings || [];
      const batters = {}, bowlers = {};
      let totalRuns = 0, wickets = 0, deliveries = 0;
      for (const inning of innings) for (const over of inning.overs || []) for (const delivery of over.deliveries || []) {
        deliveries++;
        const batter = delivery.batter;
        const runs = delivery.runs || {};
        totalRuns += Number(runs.total || 0);
        if (batter) {
          const entry = batters[batter] || (batters[batter] = { runs: 0, balls: 0, fours: 0, sixes: 0 });
          entry.runs += Number(runs.batter || 0);
          if (!(delivery.extras && (delivery.extras.wides || delivery.extras.noballs))) entry.balls++;
          if (Number(runs.batter) === 4) entry.fours++;
          if (Number(runs.batter) === 6) entry.sixes++;
        }
        const bowler = delivery.bowler;
        if (bowler) {
          const entry = bowlers[bowler] || (bowlers[bowler] = { runs_conceded: 0, wickets: 0, balls: 0 });
          entry.runs_conceded += Number(runs.total || 0) - Number((delivery.extras || {}).byes || 0) - Number((delivery.extras || {}).legbyes || 0);
          if (!(delivery.extras && (delivery.extras.wides || delivery.extras.noballs))) entry.balls++;
        }
        for (const wicket of delivery.wickets || []) {
          wickets++;
          const credited = !["run out", "retired hurt", "obstructing the field"].includes(String(wicket.kind || "").toLowerCase());
          if (credited && delivery.bowler) bowlers[delivery.bowler].wickets++;
        }
      }
      const date = (info.dates || [])[0] || null;
      if (!date || teams.length < 2) continue;
      out.cricket_match_summaries.push({
        sport: "cricket", date, teams, gender: info.gender || null,
        match_type: info.match_type || null, competition: info.event?.name || null,
        venue: info.venue || null, city: info.city || null, outcome: info.outcome || null,
        player_of_match: info.player_of_match || [], innings_count: innings.length,
        deliveries, total_runs: totalRuns, wickets,
        batting: batters, bowling: bowlers,
        source: "Cricsheet", source_url: url, license: "ODbL-1.0", retrieved_at: now
      });
    } catch (error) {
      out.errors.push({ source: "Cricsheet/file", file: path.basename(file), error: String(error) });
    }
  }
  await fs.rm(temp, { recursive: true, force: true });
  out.sources.cricsheet = { status: "collected", matches: out.cricket_match_summaries.length, url, license: "ODbL-1.0", scope: "recently played matches; ball-by-ball summaries", retrieved_at: now };
} catch (error) {
  out.sources.cricsheet = { status: "error", error: String(error), retrieved_at: now };
  out.errors.push({ source: "Cricsheet", error: String(error) });
}

// nflverse: fetch weekly player-level NFL statistics for the current season.
try {
  const response = await safeFetch("https://api.github.com/repos/nflverse/nflverse-data/releases/tags/stats_player");
  const release = await response.json();
  const currentSeason = new Date().getUTCFullYear();
  const years = [currentSeason, currentSeason - 1];
  const asset = (release.assets || []).find(item =>
    years.some(year => item.name === "stats_player_week_" + year + ".csv.gz")
  );
  if (!asset) throw new Error("No current or previous season weekly player-stat asset found.");
  const dataResponse = await safeFetch(asset.browser_download_url);
  const csv = gunzipSync(Buffer.from(await dataResponse.arrayBuffer())).toString("utf8");
  const rows = csvRows(csv);
  const keep = [
    "player_id", "player_display_name", "position", "season", "week", "season_type",
    "game_id", "team", "opponent_team", "completions", "attempts", "passing_yards",
    "passing_tds", "passing_interceptions", "carries", "rushing_yards", "rushing_tds",
    "receptions", "targets", "receiving_yards", "receiving_tds", "def_tackles",
    "def_sacks", "def_interceptions", "fg_made", "pat_made"
  ];
  out.nfl_player_stats = rows.filter(row => row.game_id && row.player_id).map(row => {
    const item = {};
    for (const key of keep) if (row[key] !== undefined && row[key] !== "") item[key] = row[key];
    return item;
  });
  out.nfl_reference = {
    status: "collected", release: release.tag_name || "stats_player",
    asset_name: asset.name, download_url: asset.browser_download_url,
    updated_at: asset.updated_at || release.published_at || null,
    rows: out.nfl_player_stats.length, license: "CC-BY-4.0",
    attribution: "nflverse and upstream data providers identified in the release",
    note: "Weekly player-level NFL statistics; no FTN-labelled dataset included."
  };
  out.sources.nflverse = {
    status: "collected", rows: out.nfl_player_stats.length,
    url: asset.browser_download_url, license: "CC-BY-4.0",
    scope: "weekly player statistics, game keyed", retrieved_at: now
  };
} catch (error) {
  out.nfl_reference = { status: "error", error: String(error) };
  out.sources.nflverse = { status: "error", url: "https://github.com/nflverse/nflverse-data/releases/tag/stats_player", license: "CC-BY-4.0", retrieved_at: now };
  out.errors.push({ source: "nflverse", error: String(error) });
}

await fs.mkdir("data", { recursive: true });
await fs.writeFile("data/external-sports-knowledge.json", JSON.stringify(out) + "\n");
console.log("External sports knowledge:", JSON.stringify({
  elo_results: out.team_results.length,
  cricsheet_matches: out.cricket_match_summaries.length,
  nflverse: out.nfl_reference.status,
  nfl_player_rows: out.nfl_player_stats.length,
  errors: out.errors.length
}));
