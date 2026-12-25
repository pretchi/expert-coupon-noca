import fs from "node:fs/promises";

const outputPath = "data/espn-event-statistics-audit.json";
const now = Date.now();
const horizon = now + 72 * 60 * 60 * 1000;
const leagueSlugs = new Map([
  ["English Premier League", "eng.1"], ["Premier League 2026/2027", "eng.1"],
  ["English Championship", "eng.2"], ["Scottish Premiership", "sco.1"],
  ["German Bundesliga", "ger.1"], ["1. Fußball-Bundesliga 2026/2027", "ger.1"],
  ["Italian Serie A", "ita.1"], ["French Ligue 1", "fra.1"],
  ["Spanish La Liga", "esp.1"], ["Dutch Eredivisie", "ned.1"],
  ["Eredivisie 2026/2027", "ned.1"], ["Belgian Pro League", "bel.1"],
  ["UEFA Champions League", "uefa.champions"], ["Champions League 2026/2027", "uefa.champions"],
  ["UEFA Europa League", "uefa.europa"], ["Europa League 2026/27", "uefa.europa"],
  ["MLS", "usa.1"], ["Liga MX", "mex.1"], ["Brazilian Serie A", "bra.1"],
  ["Argentine Primera División", "arg.1"], ["Portuguese Primeira Liga", "por.1"],
  ["Turkish Süper Lig", "tur.1"], ["Saudi Pro League", "ksa.1"]
]);
const basketballSlugs = new Map([
  ["NBA", "nba"], ["NCAA Men's Basketball", "mens-college-basketball"]
]);
let previousAudit = {};
let eventCache = { events: {} };
try { previousAudit = JSON.parse(await fs.readFile(outputPath, "utf8")); } catch {}
try { eventCache = JSON.parse(await fs.readFile("data/espn-event-statistics.json", "utf8")); } catch {}
const previousSampleKey = previousAudit.sample?.sport && previousAudit.sample?.slug && previousAudit.sample?.event_id
  ? [previousAudit.sample.sport, previousAudit.sample.slug, String(previousAudit.sample.event_id)].join("|") : null;

const report = {
  schema_version: 1,
  audited_at: new Date(now).toISOString(),
  purpose: "One-sample internal validation only; no odds, no prediction inputs, no public publication.",
  provider: "ESPN public event summary",
  status: "not_tested",
  requests_made: 0,
  sample: null,
  available_team_statistics: [],
  available_player_statistics: [],
  notes: []
};

let data;
try {
  data = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
} catch (error) {
  report.status = "blocked_missing_matches";
  report.notes.push(String(error).slice(0, 220));
}
const matches = Array.isArray(data?.matches) ? data.matches : [];
const candidates = [];
for (const match of matches) {
  const kickoff = Date.parse(match.date || "");
  if (!Number.isFinite(kickoff) || kickoff < now || kickoff > horizon) continue;
  const sections = match.sport === "football"
    ? (match.recent_results || [])
    : match.sport === "basketball"
      ? [
          { team: match.home, results: match.basketball_analysis?.home?.recent_results || [] },
          { team: match.away, results: match.basketball_analysis?.away?.recent_results || [] }
        ]
      : [];
  for (const section of sections) {
    for (const result of section.results || []) {
      const eventId = String(result.event_id || "");
      const playedAt = Date.parse(result.date || "");
      if (!/^\d+$/.test(eventId) || !Number.isFinite(playedAt) || playedAt >= now) continue;
      if (String(result.source || "").toLowerCase() !== "espn") continue;
      const competition = result.competition || match.competition || "";
      const slug = match.sport === "football"
        ? leagueSlugs.get(competition)
        : basketballSlugs.get(match.competition);
      if (!slug) continue;
      candidates.push({
        sport: match.sport, slug, event_id: eventId,
        match_id: String(match.id), upcoming_match: [match.home, match.away].join(" - "),
        historical_team: section.team || result.team || null,
        historical_opponent: result.opponent || null,
        historical_competition: competition,
        historical_date: new Date(playedAt).toISOString()
      });
    }
  }
}
const unique = [...new Map(candidates
  .sort((a, b) => Date.parse(b.historical_date) - Date.parse(a.historical_date))
  .map(item => [item.sport + "|" + item.slug + "|" + item.event_id, item])).values()];
const freshSamples = unique.filter(item => {
  const key = [item.sport, item.slug, item.event_id].join("|");
  return key !== previousSampleKey && !eventCache.events?.[key];
});
const sample = freshSamples.find(item => item.sport === "football") || freshSamples[0];
if (!sample && report.status === "not_tested") {
  report.status = "no_eligible_event_sample";
  report.notes.push("Aucun résultat ESPN récent avec identifiant numérique et compétition reconnue dans les dossiers des matchs prioritaires.");
} else if (sample) {
  const url = new URL(
    `https://site.api.espn.com/apis/site/v2/sports/${sample.sport === "football" ? "soccer" : "basketball"}/${sample.slug}/summary`
  );
  url.searchParams.set("event", sample.event_id);
  report.requests_made = 1;
  report.sample = { ...sample, source_url: url.toString() };
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-internal-event-statistics-audit/1.0" },
      signal: AbortSignal.timeout(15000)
    });
    if (response.status === 429) {
      report.status = "blocked_http_429";
      report.notes.push("HTTP 429 reçu. Aucun nouvel essai; source bloquée pour revue manuelle.");
    } else if (!response.ok) {
      report.status = "http_error";
      report.http_status = response.status;
      report.notes.push("L'endpoint résumé n'a pas fourni de réponse exploitable; aucun nouvel essai.");
    } else {
      const payload = await response.json();
      const boxscore = payload.boxscore || {};
      const teams = Array.isArray(boxscore.teams) ? boxscore.teams : [];
      const players = Array.isArray(boxscore.players) ? boxscore.players : [];
      const teamStats = [];
      for (const team of teams) {
        for (const stat of team.statistics || []) {
          const name = stat.name || stat.abbreviation || stat.label;
          if (name) teamStats.push(String(name));
        }
      }
      const playerStats = [];
      for (const group of players) {
        const categories = Array.isArray(group.statistics) ? group.statistics : [];
        for (const category of categories) {
          const athletes = category.athletes || category.statistics || [];
          for (const athlete of athletes) {
            const stats = athlete.stats || athlete.statistics || [];
            const labels = category.labels || category.keys || [];
            for (let index = 0; index < stats.length; index++) {
              const label = labels[index] || stats[index]?.name || stats[index]?.abbreviation || stats[index]?.label;
              if (label) playerStats.push(String(label));
            }
          }
        }
      }
      report.player_group_shapes = players.map(group => ({
        team: group.team?.displayName || group.team?.name || null,
        keys: Object.keys(group).sort(),
        statistics_count: Array.isArray(group.statistics) ? group.statistics.length : 0,
        category_shapes: (Array.isArray(group.statistics) ? group.statistics : []).map(category => ({
          name: category.name || category.displayName || null,
          keys: Object.keys(category).sort(),
          athletes_count: Array.isArray(category.athletes) ? category.athletes.length : 0,
          statistics_count: Array.isArray(category.statistics) ? category.statistics.length : 0
        }))
      }));
      const leaderStats = [];
      const leaderGroups = Array.isArray(payload.leaders) ? payload.leaders : [];
      let leaderPlayerCount = 0;
      for (const group of leaderGroups) for (const category of group.leaders || []) {
        for (const leader of category.leaders || []) {
          if (leader.athlete?.displayName || leader.athlete?.fullName) leaderPlayerCount++;
          for (const stat of leader.statistics || []) {
            const name = stat.name || stat.abbreviation || stat.displayName;
            if (name) leaderStats.push(String(name));
          }
        }
      }
      report.leader_group_count = leaderGroups.length;
      report.leader_player_count = leaderPlayerCount;
      report.leader_group_shapes = leaderGroups.map(group => ({
        team: group.team?.displayName || group.team?.name || null,
        categories: (group.leaders || []).map(category => ({
          name: category.displayName || category.name || null,
          leaders: (category.leaders || []).length
        }))
      }));
      report.available_team_statistics = [...new Set(teamStats)].sort();
      report.available_player_statistics = [...new Set([...playerStats, ...leaderStats])].sort();
      report.payload_sections = Object.keys(payload).sort();
      report.boxscore_sections = Object.keys(boxscore).sort();
      report.teams_in_boxscore = teams.length;
      report.player_groups_in_boxscore = players.length;
      report.status = teamStats.length || playerStats.length || leaderStats.length
        ? "sample_received_with_statistics"
        : "summary_received_without_statistics";
      if (!teamStats.length && !playerStats.length && !leaderStats.length) {
        report.notes.push("Résumé reçu mais aucun champ statistique structuré détecté dans boxscore; examiner la structure avant toute collecte.");
      }
    }
  } catch (error) {
    report.status = "request_error";
    report.notes.push(String(error?.message ?? error).slice(0, 220));
  }
}
await fs.writeFile(outputPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  status: report.status, requests_made: report.requests_made,
  sample: report.sample, available_team_statistics: report.available_team_statistics,
  available_player_statistics: report.available_player_statistics, notes: report.notes
}, null, 2));
