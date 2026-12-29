import fs from "node:fs/promises";
import { createHash } from "node:crypto";

const API = "https://sportapi.ai/api";
const KEY = process.env.SPORTAPI_API_KEY || "";
const now = new Date();
const today = now.toISOString().slice(0, 10);
const statusPath = "data/sportapi-status.json";
const matchesPath = "data/matches.json";
const registryPath = "data/source-registry.json";
const read = async (file, fallback) => {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return fallback; }
};
const write = async (file, value) => {
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2) + "\n");
};
const norm = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/\b(fc|afc|cf|sc|ac|club)\b/g, " ")
  .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
let status = await read(statusPath, {
  provider: "SportAPI.ai", schema_version: 1, requests_made: 0,
  blocked_until_manual_review: false
});

if (!KEY) {
  status = { ...status, state: "waiting_for_api_key", last_checked: now.toISOString(),
    requests_made: 0, note: "No API request made; configure SPORTAPI_API_KEY in GitHub Actions secrets." };
  await write(statusPath, status);
  console.log("SportAPI.ai skipped: key missing; zero requests.");
  process.exit(0);
}
if (status.blocked_until_manual_review) {
  console.log("SportAPI.ai blocked until manual review; zero requests.");
  process.exit(0);
}
if (status.auto_reactivate_at && Date.parse(status.auto_reactivate_at) > now.getTime()) {
  console.log("SportAPI.ai quota reset pending until " + status.auto_reactivate_at + "; zero requests.");
  process.exit(0);
}
if (status.auto_reactivate_at && Date.parse(status.auto_reactivate_at) <= now.getTime()) {
  status.blocked_until_manual_review = false;
  status.state = "quota_reset_ready";
  delete status.auto_reactivate_at;
  delete status.block_reason;
  await write(statusPath, status);
}
// Validate cached SportAPI images before treating the daily logo job as complete.
// The provider can return the same generic placeholder image for many unrelated teams.
const logoCachePath = "data/sportapi-team-logos.json";
const logoCache = await read(logoCachePath, { schema_version: 1, provider: "SportAPI.ai", teams: {} });
if (!logoCache.teams || typeof logoCache.teams !== "object") logoCache.teams = {};
const logoDir = "data/team-logos";
const invalidLogoUrls = new Set();
const hashGroups = new Map();
for (const [key, entry] of Object.entries(logoCache.teams)) {
  if (!entry?.file || !entry?.url) continue;
  const filename = String(entry.file);
  if (filename !== filename.split("/").pop()) continue;
  try {
    const bytes = await fs.readFile(logoDir + "/" + filename);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (!hashGroups.has(digest)) hashGroups.set(digest, []);
    hashGroups.get(digest).push(key);
  } catch {
    invalidLogoUrls.add(entry.url);
    logoCache.teams[key] = { ...entry, file: null, url: null, status: "cached_file_missing",
      checked_at: now.toISOString(), retry_after: new Date(now.getTime() + 30 * 86400000).toISOString() };
  }
}
const rejectedLogoKeys = new Set();
for (const keys of hashGroups.values()) {
  if (keys.length >= 5) for (const key of keys) rejectedLogoKeys.add(key);
}
for (const key of rejectedLogoKeys) {
  const entry = logoCache.teams[key];
  if (entry?.url) invalidLogoUrls.add(entry.url);
  if (entry?.file) await fs.rm(logoDir + "/" + entry.file, { force: true }).catch(() => {});
  logoCache.teams[key] = { ...entry, file: null, url: null, status: "generic_logo_rejected",
    checked_at: now.toISOString(), retry_after: new Date(now.getTime() + 30 * 86400000).toISOString() };
}
if (rejectedLogoKeys.size) {
  status.team_logo_collection_completed = false;
  status.generic_logos_rejected = Number(status.generic_logos_rejected || 0) + rejectedLogoKeys.size;
  await write(logoCachePath, logoCache);
  console.warn("SportAPI.ai generic logos rejected:", rejectedLogoKeys.size);
}

// Do not let the daily shortcut hide basketball fixtures that were collected
// but later lost when an older active-match shard set was restored.
const existingMatchesPayload = await read(matchesPath, { matches: [] });
const activeSportApiBasketball = (Array.isArray(existingMatchesPayload.matches) ? existingMatchesPayload.matches : [])
  .some(match => {
    const kickoff = Date.parse(match.date || "");
    const hasSportApiProof = match.source === "SportAPI.ai" ||
      (Array.isArray(match.sources) && match.sources.includes("SportAPI.ai")) ||
      (Array.isArray(match.source_records) && match.source_records.some(record => record?.source === "SportAPI.ai"));
    return match.sport === "basketball" && match.status === "upcoming" &&
      Number.isFinite(kickoff) && kickoff > now.getTime() &&
      kickoff <= now.getTime() + 7 * 24 * 60 * 60 * 1000 && hasSportApiProof;
  });
if (status.last_attempt_date === today && status.state !== "quota_reset_ready" &&
    status.team_logo_collection_completed && status.basketball_collection_version === "enabled-v1" &&
    activeSportApiBasketball) {
  console.log("SportAPI.ai skipped: today's verified basketball fixtures are already present in active matches.");
  process.exit(0);
}
if (status.last_attempt_date === today && !activeSportApiBasketball) {
  console.log("SportAPI.ai recovery: active basketball fixtures are missing; restoring them from the approved SportAPI.ai feed.");
}

// Resume pending logos from the saved match list, without repeating fixture requests.
const incoming = [];
const errors = [];
let footballRows = 0, basketballRows = 0;
const resumeLogoOnly = status.last_attempt_date === today && !status.team_logo_collection_completed && activeSportApiBasketball;
if (!resumeLogoOnly) {
  status = { ...status, last_attempt_date: today, last_attempt_at: now.toISOString(),
    state: "request_started", requests_made: 0, blocked_until_manual_review: false };
} else {
  status = { ...status, last_attempt_at: now.toISOString(), state: "logo_resume_started",
    logo_resume_only: true };
}
await write(statusPath, status);

if (!resumeLogoOnly) {
// Seven calendar days, one request per sport and date (14 requests maximum/day).
// No retries: every provider request counts against the free quota.
const request = async (url) => {
  status.requests_made++;
  await write(statusPath, status);
  const response = await fetch(url, {
    headers: { "X-Api-Key": KEY, accept: "application/json",
      "user-agent": "ExpertCoupon-free-sports-collector/1.0" },
    signal: AbortSignal.timeout(15000)
  });
  status.quota = {
    daily_limit: Number(response.headers.get("x-ratelimit-limit")) || null,
    daily_remaining: Number(response.headers.get("x-ratelimit-remaining")) || null,
    daily_reset_at: Number(response.headers.get("x-ratelimit-reset")) || null,
    monthly_limit: Number(response.headers.get("x-ratelimit-month-limit")) || null,
    monthly_remaining: Number(response.headers.get("x-ratelimit-month-remaining")) || null,
    monthly_reset_at: Number(response.headers.get("x-ratelimit-month-reset")) || null,
    observed_at: new Date().toISOString()
  };
  await write(statusPath, status);
  if (!response.ok) {
    const error = new Error("SportAPI.ai HTTP " + response.status);
    error.status = response.status;
    if (response.status === 429) {
      let body = {};
      try { body = await response.clone().json(); } catch {}
      const retry = Number(response.headers.get("retry-after"));
      const dailyReset = status.quota.daily_reset_at;
      const monthlyReset = status.quota.monthly_reset_at;
      const monthlyExhausted = body.scope === "month" || status.quota.monthly_remaining === 0;
      const resetAt = monthlyExhausted && monthlyReset ? monthlyReset * 1000
        : retry ? Date.now() + retry * 1000
        : dailyReset ? dailyReset * 1000
        : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      error.autoReactivateAt = new Date(resetAt + 5000).toISOString();
    }
    throw error;
  }
  const payload = await response.json();
  if (payload?.success !== true) throw new Error("SportAPI.ai response success flag missing/false");
  return payload;
};

const fixtureWindowEnd = now.getTime() + 7 * 24 * 60 * 60 * 1000;
const finishedRecheckCutoff = now.getTime() - 14 * 24 * 60 * 60 * 1000;
const shouldKeepFixture = (status, kickoff) =>
  status === "upcoming" && kickoff > now.getTime() && kickoff <= fixtureWindowEnd;
const toState = (raw, live) => {
  const value = String(raw || "").toUpperCase();
  if (live || ["LIVE", "IN_PLAY", "Q1", "Q2", "Q3", "Q4", "H1", "H2", "HT", "OT"].includes(value)) return "live";
  if (["FT", "AET", "PENS", "FINISHED", "FINAL"].includes(value)) return "finished";
  if (["POST", "POSTPONED", "CANC", "CANCELLED", "SUSPENDED"].includes(value)) return "unknown";
  if (["NS", "SCHEDULED", "TIMED"].includes(value)) return "upcoming";
  return "unknown";
};
try {
  for (let offset = 0; offset < 7; offset++) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset))
      .toISOString().slice(0, 10);

    try {
      const payload = await request(`${API}/fixtures/date/${day}`);
      if (!Array.isArray(payload.data)) throw new Error("Football fixtures data[] missing");
      for (const item of payload.data) {
        const home = String(item.home_team || "").trim();
        const away = String(item.away_team || "").trim();
        const kickoff = new Date(item.kickoff_utc || "");
        if (!item.id || !home || !away || !Number.isFinite(kickoff.getTime())) continue;
        const matchStatus = toState(item.status, item.status === "LIVE");
        if (!shouldKeepFixture(matchStatus, kickoff.getTime())) continue;
        const externalId = String(item.id);
        incoming.push({
          id: "sportapi-football:" + externalId, external_id: externalId, sport: "football",
          home, away, home_team_id: item.home_id ? String(item.home_id) : null,
          away_team_id: item.away_id ? String(item.away_id) : null,
          sportapi_home_team_id: item.home_id ? String(item.home_id) : null,
          sportapi_away_team_id: item.away_id ? String(item.away_id) : null,
          home_logo_file: item.home_logo || null, away_logo_file: item.away_logo || null,
          date: kickoff.toISOString(),
          competition: String(item.league_name || "Football"),
          status: matchStatus, source: "SportAPI.ai", source_url: "https://sportapi.ai/",
          sources: ["SportAPI.ai"],
          source_records: [{ source: "SportAPI.ai", source_url: "https://sportapi.ai/",
            external_id: externalId, home_team_id: item.home_id ? String(item.home_id) : null,
            away_team_id: item.away_id ? String(item.away_id) : null,
            verified_at: now.toISOString(), role: "free_tier_fixture_result_source" }],
          verified_at: now.toISOString(),
          ...(Number.isFinite(Number(item.home_score)) && item.home_score !== null &&
             Number.isFinite(Number(item.away_score)) && item.away_score !== null
            ? { score: { full_time: { home: Number(item.home_score), away: Number(item.away_score) } } } : {})
        });
        footballRows++;
      }
    } catch (error) {
      errors.push({ sport: "football", date: day, error: String(error).slice(0, 220) });
      if ([401, 403, 429].includes(error.status)) throw error;
      throw error; // Stop the cycle after any failed request; never retry.
    }

    try {
      const payload = await request(`${API}/basketball/games/date/${day}?tz=UTC`);
      if (!Array.isArray(payload.data)) throw new Error("Basketball games data[] missing");
      for (const item of payload.data) {
        const home = String(item.home?.name || "").trim();
        const away = String(item.away?.name || "").trim();
        const kickoff = new Date(item.start || "");
        if (!item.id || !home || !away || !Number.isFinite(kickoff.getTime())) continue;
        const matchStatus = toState(item.status, item.live);
        if (!shouldKeepFixture(matchStatus, kickoff.getTime())) continue;
        const externalId = String(item.id);
        incoming.push({
          id: "sportapi-basketball:" + externalId, external_id: externalId, sport: "basketball",
          home, away, home_team_id: item.home?.id ? String(item.home.id) : null,
          away_team_id: item.away?.id ? String(item.away.id) : null,
          sportapi_home_team_id: item.home?.id ? String(item.home.id) : null,
          sportapi_away_team_id: item.away?.id ? String(item.away.id) : null,
          date: kickoff.toISOString(),
          competition: String(item.league?.name || "Basketball"),
          status: matchStatus, venue: item.venue || null,
          source: "SportAPI.ai", source_url: "https://sportapi.ai/",
          sources: ["SportAPI.ai"],
          source_records: [{ source: "SportAPI.ai", source_url: "https://sportapi.ai/",
            external_id: externalId, home_team_id: item.home?.id ? String(item.home.id) : null,
            away_team_id: item.away?.id ? String(item.away.id) : null,
            verified_at: now.toISOString(), role: "free_tier_fixture_result_source" }],
          verified_at: now.toISOString(),
          ...(Number.isFinite(Number(item.home?.score)) && item.home?.score !== null &&
             Number.isFinite(Number(item.away?.score)) && item.away?.score !== null
            ? { score: { full_time: { home: Number(item.home.score), away: Number(item.away.score) } } } : {})
        });
        basketballRows++;
      }
    } catch (error) {
      errors.push({ sport: "basketball", date: day, error: String(error).slice(0, 220) });
      throw error; // Stop the cycle after any failed request; never retry.
    }

  }
} catch (error) {
  const manualBlock = [401, 403].includes(error.status);
  const quotaBlock = error.status === 429;
  status = { ...status,
    state: manualBlock ? "blocked_until_manual_review" : quotaBlock ? "quota_wait" : "error_no_retry_today",
    blocked_until_manual_review: manualBlock,
    ...(quotaBlock ? { block_reason: "quota_or_rate_limit", auto_reactivate_at: error.autoReactivateAt || new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) + 5000).toISOString() } : {}),
    http_status: error.status || null,
    error: String(error).slice(0, 240), errors, completed_at: new Date().toISOString() };
  await write(statusPath, status);
  console.warn("SportAPI.ai stopped; no retry:", status.error);
  process.exit(0);
}
} // Logo-only resume skips the fixture API calls.

const data = await read(matchesPath, { matches: [] });
const matches = Array.isArray(data.matches) ? data.matches : [];
// Remove stale URLs that pointed to rejected generic images so a verified alternate badge can be used.
for (const match of matches) {
  for (const side of ["home", "away"]) {
    for (const field of [side + "_sportapi_logo", side + "_logo", side + "_badge_url", "espn_" + side + "_logo"]) {
      if (invalidLogoUrls.has(match[field])) delete match[field];
    }
  }
}
let added = 0, enriched = 0;
for (const item of incoming) {
  const matchTime = Date.parse(item.date);
  const existing = matches.find(old => {
    if (String(old.sport || "") !== item.sport) return false;
    const sameId = String(old.id || "") === item.id ||
      (old.source_records || []).some(record => record.source === "SportAPI.ai" &&
        String(record.external_id) === item.external_id);
    if (sameId) return true;
    const sameTeams = norm(old.home) === norm(item.home) && norm(old.away) === norm(item.away);
    const oldTime = Date.parse(old.date || "");
    return sameTeams && norm(old.competition) === norm(item.competition) &&
      Number.isFinite(oldTime) && Math.abs(oldTime - matchTime) <= 6 * 60 * 60 * 1000;
  });
  if (!existing) {
    if (item.status === "upcoming" && matchTime > now.getTime()) { matches.push(item); added++; }
    continue;
  }
  const records = [...(existing.source_records || []), ...item.source_records];
  existing.source_records = [...new Map(records.map(record =>
    [record.source + "|" + record.external_id, record])).values()];
  existing.sources = [...new Set([...(existing.sources || (existing.source ? [existing.source] : [])), "SportAPI.ai"])];
  existing.source_urls = [...new Set([...(existing.source_urls || []), item.source_url])];
  if (!existing.venue && item.venue) existing.venue = item.venue;
  if (!existing.score && item.score) existing.score = item.score;
  if (!existing.home_badge_url && item.home_badge_url) existing.home_badge_url = item.home_badge_url;
  if (!existing.away_badge_url && item.away_badge_url) existing.away_badge_url = item.away_badge_url;
  existing.verified_at = [existing.verified_at, item.verified_at].filter(Boolean).sort().at(-1);
  if (!existing.home_team_id && item.home_team_id) existing.home_team_id = item.home_team_id;
  if (!existing.away_team_id && item.away_team_id) existing.away_team_id = item.away_team_id;
  if (item.sportapi_home_team_id) existing.sportapi_home_team_id = item.sportapi_home_team_id;
  if (item.sportapi_away_team_id) existing.sportapi_away_team_id = item.sportapi_away_team_id;
  if (!existing.home_logo_file && item.home_logo_file) existing.home_logo_file = item.home_logo_file;
  if (!existing.away_logo_file && item.away_logo_file) existing.away_logo_file = item.away_logo_file;
  enriched++;
}

// Download and cache actual SportAPI.ai team images during this same collection cycle.
await fs.mkdir(logoDir, { recursive: true });
const logoBase = "https://pretchi.github.io/expert-coupon-noca/data/team-logos/";
const logoTasks = new Map();
const sportApiTeamId = (item, side) => item["sportapi_" + side + "_team_id"] ||
  (item.source_records || []).find(record => record.source === "SportAPI.ai")?.[side + "_team_id"] || null;
const addLogoTasks = item => {
  for (const side of ["home", "away"]) {
    const teamId = sportApiTeamId(item, side);
    if (!teamId) continue;
    const sport = item.sport === "basketball" ? "basketball" : "football";
    const key = sport + ":" + teamId;
    const cached = logoCache.teams[key];
    // Old cache entries may have been downloaded with another provider's numeric ID.
    if (cached?.name && norm(cached.name) !== norm(item[side])) delete logoCache.teams[key];
    if (cached?.retry_after && Date.parse(cached.retry_after) <= now.getTime()) delete logoCache.teams[key];
    if (!logoCache.teams[key]) logoTasks.set(key, { sport, teamId: String(teamId), name: item[side] });
  }
};
for (const item of incoming) addLogoTasks(item);
for (const item of matches) {
  if (item.source === "SportAPI.ai" || (item.sources || []).includes("SportAPI.ai") ||
      (item.source_records || []).some(record => record.source === "SportAPI.ai")) addLogoTasks(item);
}
const dailyRemaining = Number(status.quota?.daily_remaining);
const monthlyRemaining = Number(status.quota?.monthly_remaining);
const logoBudget = Number.isFinite(dailyRemaining) && Number.isFinite(monthlyRemaining)
  ? Math.max(0, Math.min(80, dailyRemaining - 20, monthlyRemaining - 50)) : 0;
let logosDownloaded = 0, logoRequests = 0, logosRejected = 0;
const logoErrors = [];
const logoContentOwners = new Map();
for (const [key, entry] of Object.entries(logoCache.teams)) {
  if (!entry?.file || !entry?.url) continue;
  try {
    const bytes = await fs.readFile(logoDir + "/" + entry.file);
    logoContentOwners.set(createHash("sha256").update(bytes).digest("hex"), key);
  } catch {}
}
for (const [key, team] of logoTasks) {
  if (logoRequests >= logoBudget) break;
  try {
    status.requests_made++;
    logoRequests++;
    await write(statusPath, status);
    const endpoint = team.sport === "basketball"
      ? API + "/basketball/teams/" + encodeURIComponent(team.teamId) + "/logo"
      : API + "/teams/" + encodeURIComponent(team.teamId) + "/logo";
    const response = await fetch(endpoint, {
      headers: { "X-Api-Key": KEY, accept: "image/png,image/svg+xml,image/*",
        "user-agent": "ExpertCoupon-free-sports-collector/1.0" },
      signal: AbortSignal.timeout(12000)
    });
    status.quota = {
      daily_limit: Number(response.headers.get("x-ratelimit-limit")) || status.quota?.daily_limit || null,
      daily_remaining: response.headers.get("x-ratelimit-remaining") === null ? status.quota?.daily_remaining : Number(response.headers.get("x-ratelimit-remaining")),
      daily_reset_at: Number(response.headers.get("x-ratelimit-reset")) || status.quota?.daily_reset_at || null,
      monthly_limit: Number(response.headers.get("x-ratelimit-month-limit")) || status.quota?.monthly_limit || null,
      monthly_remaining: response.headers.get("x-ratelimit-month-remaining") === null ? status.quota?.monthly_remaining : Number(response.headers.get("x-ratelimit-month-remaining")),
      monthly_reset_at: Number(response.headers.get("x-ratelimit-month-reset")) || status.quota?.monthly_reset_at || null,
      observed_at: new Date().toISOString()
    };
    await write(statusPath, status);
    if (!response.ok) {
      const error = new Error("Logo HTTP " + response.status);
      error.status = response.status;
      if (response.status === 429) {
        const retry = Number(response.headers.get("retry-after"));
        const dailyReset = status.quota.daily_reset_at;
        const monthlyReset = status.quota.monthly_reset_at;
        const monthlyExhausted = status.quota.monthly_remaining === 0;
        const resetAt = monthlyExhausted && monthlyReset ? monthlyReset * 1000
          : retry ? Date.now() + retry * 1000
          : dailyReset ? dailyReset * 1000
          : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
        error.autoReactivateAt = new Date(resetAt + 5000).toISOString();
      }
      throw error;
    }
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    const extension = contentType.includes("svg") ? "svg" : contentType.includes("webp") ? "webp" : contentType.includes("jpeg") ? "jpg" : "png";
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 1024 * 1024 || !contentType.includes("image/")) throw new Error("Logo response is not a valid image");
    const digest = createHash("sha256").update(bytes).digest("hex");
    const previousOwner = logoContentOwners.get(digest);
    if (previousOwner && previousOwner !== key) {
      logoCache.teams[key] = { sport: team.sport, team_id: team.teamId, name: team.name || null,
        file: null, url: null, source: "SportAPI.ai", status: "generic_or_duplicate_logo_rejected",
        checked_at: new Date().toISOString(), retry_after: new Date(Date.now() + 30 * 86400000).toISOString() };
      logosRejected++;
      console.warn("SportAPI.ai duplicate/generic logo rejected:", key);
      continue;
    }
    const filename = team.sport + "-" + team.teamId + "." + extension;
    await fs.writeFile(logoDir + "/" + filename, bytes);
    logoCache.teams[key] = { sport: team.sport, team_id: team.teamId, name: team.name || null,
      file: filename, url: logoBase + filename, source: "SportAPI.ai", collected_at: new Date().toISOString() };
    logosDownloaded++;
    logoContentOwners.set(digest, key);
  } catch (error) {
    logoErrors.push({ team: key, error: String(error).slice(0, 180) });
    console.warn("SportAPI.ai team logo skipped:", key, String(error));
    if (error.status === 429) {
      status.state = "quota_wait";
      status.block_reason = "logo_quota_or_rate_limit";
      status.auto_reactivate_at = error.autoReactivateAt ||
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) + 5000).toISOString();
      await write(statusPath, status);
      break;
    }
    if ([401, 403].includes(error.status)) {
      status.state = "blocked_until_manual_review";
      status.blocked_until_manual_review = true;
      status.block_reason = "logo_authentication_or_access_error";
      await write(statusPath, status);
      break;
    }
  }
}
for (const item of incoming) {
  for (const side of ["home", "away"]) {
    const teamId = sportApiTeamId(item, side);
    if (!teamId) continue;
    const sport = item.sport === "basketball" ? "basketball" : "football";
    const cached = logoCache.teams[sport + ":" + teamId];
    if (cached?.url && (!cached.name || norm(cached.name) === norm(item[side]))) {
      item[side + "_sportapi_logo"] = cached.url;
      item[side + "_logo"] = cached.url || item[side + "_badge_url"] || item["espn_" + side + "_logo"] || null;
    }
  }
}
for (const match of matches) {
  for (const side of ["home", "away"]) {
    const teamId = sportApiTeamId(match, side);
    if (!teamId) continue;
    const sport = match.sport === "basketball" ? "basketball" : "football";
    const cached = logoCache.teams[sport + ":" + teamId];
    if (cached?.url && (!cached.name || norm(cached.name) === norm(match[side]))) {
      match[side + "_sportapi_logo"] = cached.url;
      match[side + "_logo"] = cached.url || match[side + "_badge_url"] || match["espn_" + side + "_logo"] || null;
    }
  }
}
logoCache.generated_at = new Date().toISOString();
logoCache.teams_count = Object.keys(logoCache.teams).length;
const logoPending = [...logoTasks.keys()].filter(key => !logoCache.teams[key]).length;
await write(logoCachePath, logoCache);

matches.sort((a, b) => Date.parse(a.date || 0) - Date.parse(b.date || 0));
data.matches = matches;
data.count = matches.length;
data.generated_at = now.toISOString();
data.count = matches.length;
data.sports_covered = [...new Set(matches.map(match => String(match.sport || "").trim().toLowerCase()).filter(Boolean))].sort();
data.sources = [...new Set([...(data.sources || []), "SportAPI.ai"])];
data.sportapi_summary = { football_received: footballRows, basketball_games_received: basketballRows,
  accepted: incoming.length, added, enriched, requests_made: status.requests_made, free_tier: true };
await write(matchesPath, data);

const registry = await read(registryPath, null);
if (registry && Array.isArray(registry.sources)) {
  const source = registry.sources.find(item => item.id === "sportapi-free-football-basketball");
  if (source) {
    source.status = "active";
    source.integration_decision = "integrated_free_tier_validated";
    source.integration_reason = "Free-tier football and basketball fixture responses are collected separately by the scheduled collector.";
    source.last_verified = now.toISOString();
  }
  await write(registryPath, registry);
}
status = { ...status,
  state: status.blocked_until_manual_review ? "blocked_until_manual_review"
    : status.auto_reactivate_at ? "quota_wait" : "completed",
  football_fixtures_received: resumeLogoOnly ? (status.football_fixtures_received || 0) : footballRows,
  basketball_games_received: resumeLogoOnly ? (status.basketball_games_received || 0) : basketballRows,
  accepted: resumeLogoOnly ? (status.accepted || 0) : incoming.length,
  fixtures_added: resumeLogoOnly ? (status.fixtures_added || 0) : added,
  existing_fixtures_enriched: resumeLogoOnly ? (status.existing_fixtures_enriched || 0) : enriched,
  requests_made: status.requests_made,
  daily_request_budget_max: 94, logo_requests_made: logoRequests,
  team_logos_downloaded: logosDownloaded, team_logos_cached: Object.values(logoCache.teams).filter(entry => Boolean(entry?.url)).length,
  team_logos_unavailable: Object.values(logoCache.teams).filter(entry => !entry?.url).length,
  team_logos_rejected_this_run: logosRejected + rejectedLogoKeys.size,
  team_logos_pending: logoPending, logo_errors: logoErrors,
  team_logo_collection_completed: logoPending === 0, logo_resume_only: false, monthly_free_tier_limit: 7000,
  free_tier: true, no_odds_requested: true, basketball_collection_version: "enabled-v1", completed_at: new Date().toISOString(), errors };
await write(statusPath, status);
console.log("SportAPI.ai:", JSON.stringify(data.sportapi_summary));
