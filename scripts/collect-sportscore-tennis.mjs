import fs from "node:fs/promises";

const API = "https://sportscore.com/api/widget/matches/?sport=tennis&limit=50";
const SLOT_MS = 4 * 60 * 60 * 1000;
const slot = Math.floor(Date.now() / SLOT_MS);
const cachePath = "data/sportscore-tennis-cache.json";
const statusPath = "data/sportscore-tennis-status.json";
const now = new Date();

async function readJson(path, fallback) {
  try { return JSON.parse(await fs.readFile(path, "utf8")); } catch { return fallback; }
}
async function writeJson(path, value) {
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(path, JSON.stringify(value, null, 2) + "\n");
}
function first(...values) {
  return values.find(value => value !== undefined && value !== null && value !== "");
}
function name(value) {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (value && typeof value === "object") return String(first(value.name, value.display_name, value.full_name, value.short_name, value.player_name, "")).trim();
  return "";
}
function rowsFrom(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.matches)) return payload.matches;
  if (Array.isArray(payload?.data?.matches)) return payload.data.matches;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
}
function matchDate(match) {
  if (match.date && match.time && !String(match.date).includes("T")) {
    const parsed = new Date(String(match.date).slice(0, 10) + "T" + String(match.time).replace(/Z$/i, ""));
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  for (const raw of [match.start_time, match.kickoff, match.datetime, match.date_time, match.date]) {
    if (!raw) continue;
    const parsed = new Date(raw);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return null;
}
function isFinished(match) {
  const status = String(first(match.status, match.match_status, match.state, match.status_text, match.status_detail, "")).toLowerCase().replace(/[.\s-]+/g, "_");
  return /^(finished|finish|final|full_time|ft|completed|ended|match_finished|after_extra_time|retired|walkover|wo)$/.test(status);
}
function compactStatistics(match) {
  const result = {};
  const allowed = /^(home_score|away_score|home_sets|away_sets|score|scores|periods|sets|statistics|stats|point_by_point|points|events|timeline|lineups|duration|round|stage|surface|court|venue|stadium|competition|league|tournament|home_team|away_team|home|away|players|home_player|away_player|player_statistics|match_statistics|home_stats|away_stats|serve|return|aces|double_faults|first_serve|break_points|winners|unforced_errors|status|match_status|start_time|kickoff|datetime|date|time|id|match_id|slug|winner|winner_id|home_id|away_id|home_team_id|away_team_id)$/i;
  for (const [key, value] of Object.entries(match)) {
    if (!allowed.test(key) || value === undefined || value === null) continue;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || Array.isArray(value) || (typeof value === "object" && value)) {
      result[key] = value;
    }
  }
  return result;
}
function normalize(match) {
  const home = name(first(match.home_team, match.home, match.player1, match.home_player, match.competitor1));
  const away = name(first(match.away_team, match.away, match.player2, match.away_player, match.competitor2));
  const date = matchDate(match);
  const id = first(match.id, match.match_id, match.slug);
  if (!home || !away || home === away || !date || !id || !isFinished(match)) return null;
  const competition = name(first(match.competition, match.league, match.tournament, match.event_name)) || "Tennis · compétition non précisée";
  const scoreHome = first(match.home_score, match.score_home, match.homeScore, match.player1_score);
  const scoreAway = first(match.away_score, match.score_away, match.awayScore, match.player2_score);
  return {
    id: "sportscore-tennis:" + String(id),
    sport: "tennis",
    home, away,
    date: date.toISOString(),
    competition,
    status: "finished",
    ...(scoreHome !== undefined ? { home_score: scoreHome } : {}),
    ...(scoreAway !== undefined ? { away_score: scoreAway } : {}),
    venue: name(first(match.venue, match.stadium)) || null,
    sportscore_match_id: String(id),
    sportscore_match_data: compactStatistics(match),
    source: "SportScore",
    sources: ["SportScore"],
    source_url: "https://sportscore.com/",
    source_urls: ["https://sportscore.com/"],
    source_records: [{
      source: "SportScore",
      source_url: "https://sportscore.com/",
      external_id: String(id),
      verified_at: now.toISOString(),
      role: "tennis_recent_results_and_match_data",
      attribution: "Powered by SportScore"
    }],
    verified_at: now.toISOString()
  };
}

let status = await readJson(statusPath, {
  provider: "SportScore Tennis",
  last_attempt_slot: null,
  requests_made: 0,
  blocked_until_manual_review: false,
  state: "not_checked"
});
let cache = await readJson(cachePath, { generated_at: null, matches: [] });

if (status.blocked_until_manual_review) {
  console.log("SportScore Tennis paused after an access/quota refusal; no retry until manual review.");
} else if (status.last_attempt_slot !== slot) {
  status = { ...status, last_attempt_slot: slot, last_attempt_at: now.toISOString(), requests_made: 1, state: "request_started" };
  await writeJson(statusPath, status);
  try {
    const response = await fetch(API, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon/1.0 (free API; attribution: SportScore)" },
      signal: AbortSignal.timeout(12000)
    });
    if (response.status === 429 || response.status === 403) {
      status = { ...status, state: "blocked_until_manual_review", blocked_until_manual_review: true, http_status: response.status, completed_at: new Date().toISOString() };
      await writeJson(statusPath, status);
      console.log("SportScore Tennis paused after HTTP " + response.status + "; no retry.");
    } else if (!response.ok) {
      throw new Error("HTTP " + response.status);
    } else {
      const payload = await response.json();
      const rawRows = rowsFrom(payload);
      const matches = rawRows.map(normalize).filter(Boolean);
      cache = { generated_at: new Date().toISOString(), source: "SportScore", endpoint: "public /api/widget/matches/ tennis", count: matches.length, matches };
      await writeJson(cachePath, cache);
      status = { ...status, state: "completed", http_status: response.status, rows_received: rawRows.length, finished_results_saved: matches.length, completed_at: new Date().toISOString(), errors: [] };
      await writeJson(statusPath, status);
      console.log("SportScore Tennis: " + matches.length + " finished results normalized from " + rawRows.length + " widget records.");
    }
  } catch (error) {
    status = { ...status, state: "error_cached_fallback", completed_at: new Date().toISOString(), errors: [String(error).slice(0, 240)] };
    await writeJson(statusPath, status);
    console.log("SportScore Tennis unavailable; cached results retained: " + String(error).slice(0, 180));
  }
} else {
  console.log("SportScore Tennis skipped: four-hour request slot already used.");
}


 // The public match-detail endpoint is also free under /api/widget/.
 // Fetch details only for completed matches, at most 20 new records per four-hour slot.
 if (!status.blocked_until_manual_review && status.state === "completed" && status.details_attempt_slot !== slot) {
   status = { ...status, details_attempt_slot: slot, details_requests_made: 0 };
   await writeJson(statusPath, status);
   const detailCachePath = "data/sportscore-tennis-details-cache.json";
   const detailCache = await readJson(detailCachePath, { generated_at: null, details: {} });
   const details = detailCache.details && typeof detailCache.details === "object" ? detailCache.details : {};
   for (const match of (Array.isArray(cache.matches) ? cache.matches : [])) {
     const saved = details[String(match.sportscore_match_id || "")];
     if (saved) match.sportscore_match_data = { ...(match.sportscore_match_data || {}), ...saved };
   }
   const candidates = (Array.isArray(cache.matches) ? cache.matches : [])
     .filter(match => match.sportscore_match_id && !details[String(match.sportscore_match_id)])
     .slice(0, 20);
   for (const [index, match] of candidates.entries()) {
     if (index > 0) await new Promise(resolve => setTimeout(resolve, 300));
     const id = String(match.sportscore_match_id);
     try {
       const url = "https://sportscore.com/api/widget/match/?sport=tennis&id=" + encodeURIComponent(id) + "&src=expert-coupon-noca";
       const response = await fetch(url, {
         headers: { accept: "application/json", "user-agent": "ExpertCoupon/1.0 (free API; attribution: SportScore)" },
         signal: AbortSignal.timeout(10000)
       });
       status.details_requests_made = Number(status.details_requests_made || 0) + 1;
       status.requests_made = 1 + status.details_requests_made;
       if (response.status === 429 || response.status === 403) {
         status.state = "blocked_until_manual_review";
         status.blocked_until_manual_review = true;
         status.http_status = response.status;
         status.completed_at = new Date().toISOString();
         await writeJson(statusPath, status);
         console.log("SportScore tennis detail requests paused after HTTP " + response.status + "; no retry.");
         break;
       }
       if (!response.ok) {
         status.detail_errors = [...(status.detail_errors || []), { id, error: "HTTP " + response.status }];
         await writeJson(statusPath, status);
         break;
       }
       const payload = await response.json();
       const detail = payload?.match || payload?.data?.match || payload?.data || payload;
       if (!detail || typeof detail !== "object" || Array.isArray(detail)) continue;
       details[id] = compactStatistics(detail);
       detailCache.generated_at = new Date().toISOString();
       detailCache.details = details;
       await writeJson(detailCachePath, detailCache);
       const target = cache.matches.find(row => String(row.sportscore_match_id) === id);
       if (target) {
         target.sportscore_match_data = { ...(target.sportscore_match_data || {}), ...details[id] };
         target.sportscore_detail_fetched_at = new Date().toISOString();
       }
       await writeJson(cachePath, cache);
       await writeJson(statusPath, status);
     } catch (error) {
       status.detail_errors = [...(status.detail_errors || []), { id, error: String(error).slice(0, 180) }];
       await writeJson(statusPath, status);
       break;
     }
   }
   status = { ...status, state: status.blocked_until_manual_review ? status.state : "completed", details_cached: Object.keys(details).length, completed_at: new Date().toISOString() };
   await writeJson(statusPath, status);
 }

const matches = Array.isArray(cache.matches) ? cache.matches : [];
console.log("SportScore Tennis cached finished results available:", matches.length);
export const sportScoreTennisResults = matches;
