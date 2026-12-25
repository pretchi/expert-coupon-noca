import fs from "node:fs/promises";

const key = process.env.API_FOOTBALL_KEY;
const outputPath = "data/api-football-audit.json";
const report = {
  provider: "API-Sports / API-Football",
  audited_at: new Date().toISOString(),
  dates_checked: [],
  status: "not_tested",
  requests_made: 0,
  quota_remaining: null,
  fixtures_found: 0,
  sample_fixture: null,
  team_statistics: [],
  player_statistics: [],
  notes: []
};

let previousAudit = {};
let previousSourceRegistry = { candidate_sources: [] };
try { previousAudit = JSON.parse(await fs.readFile(outputPath, "utf8")); } catch {}
try { previousSourceRegistry = JSON.parse(await fs.readFile("data/source-registry.json", "utf8")); } catch {}
const apiFootballSource = (previousSourceRegistry.candidate_sources || []).find(item => item.id === "api-sports-football");
const previouslySuspended = previousAudit.status === "blocked_account_suspended" ||
  apiFootballSource?.status === "blocked_until_manual_review" ||
  (previousAudit.notes || []).some(note => /account is suspended/i.test(String(note)));

if (previouslySuspended) {
  report.status = "blocked_account_suspended";
  report.notes.push("Le fournisseur a signalé un compte suspendu; aucune nouvelle requête ne sera envoyée avant vérification manuelle du compte.");
} else if (!key) {
  report.status = "blocked_missing_key";
  report.notes.push("API_FOOTBALL_KEY absent; aucune requête envoyée.");
} else {
  const request = async (endpoint, params = {}) => {
    const url = new URL(`https://v3.football.api-sports.io/${endpoint}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
    report.requests_made++;
    const response = await fetch(url, {
      headers: { "x-apisports-key": key, accept: "application/json" },
      signal: AbortSignal.timeout(20000)
    });
    report.quota_remaining = response.headers.get("x-ratelimit-requests-remaining") ?? report.quota_remaining;
    if (response.status === 429) {
      report.status = "quota_limited";
      report.notes.push("HTTP 429 reçu. Arrêt immédiat, aucun nouvel essai.");
      return null;
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || (payload.errors && Object.keys(payload.errors).length)) {
      const details = payload.errors && Object.keys(payload.errors).length
        ? JSON.stringify(payload.errors).slice(0, 500)
        : `HTTP ${response.status} sans détail fournisseur`;
      report.notes.push(`${endpoint}: ${details}`);
      if (/account is suspended/i.test(details)) report.status = "blocked_account_suspended";
      return null;
    }
    return payload;
  };

  const preferredCountries = new Set([
    "algeria", "england", "spain", "germany", "italy", "france",
    "portugal", "netherlands", "europe", "world"
  ]);
  const preferredLeagues = [
    "champions league", "europa league", "conference league",
    "premier league", "la liga", "bundesliga", "serie a", "ligue 1",
    "algeria ligue 1", "ligue 1"
  ];
  const fixtureScore = item => {
    const country = String(item.league?.country || "").toLowerCase();
    const league = String(item.league?.name || "").toLowerCase();
    if (!preferredCountries.has(country)) return 0;
    const leagueIndex = preferredLeagues.findIndex(name => league.includes(name));
    return 100 + (leagueIndex < 0 ? 0 : 30 - leagueIndex);
  };

  try {
    const candidates = [];
    for (let offset = 1; offset <= 3; offset++) {
      const date = new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
      report.dates_checked.push(date);
      const payload = await request("fixtures", { date, timezone: "UTC" });
      if (report.status === "quota_limited" || report.status.startsWith("blocked_")) break;
      const fixtures = Array.isArray(payload?.response) ? payload.response : [];
      report.fixtures_found += fixtures.length;
      for (const item of fixtures) {
        if (["FT", "AET", "PEN"].includes(item.fixture?.status?.short)) {
          candidates.push({ item, score: fixtureScore(item) });
        }
      }
      if (candidates.some(candidate => candidate.score > 0)) break;
    }

    candidates.sort((a, b) => b.score - a.score);
    const selected = candidates[0];
    if (!selected) {
      if (report.status !== "quota_limited" && !report.status.startsWith("blocked_")) {
        report.status = "no_finished_fixture_sample";
        report.notes.push("Aucun match terminé exploitable trouvé sur les dates contrôlées.");
      }
    } else if (report.status !== "quota_limited" && !report.status.startsWith("blocked_")) {
      const sample = selected.item;
      const fixtureId = sample.fixture?.id;
      report.sample_fixture = {
        id: fixtureId,
        date: sample.fixture?.date ?? null,
        league: sample.league?.name ?? null,
        country: sample.league?.country ?? null,
        home: sample.teams?.home?.name ?? null,
        away: sample.teams?.away?.name ?? null,
        status: sample.fixture?.status?.short ?? null
      };
      if (selected.score === 0) {
        report.notes.push("Échantillon de secours hors pays prioritaires; ne pas généraliser sa couverture.");
      }
      const stats = await request("fixtures/statistics", { fixture: fixtureId });
      if (report.status !== "quota_limited") {
        report.team_statistics = [...new Set((stats?.response ?? [])
          .flatMap(team => (team.statistics ?? []).map(item => item.type).filter(Boolean)))];
      }
      if (report.status !== "quota_limited") {
        const players = await request("fixtures/players", { fixture: fixtureId });
        report.player_statistics = [...new Set((players?.response ?? [])
          .flatMap(team => (team.players ?? [])
            .flatMap(player => Object.keys(player.statistics?.[0] ?? {}))))];
      }
      if (report.status !== "quota_limited") {
        report.status = report.team_statistics.length || report.player_statistics.length
          ? "sample_received" : "endpoints_replied_without_statistics";
        if (report.status === "endpoints_replied_without_statistics") {
          report.notes.push("Les endpoints ont répondu, mais cet échantillon ne contient pas de statistiques.");
        }
      }
    }
  } catch (error) {
    report.status = "request_error";
    report.notes.push(String(error?.message ?? error).slice(0, 240));
  }
}

await fs.mkdir("data", { recursive: true });
await fs.writeFile(outputPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  status: report.status,
  dates_checked: report.dates_checked,
  fixtures_found: report.fixtures_found,
  requests_made: report.requests_made,
  quota_remaining: report.quota_remaining,
  sample_fixture: report.sample_fixture,
  team_statistics: report.team_statistics,
  player_statistics: report.player_statistics,
  notes: report.notes
}, null, 2));
