import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const now = new Date();
const HOUR = 60 * 60 * 1000;
const today = now.toISOString().slice(0, 10);
const statusPath = "data/balldontlie-status.json";
const dataPath = "data/balldontlie-data.json";
const matchesPath = "data/matches.json";
const apiKey = process.env.BALLDONTLIE_API_KEY || "";

const readJson = async (file, fallback) => {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return fallback; }
};
const writeJson = async (file, value) => {
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2) + "\n");
};
const norm = value => String(value || "").normalize("NFKD")
  .replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function normalizeBallDontLieGame(game, retrievedAt = now.toISOString()) {
  const home = String(game?.home_team?.full_name || "").trim();
  const away = String(game?.visitor_team?.full_name || "").trim();
  const kickoffRaw = game?.datetime || "";
  const kickoff = new Date(kickoffRaw);
  const state = String(game?.status_state || "").toLowerCase();
  if (!game?.id || !home || !away || !Number.isFinite(kickoff.getTime())) return null;
  if (state && state !== "scheduled" && state !== "in_progress") return null;
  return {
    id: "balldontlie-nba-" + game.id,
    external_id: String(game.id),
    sport: "basketball",
    home,
    away,
    date: kickoff.toISOString(),
    competition: "NBA",
    status: state === "in_progress" ? "live" : "upcoming",
    source: "BALLDONTLIE",
    sources: ["BALLDONTLIE"],
    source_url: "https://api.balldontlie.io/v1/games",
    source_records: [{
      source: "BALLDONTLIE",
      source_url: "https://api.balldontlie.io/v1/games",
      external_id: String(game.id),
      verified_at: retrievedAt,
      role: "secondary_nba_fixture_source",
      independence: "unverified_upstream_lineage_do_not_count_as_independent_confirmation"
    }],
    verified_at: retrievedAt,
    basketball_score: null
  };
}

export function mergeBallDontLieFixtures(existingMatches, incomingMatches) {
  const matches = Array.isArray(existingMatches) ? existingMatches : [];
  let added = 0, enriched = 0;
  for (const incoming of incomingMatches) {
    const incomingTime = Date.parse(incoming.date);
    const existing = matches.find(item => {
      const sameId = String(item.id || "") === incoming.id ||
        (item.source_records || []).some(record =>
          record.source === "BALLDONTLIE" && String(record.external_id) === incoming.external_id);
      if (sameId) return true;
      if (String(item.sport || "") !== "basketball") return false;
      const sameTeams = norm(item.home) === norm(incoming.home) && norm(item.away) === norm(incoming.away);
      const time = Date.parse(item.date || "");
      return sameTeams && Number.isFinite(time) && Math.abs(time - incomingTime) <= 36 * HOUR;
    });
    if (!existing) {
      matches.push(incoming);
      added++;
      continue;
    }
    const records = [...(existing.source_records || []), ...incoming.source_records];
    existing.source_records = [...new Map(records.map(record =>
      [record.source + "|" + record.external_id, record])).values()];
    existing.sources = [...new Set([...(existing.sources || (existing.source ? [existing.source] : [])), "BALLDONTLIE"])];
    existing.source_urls = [...new Set([...(existing.source_urls || []), incoming.source_url])];
    existing.verified_at = [existing.verified_at, incoming.verified_at].filter(Boolean).sort().at(-1);
    enriched++;
  }
  return { matches, added, enriched };
}

async function main() {
  let status = await readJson(statusPath, { provider: "BALLDONTLIE", requests_made: 0 });
  if (!apiKey) {
    status = { ...status, state: "waiting_for_api_key", requests_made: 0,
      note: "Optional free NBA games endpoint. No request is made until BALLDONTLIE_API_KEY is configured." };
    await writeJson(statusPath, status);
    console.log("BALLDONTLIE skipped safely: API key not configured; zero requests.");
    return;
  }
  if (status.blocked_until_manual_review) {
    console.log("BALLDONTLIE blocked until manual review; zero requests.");
    return;
  }
  if (status.auto_reactivate_at && Date.parse(status.auto_reactivate_at) > now.getTime()) {
    console.log("BALLDONTLIE rate-limit reset pending until " + status.auto_reactivate_at + "; zero requests.");
    return;
  }
  if (status.auto_reactivate_at && Date.parse(status.auto_reactivate_at) <= now.getTime()) {
    status.blocked_until_manual_review = false; status.state = "quota_reset_ready";
    delete status.auto_reactivate_at; delete status.block_reason; await writeJson(statusPath, status);
  }
  if (status.last_attempt_date === today && status.state !== "quota_reset_ready") {
    console.log("BALLDONTLIE skipped: this four-hour slot has already been used.");
    return;
  }

  status = { ...status, last_attempt_date: today, last_attempt_at: now.toISOString(),
    state: "request_started", requests_made: 1 };
  await writeJson(statusPath, status);

  const start = now.toISOString().slice(0, 10);
  const end = new Date(now.getTime() + 7 * 24 * HOUR).toISOString().slice(0, 10);
  const url = new URL("https://api.balldontlie.io/v1/games");
  url.searchParams.set("start_date", start);
  url.searchParams.set("end_date", end);
  url.searchParams.set("per_page", "100");
  let payload;
  try {
    const response = await fetch(url, {
      headers: { Authorization: apiKey, accept: "application/json", "user-agent": "ExpertCoupon/1.0" },
      signal: AbortSignal.timeout(12000)
    });
    status.quota = {
      limit: Number(response.headers.get("x-ratelimit-limit")) || null,
      remaining: Number(response.headers.get("x-ratelimit-remaining")) || null,
      reset: response.headers.get("x-ratelimit-reset") || null,
      observed_at: now.toISOString()
    };
    if (!response.ok) {
      const manualBlock = [401, 403].includes(response.status), quotaBlock = response.status === 429;
      const resetRaw = Number(response.headers.get("x-ratelimit-reset"));
      const resetMs = resetRaw > 1e12 ? resetRaw : resetRaw > 0 ? resetRaw * 1000 : now.getTime() + 15 * 60 * 1000;
      status = { ...status, state: manualBlock ? "blocked_until_manual_review" : quotaBlock ? "quota_wait" : "error",
        blocked_until_manual_review: manualBlock,
        ...(quotaBlock ? { block_reason: "quota_or_rate_limit", auto_reactivate_at: new Date(resetMs + 5000).toISOString() } : {}),
        http_status: response.status,
        error: "BALLDONTLIE HTTP " + response.status + "; no retry." };
      await writeJson(statusPath, status);
      console.warn(status.error);
      return;
    }
    payload = await response.json();
    if (!Array.isArray(payload.data)) throw new Error("Unexpected BALLDONTLIE games payload");
  } catch (error) {
    status = { ...status, state: "error", error: String(error).slice(0, 240) };
    await writeJson(statusPath, status);
    console.warn("BALLDONTLIE request failed; no retry:", String(error).slice(0, 180));
    return;
  }

  const fixtures = payload.data.map(game => normalizeBallDontLieGame(game, now.toISOString()))
    .filter(match => match && Date.parse(match.date) > now.getTime());
  const snapshot = { provider: "BALLDONTLIE", generated_at: now.toISOString(),
    source_url: "https://api.balldontlie.io/v1/games", license_basis: "BALLDONTLIE Terms of Service section 6",
    scope: "Free-tier NBA games endpoint only; no paid stats, odds, player props or market fields.",
    window: { start_date: start, end_date: end }, requests_made: 1, fixtures_count: fixtures.length, fixtures };
  await writeJson(dataPath, snapshot);

  const current = await readJson(matchesPath, { matches: [] });
  const merged = mergeBallDontLieFixtures(current.matches, fixtures);
  current.matches = merged.matches.sort((a, b) => Date.parse(a.date || 0) - Date.parse(b.date || 0));
  current.count = current.matches.length;
  current.generated_at = now.toISOString();
  current.sources = [...new Set([...(current.sources || []), "BALLDONTLIE"])];
  current.balldontlie_summary = { fixtures_retrieved: fixtures.length, fixtures_added: merged.added,
    existing_fixtures_enriched: merged.enriched, requests_made: 1 };
  await writeJson(matchesPath, current);

  status = { ...status, state: "completed", blocked_until_manual_review: false,
    fixtures_retrieved: fixtures.length, fixtures_added: merged.added,
    existing_fixtures_enriched: merged.enriched, completed_at: now.toISOString() };
  await writeJson(statusPath, status);
  console.log("BALLDONTLIE:", JSON.stringify(current.balldontlie_summary));
}

const entry = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : null;
if (entry && import.meta.url === entry) await main();
