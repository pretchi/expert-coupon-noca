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

const status = {
  generated_at: generatedAt,
  source: "Live Tennis API",
  mode: "free_fixtures_only",
  api_key_configured: Boolean(key),
  endpoint: base + "/fixtures",
  tours_checked: [],
  fixtures_received: 0,
  fixtures_added: 0,
  date_only_not_added: 0,
  errors: [],
  note: key ? "Only fixture fields are read; odds, markets and model fields are never requested." :
    "Fallback prepared but inactive: add the free-tier key as GitHub Actions secret LIVE_TENNIS_API_KEY."
};
let previousStatus = {};
try { previousStatus = JSON.parse(await fs.readFile(statusPath, "utf8")); } catch {}

let database = { matches: [] };
try { database = JSON.parse(await fs.readFile(matchesPath, "utf8")); } catch {}
if (!Array.isArray(database.matches)) database.matches = [];

let registry = {};
try { registry = JSON.parse(await fs.readFile(registryPath, "utf8")); } catch {}
registry.candidate_sources ||= [];
if (!registry.candidate_sources.some(item => item.id === "livetennisapi-fixtures")) {
  registry.candidate_sources.push({
    id: "livetennisapi-fixtures",
    name: "Live Tennis API",
    domain: "livetennisapi.com",
    role: ["fixtures", "players", "tournament", "round", "scheduled_start"],
    sports: ["tennis"],
    status: "free_key_adapter_prepared",
    mode: "scheduled_collector_optional_secret",
    api: base + "/fixtures",
    documentation: docs,
    api_key_required: true,
    free_tier: { price: 0, card_required: false, requests_per_day: 100, requests_per_minute: 30 },
    secret_name: "LIVE_TENNIS_API_KEY",
    terms_note: "Use only the free fixtures endpoint and only within its published free quota. Do not call paid history, odds, market, analysis, statistics or ranking endpoints.",
    admission: "Activate only after a free key is added and a real response is validated."
  });
}
const calendarReferences = [
  { id: "atp-official-calendar", name: "ATP Tour official calendar", domain: "atptour.com", url: "https://www.atptour.com/en/tournaments", status: "calendar_reference_only", role: ["tournament_calendar"], condition: "Official tournament dates and levels; not a match-by-match draw or kickoff feed." },
  { id: "wta-official-calendar", name: "WTA official tournament calendar", domain: "wtatennis.com", url: "https://www.wtatennis.com/tournaments", status: "calendar_reference_only", role: ["tournament_calendar"], condition: "Official tournament calendar; use only within published access and reuse terms." },
  { id: "itf-official-calendar", name: "ITF World Tennis calendar", domain: "worldtennis.com", url: "https://www.worldtennis.com/en/", status: "calendar_reference_only", role: ["tournament_calendar", "weekly_tournament_coverage"], condition: "Official ITF tournament overview; individual match fixtures and start times must be separately confirmed." }
];
for (const source of calendarReferences) {
  if (!registry.candidate_sources.some(item => item.id === source.id)) {
    registry.candidate_sources.push({
      ...source,
      sports: ["tennis"],
      api_key_required: false,
      admission: "Retain as a tournament-discovery reference only; never manufacture player fixtures from a tournament listing."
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
  notes: "Documentation: " + docs + ". Source alternative cataloguée durablement. Seul GET /fixtures du niveau gratuit est autorisé; aucune donnée de cote ou de prédiction n'est utilisée."
});
inbox.updated_at = generatedAt;
await fs.writeFile(observationsPath, JSON.stringify(inbox, null, 2) + "\n");

if (!key) {
  await fs.writeFile(statusPath, JSON.stringify({ ...status, ...previousStatus, generated_at: generatedAt, api_key_configured: false }, null, 2) + "\n");
  console.log("Tennis fallback registered. No LIVE_TENNIS_API_KEY secret; no external request made.");
  process.exit(0);
}

if (previousStatus.blocked_until_manual_review) {
  status.blocked_until_manual_review = true;
  status.block_reason = previousStatus.block_reason || "manual_review_required";
  status.note = "Source désactivée après erreur de quota ou d'accès; vérification manuelle requise.";
  await fs.writeFile(statusPath, JSON.stringify({ ...previousStatus, ...status }, null, 2) + "\n");
  console.log("Live Tennis API blocked until free quota and access are manually re-verified.");
  process.exit(0);
}
if (previousStatus.last_attempt_date === day) {
  console.log("Live Tennis API skipped: daily request budget already used.");
  process.exit(0);
}
if (!freeQuotaConfirmed) {
  status.state = "waiting_for_free_quota_confirmation";
  status.note = "Clé détectée, mais aucun appel envoyé : quota gratuit et absence de facturation au dépassement non confirmés.";
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
  console.log("Live Tennis API skipped: free quota and no-billing condition are not confirmed.");
  process.exit(0);
}

status.last_attempt_date = day;
status.state = "request_started";
await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");

const tours = ["atp", "wta", "challenger", "itf", "juniors"];
for (const tour of tours) {
  const url = new URL(base + "/fixtures");
  url.searchParams.set("tour", tour);
  url.searchParams.set("limit", "200");
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", "X-API-Key": key, "User-Agent": "ExpertCoupon-free-fixture-collector/1.0" },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) {
      if ([401, 402, 403, 429].includes(response.status)) {
        status.blocked_until_manual_review = true;
        status.block_reason = response.status === 429 || response.status === 402 ? "quota_or_billing_limit" : "authentication_or_access_error";
      }
      status.provider_blocked_for_cycle = true;
      status.provider_block_reason = status.block_reason || "provider_error";
      await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
      throw new Error("HTTP " + response.status);
    }
    const payload = await response.json();
    if (!Array.isArray(payload.data)) throw new Error("Unexpected fixtures payload");
    status.tours_checked.push({ tour, http_status: response.status, received: payload.data.length });
    status.fixtures_received += payload.data.length;
    for (const fixture of payload.data) {
      const player1 = fixture.player1_name;
      const player2 = fixture.player2_name;
      const kickoff = fixture.start_time;
      const eventDate = fixture.event_date;
      if (!fixture.id || !player1 || !player2) continue;
      // Do not invent a kickoff when the provider publishes only a date.
      if (!kickoff) {
        if (eventDate) status.date_only_not_added++;
        continue;
      }
      const date = new Date(kickoff);
      if (!Number.isFinite(date.getTime()) || date < now || date > horizon) continue;
      const fixtureStatus = fixture.status === "live" ? "live" : "upcoming";
      const record = {
        id: "livetennis-" + fixture.id,
        sport: "tennis",
        home: player1,
        away: player2,
        date: date.toISOString(),
        competition: fixture.tournament || "Tennis",
        round: fixture.round || null,
        status: fixtureStatus,
        source: "Live Tennis API",
        source_url: base + "/fixtures",
        source_urls: [base + "/fixtures", docs],
        source_records: [{
          source: "Live Tennis API",
          source_url: base + "/fixtures",
          verified_at: generatedAt,
          external_id: String(fixture.id)
        }],
        verified_at: generatedAt,
        tennis_tour: fixture.tour || tour,
        tennis_surface: fixture.surface || null,
        tennis_gender: fixture.gender || null,
        tennis_is_qualifying: typeof fixture.is_qualifying === "boolean" ? fixture.is_qualifying : null
      };
      const existingIndex = database.matches.findIndex(match =>
        String(match.id) === record.id ||
        (match.sport === "tennis" &&
          String(match.home).toLowerCase() === player1.toLowerCase() &&
          String(match.away).toLowerCase() === player2.toLowerCase() &&
          Math.abs(Date.parse(match.date) - date.getTime()) <= 36 * 60 * 60 * 1000)
      );
      if (existingIndex >= 0) {
        const existing = database.matches[existingIndex];
        database.matches[existingIndex] = {
          ...existing,
          ...record,
          sources: [...new Set([...(existing.sources || []), existing.source, "Live Tennis API"].filter(Boolean))],
          source_records: [...(existing.source_records || []), ...record.source_records]
        };
      } else {
        database.matches.push(record);
      }
      status.fixtures_added++;
    }
  } catch (error) {
    status.errors.push({ tour, message: String(error) });
    if (status.blocked_until_manual_review) status.state = "blocked_until_manual_review";
    console.warn("Live Tennis API " + tour + " error: " + error);
    // Stop after the first provider error to avoid repeated quota-consuming calls.
    break;
  }
}

status.verified_at = status.tours_checked.length ? generatedAt : null;
status.note = "Only the free GET /fixtures endpoint was called. Odds, markets, predictions and paid endpoints were not requested.";
database.matches.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
database.count = database.matches.length;
database.sports_covered = [...new Set(database.matches.map(match => match.sport))];
database.generated_at = generatedAt;
database.sources = [...new Set([...(database.sources || []), ...(status.fixtures_added ? ["Live Tennis API"] : [])])];
await fs.writeFile(matchesPath, JSON.stringify(database, null, 2) + "\n");
await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
console.log("Live Tennis API free fixtures: " + status.fixtures_received + " received, " + status.fixtures_added + " merged/added; date-only omitted: " + status.date_only_not_added + "; errors: " + status.errors.length);
