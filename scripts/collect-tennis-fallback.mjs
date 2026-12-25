import fs from "node:fs/promises";

const base = "https://api.livetennisapi.com/api/public/v1";
const docs = "https://docs.livetennisapi.com/live-scores.html";
const now = new Date();
const horizon = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
const generatedAt = now.toISOString();
const day = generatedAt.slice(0, 10);
const key = process.env.LIVE_TENNIS_API_KEY || "";
const freeQuotaConfirmed = process.env.LIVE_TENNIS_FREE_QUOTA_CONFIRMED === "true";
const statusPath = "data/tennis-source-status.json";
const matchesPath = "data/matches.json";
const registryPath = "data/source-registry.json";
const observationsPath = "data/source-observations.json";
const pageSize = 200;
// One daily run, at most two pages per tour: 10 calls maximum, far below
// the documented FREE allowance of 100 requests/day and 30/minute.
const maxRequestsThisRun = 10;

const status = {
  generated_at: generatedAt,
  source: "Live Tennis API",
  mode: "free_fixtures_only",
  api_key_configured: Boolean(key),
  endpoint: base + "/fixtures",
  free_quota: { requests_per_day: 100, requests_per_minute: 30, history_calls_per_month: 20 },
  request_budget_this_run: maxRequestsThisRun,
  requests_made: 0,
  tours_checked: [],
  fixtures_received: 0,
  fixtures_added: 0,
  fixtures_updated: 0,
  date_only_not_added: 0,
  non_upcoming_not_added: 0,
  invalid_records: 0,
  pagination_truncated: [],
  errors: [],
  note: key
    ? "Only the free GET /fixtures endpoint is used. No history, rankings, statistics, odds, markets or model endpoints."
    : "Fallback prepared but inactive: add the free-tier key as GitHub Actions secret LIVE_TENNIS_API_KEY."
};

let previousStatus = {};
try { previousStatus = JSON.parse(await fs.readFile(statusPath, "utf8")); } catch {}

let database = { matches: [] };
try { database = JSON.parse(await fs.readFile(matchesPath, "utf8")); } catch {}
if (!Array.isArray(database.matches)) database.matches = [];

let registry = {};
try { registry = JSON.parse(await fs.readFile(registryPath, "utf8")); } catch {}
registry.candidate_sources ||= [];
const liveTennisCandidate = {
  id: "livetennisapi-fixtures",
  name: "Live Tennis API",
  domain: "livetennisapi.com",
  role: ["fixtures", "players", "tournament", "round", "scheduled_start", "surface", "draw_status"],
  sports: ["tennis"],
  status: "free_key_adapter_prepared",
  mode: "scheduled_collector_optional_secret",
  api: base + "/fixtures",
  documentation: docs,
  api_key_required: true,
  free_tier: {
    price: 0,
    card_required: false,
    requests_per_day: 100,
    requests_per_minute: 30,
    history_calls_per_month: 20
  },
  secret_name: "LIVE_TENNIS_API_KEY",
  terms_note: "Use only the free GET /fixtures endpoint. Never call history, rankings, statistics, odds, markets, model or paid endpoints. Stop on quota/access errors; no retries.",
  admission: "Remain inactive until a free key is configured and a real response is validated."
};
const candidateIndex = registry.candidate_sources.findIndex(item => item.id === liveTennisCandidate.id);
if (candidateIndex >= 0) registry.candidate_sources[candidateIndex] = liveTennisCandidate;
else registry.candidate_sources.push(liveTennisCandidate);

const calendarReferences = [
  { id: "atp-official-calendar", name: "ATP Tour official calendar", domain: "atptour.com", url: "https://www.atptour.com/en/tournaments", status: "calendar_reference_only", role: ["tournament_calendar"], condition: "Official tournament dates and levels; not a match-by-match fixture feed." },
  { id: "wta-official-calendar", name: "WTA official tournament calendar", domain: "wtatennis.com", url: "https://www.wtatennis.com/tournaments", status: "calendar_reference_only", role: ["tournament_calendar"], condition: "Official tournament calendar; use only within published access and reuse terms." },
  { id: "itf-official-calendar", name: "ITF World Tennis calendar", domain: "worldtennis.com", url: "https://www.worldtennis.com/en/", status: "calendar_reference_only", role: ["tournament_calendar", "weekly_tournament_coverage"], condition: "Official ITF tournament overview; individual fixtures and start times must be separately confirmed." }
];
for (const source of calendarReferences) {
  if (!registry.candidate_sources.some(item => item.id === source.id)) {
    registry.candidate_sources.push({
      ...source, sports: ["tennis"], api_key_required: false,
      admission: "Tournament discovery only; never manufacture player fixtures from a tournament listing."
    });
  }
}
registry.updated_at = generatedAt;
await fs.writeFile(registryPath, JSON.stringify(registry, null, 2) + "\n");

let inbox = { schema_version: 1, observations: [] };
try { inbox = JSON.parse(await fs.readFile(observationsPath, "utf8")); } catch {}
if (!Array.isArray(inbox.observations)) inbox.observations = [];
inbox.observations = inbox.observations.filter(item => item.discovered_by !== "tennis-fallback-collector");
inbox.observations.push({
  url: base + "/fixtures",
  name: "Live Tennis API",
  domain: "api.livetennisapi.com",
  role: "fixtures",
  sport: "tennis",
  discovered_by: "tennis-fallback-collector",
  discovered_at: generatedAt,
  verified_at: null,
  status: key ? "endpoint_test_pending" : "awaiting_free_api_key",
  notes: "Official docs: " + docs + ". FREE GET /fixtures only; 100 calls/day, 30/min. No history, rankings, statistics, odds or prediction endpoints."
});
inbox.updated_at = generatedAt;
await fs.writeFile(observationsPath, JSON.stringify(inbox, null, 2) + "\n");

if (!key) {
  await fs.writeFile(statusPath, JSON.stringify({
    ...previousStatus, ...status, generated_at: generatedAt, api_key_configured: false,
    state: "awaiting_free_api_key"
  }, null, 2) + "\n");
  console.log("Tennis fallback prepared. No API key; no external request made.");
  process.exit(0);
}

if (previousStatus.blocked_until_manual_review) {
  await fs.writeFile(statusPath, JSON.stringify({
    ...previousStatus, ...status, blocked_until_manual_review: true,
    block_reason: previousStatus.block_reason || "manual_review_required",
    state: "blocked_until_manual_review",
    note: "Source disabled after a quota/access error. Manual verification is required before reactivation."
  }, null, 2) + "\n");
  console.log("Live Tennis API blocked until access and free quota are manually re-verified.");
  process.exit(0);
}
if (previousStatus.last_attempt_date === day) {
  console.log("Live Tennis API skipped: this day's request budget has already been used.");
  process.exit(0);
}
if (!freeQuotaConfirmed) {
  await fs.writeFile(statusPath, JSON.stringify({
    ...status, state: "waiting_for_free_quota_confirmation",
    note: "Key detected, but no request sent: free quota and no-billing condition are not confirmed."
  }, null, 2) + "\n");
  console.log("Live Tennis API skipped: free quota confirmation is missing.");
  process.exit(0);
}

status.last_attempt_date = day;
status.state = "request_started";
await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");

const tours = ["atp", "wta", "challenger", "itf", "juniors"];
let stopAllRequests = false;

function validDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function sourceRecordList(existing, incoming) {
  const all = [...(Array.isArray(existing) ? existing : []), incoming];
  const seen = new Set();
  return all.filter(item => {
    const key = String(item.source || "") + "|" + String(item.external_id || item.source_url || "");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mergeFixture(fixture, tour) {
  const player1 = String(fixture.player1_name || "").trim();
  const player2 = String(fixture.player2_name || "").trim();
  if (!fixture.id || !player1 || !player2) {
    status.invalid_records++;
    return;
  }

  const fixtureStatus = String(fixture.status || "").toLowerCase();
  if (!["scheduled", "live"].includes(fixtureStatus)) {
    status.non_upcoming_not_added++;
    return;
  }

  const kickoff = validDate(fixture.start_time);
  if (!kickoff) {
    if (fixture.event_date) status.date_only_not_added++;
    else status.invalid_records++;
    return;
  }
  if (kickoff > horizon || (fixtureStatus === "scheduled" && kickoff < now)) {
    status.non_upcoming_not_added++;
    return;
  }
  if (fixtureStatus === "live" && kickoff < new Date(now.getTime() - 24 * 60 * 60 * 1000)) {
    status.non_upcoming_not_added++;
    return;
  }

  const externalId = String(fixture.id);
  const record = {
    id: "livetennis-" + externalId,
    sport: "tennis",
    home: player1,
    away: player2,
    date: kickoff.toISOString(),
    competition: fixture.tournament || "Tennis",
    round: fixture.round || null,
    status: fixtureStatus === "live" ? "live" : "upcoming",
    source: "Live Tennis API",
    source_url: base + "/fixtures",
    source_urls: [base + "/fixtures", docs],
    source_records: [{
      source: "Live Tennis API",
      source_url: base + "/fixtures",
      verified_at: generatedAt,
      external_id: externalId
    }],
    verified_at: generatedAt,
    tennis_tour: fixture.tour || tour,
    tennis_surface: fixture.surface || null,
    tennis_gender: fixture.gender || null,
    tennis_round_code: fixture.round_code || null,
    tennis_draw: fixture.draw || null,
    tennis_is_qualifying: typeof fixture.is_qualifying === "boolean" ? fixture.is_qualifying : null,
    tennis_match_id: fixture.match_id || null,
    tennis_event_date: fixture.event_date || null
  };

  const existingIndex = database.matches.findIndex(match =>
    String(match.id) === record.id ||
    (match.sport === "tennis" &&
      String(match.home || "").toLowerCase() === player1.toLowerCase() &&
      String(match.away || "").toLowerCase() === player2.toLowerCase() &&
      Number.isFinite(Date.parse(match.date)) &&
      Math.abs(Date.parse(match.date) - kickoff.getTime()) <= 36 * 60 * 60 * 1000)
  );

  if (existingIndex >= 0) {
    const existing = database.matches[existingIndex];
    const merged = {
      ...existing,
      ...record,
      sources: [...new Set([...(existing.sources || []), existing.source, "Live Tennis API"].filter(Boolean))],
      source_records: sourceRecordList(existing.source_records, record.source_records[0])
    };
    database.matches[existingIndex] = merged;
    status.fixtures_updated++;
  } else {
    database.matches.push(record);
    status.fixtures_added++;
  }
}

for (const tour of tours) {
  if (stopAllRequests || status.requests_made >= maxRequestsThisRun) break;
  let offset = 0;
  let pageNumber = 0;
  let hasMore = true;
  while (hasMore && pageNumber < 2 && status.requests_made < maxRequestsThisRun) {
    const url = new URL(base + "/fixtures");
    url.searchParams.set("tour", tour);
    url.searchParams.set("limit", String(pageSize));
    url.searchParams.set("offset", String(offset));
    try {
      status.requests_made++;
      const response = await fetch(url, {
        headers: {
          accept: "application/json",
          "X-API-Key": key,
          "User-Agent": "ExpertCoupon-free-fixture-collector/1.0"
        },
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) {
        if ([401, 402, 403, 429].includes(response.status)) {
          status.blocked_until_manual_review = true;
          status.block_reason = response.status === 429 || response.status === 402
            ? "quota_or_billing_limit" : "authentication_or_access_error";
          stopAllRequests = true;
        }
        throw new Error("HTTP " + response.status);
      }

      const payload = await response.json();
      if (!Array.isArray(payload.data) || !payload.meta || typeof payload.meta.has_more !== "boolean") {
        throw new Error("Unexpected fixtures response: data array or pagination metadata missing");
      }

      const received = payload.data.length;
      status.fixtures_received += received;
      status.tours_checked.push({
        tour, offset, limit: pageSize, received,
        total: Number.isFinite(payload.meta.total) ? payload.meta.total : null,
        has_more: payload.meta.has_more,
        http_status: response.status
      });
      for (const fixture of payload.data) mergeFixture(fixture, tour);

      hasMore = payload.meta.has_more;
      offset += pageSize;
      pageNumber++;
      if (hasMore && pageNumber >= 2) status.pagination_truncated.push(tour);
    } catch (error) {
      status.errors.push({ tour, offset, message: String(error) });
      console.warn("Live Tennis API " + tour + " error: " + error);
      // No retries: stop after the first provider error to protect the free quota.
      stopAllRequests = true;
      break;
    }
  }
}

status.verified_at = status.tours_checked.length ? generatedAt : null;
status.state = status.blocked_until_manual_review
  ? "blocked_until_manual_review"
  : status.errors.length
    ? "partial_error"
    : status.pagination_truncated.length
      ? "partial_pagination_budget"
      : "completed";
status.note = "Only free GET /fixtures was called. Statuses preserved; date-only fixtures omitted from timed calendar. No history, rankings, statistics, odds, markets or model endpoints were requested.";

database.matches.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
database.count = database.matches.length;
database.sports_covered = [...new Set(database.matches.map(match => match.sport))];
database.generated_at = generatedAt;
database.sources = [...new Set([...(database.sources || []), ...((status.fixtures_added || status.fixtures_updated) ? ["Live Tennis API"] : [])])];

await fs.writeFile(matchesPath, JSON.stringify(database, null, 2) + "\n");
await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
console.log("Live Tennis API: " + JSON.stringify({
  requests: status.requests_made,
  fixtures_received: status.fixtures_received,
  inserted: status.fixtures_added,
  updated: status.fixtures_updated,
  date_only_omitted: status.date_only_not_added,
  non_upcoming_omitted: status.non_upcoming_not_added,
  pagination_truncated: status.pagination_truncated,
  errors: status.errors.length,
  state: status.state
}));
