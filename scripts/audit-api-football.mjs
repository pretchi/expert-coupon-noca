import fs from "node:fs/promises";

const key = process.env.API_FOOTBALL_KEY;
const outputPath = "data/api-football-audit.json";
const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const report = {
  provider: "API-Sports / API-Football",
  audited_at: new Date().toISOString(),
  sample_date_utc: date,
  status: "not_tested",
  requests_made: 0,
  quota_remaining: null,
  fixtures_found: 0,
  sample_fixture: null,
  team_statistics: [],
  player_statistics: [],
  notes: []
};

if (!key) {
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
      report.notes.push("HTTP 429 reçu. Aucun nouvel essai effectué.");
      return null;
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || (Array.isArray(payload.errors) && payload.errors.length)) {
      report.notes.push(`${endpoint}: HTTP ${response.status}; erreur fournisseur présente.`);
      return null;
    }
    return payload;
  };

  try {
    const fixturePayload = await request("fixtures", { date, timezone: "UTC" });
    const fixtures = Array.isArray(fixturePayload?.response) ? fixturePayload.response : [];
    report.fixtures_found = fixtures.length;
    const finished = fixtures.filter(item => ["FT", "AET", "PEN"].includes(item.fixture?.status?.short));
    const preferred = ["premier league", "la liga", "bundesliga", "serie a", "ligue 1",
      "champions league", "europa league", "conference league", "eredivisie",
      "primeira liga", "championship", "algeria ligue 1", "algerian ligue 1"];
    const score = item => {
      const league = String(item.league?.name || "").toLowerCase();
      const country = String(item.league?.country || "").toLowerCase();
      const exact = preferred.findIndex(name => league.includes(name));
      if (exact >= 0) return 100 - exact;
      if (["england", "spain", "germany", "italy", "france", "portugal", "netherlands"].includes(country)) return 50;
      if (["international", "europe"].includes(country)) return 40;
      return 0;
    };
    finished.sort((a, b) => score(b) - score(a));
    const sample = finished[0];
    if (!sample) {
      if (report.status !== "quota_limited") report.status = "no_finished_fixture_sample";
      report.notes.push("Aucun match terminé trouvé pour la date UTC testée; aucun appel statistiques supplémentaire.");
    } else if (report.status !== "quota_limited") {
      const fixtureId = sample.fixture?.id;
      report.sample_fixture = {
        id: fixtureId, date: sample.fixture?.date ?? null,
        league: sample.league?.name ?? null, country: sample.league?.country ?? null,
        home: sample.teams?.home?.name ?? null, away: sample.teams?.away?.name ?? null,
        status: sample.fixture?.status?.short ?? null
      };
      if (score(sample) === 0) report.notes.push("Échantillon de secours : aucune compétition prioritaire reconnue dans les matchs terminés de cette date.");
      const stats = await request("fixtures/statistics", { fixture: fixtureId });
      report.team_statistics = [...new Set((stats?.response ?? [])
        .flatMap(team => (team.statistics ?? []).map(item => item.type).filter(Boolean)))];
      if (report.status !== "quota_limited") {
        const players = await request("fixtures/players", { fixture: fixtureId });
        report.player_statistics = [...new Set((players?.response ?? [])
          .flatMap(team => (team.players ?? []).flatMap(player => Object.keys(player.statistics?.[0] ?? {}))))];
        if (report.status !== "quota_limited") {
          report.status = report.team_statistics.length || report.player_statistics.length
            ? "sample_received" : "endpoints_replied_without_statistics";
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
  status: report.status, fixtures_found: report.fixtures_found, requests_made: report.requests_made,
  quota_remaining: report.quota_remaining, sample_fixture: report.sample_fixture,
  team_statistics: report.team_statistics, player_statistics: report.player_statistics,
  notes: report.notes
}, null, 2));
