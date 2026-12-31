import fs from "node:fs/promises";

const source = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
let matchStatistics = { fixtures: {} };
try { matchStatistics = JSON.parse(await fs.readFile("data/match-statistics.json", "utf8")); } catch {}
const promptCatalog = JSON.parse(await fs.readFile("config/agent-prompts.json", "utf8"));
const calendarAgent = promptCatalog.agents.find(agent => agent.id === "calendar-organizer");
const rawMatches = Array.isArray(source.matches) ? source.matches : [];
const timeZone = "Africa/Algiers";
const generatedAt = new Date().toISOString();
const dayMap = new Map();
const unscheduled = [];
const trustSummary = { multi_source: 0, single_source: 0, no_source_evidence: 0 };

function normalizeTeam(value) {
  let name = String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/\b(?:f c|c f|s c|a f c|c d|d c|a c|u d|c a|fc|cf|sc|afc|ac|club)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  const aliases = new Map([
    ["inver gordon", "invergordon"],
    ["cd nacional", "nacional"],
    ["c d nacional", "nacional"],
    ["deportivo nacional", "nacional"]
  ]);
  return aliases.get(name) || name;
}

let teamBadgeCatalog = [];
try {
  const catalog = JSON.parse(await fs.readFile("data/team-badges.json", "utf8"));
  teamBadgeCatalog = Array.isArray(catalog.teams) ? catalog.teams : [];
} catch {}

let sportApiLogoRegistry = {};
try {
  const registry = JSON.parse(await fs.readFile("data/sportapi-team-logos.json", "utf8"));
  sportApiLogoRegistry = registry.teams && typeof registry.teams === "object" ? registry.teams : {};
} catch {}

function exactSportApiLogo(item, side) {
  const sport = String(item.sport || "").toLowerCase() === "basketball" ? "basketball" : "football";
  const teamName = normalizeTeam(item[side]);
  if (!teamName) return null;
  const record = (Array.isArray(item.source_records) ? item.source_records : [])
    .find(row => String(row.source || "").toLowerCase() === "sportapi.ai");
  // Never interpret another provider's generic team_id as a SportAPI.ai ID.
  const id = item["sportapi_" + side + "_team_id"] || record?.[side + "_team_id"] || null;
  if (id) {
    const exact = sportApiLogoRegistry[sport + ":" + String(id)];
    if (exact && normalizeTeam(exact.name) === teamName &&
        exact.source === "SportAPI.ai" && exact.file && exact.status !== "generic_logo_rejected" &&
        typeof exact.url === "string") return exact.url;
  }
  const matches = Object.values(sportApiLogoRegistry).filter(team =>
    team.sport === sport && normalizeTeam(team.name) === teamName &&
    team.source === "SportAPI.ai" && team.file && team.status !== "generic_logo_rejected" &&
    typeof team.url === "string"
  );
  return matches.length === 1 ? matches[0].url : null;
}

function exactCatalogBadge(item, side) {
  const teamName = normalizeTeam(item[side]);
  if (!teamName) return null;
  const sport = String(item.sport || "").toLowerCase();
  const matches = teamBadgeCatalog.filter(team =>
    String(team.sport || "").toLowerCase() === sport &&
    (Array.isArray(team.names) ? team.names : [team.name]).some(name => normalizeTeam(name) === teamName) &&
    typeof (team.logo || team.url) === "string" &&
    (team.logo || team.url).startsWith("https://")
  );
  return matches.length === 1 ? (matches[0].logo || matches[0].url) : null;
}

function isDirectSportApiLogo(value) {
  try {
    const url = new URL(String(value || ""));
    const parts = url.pathname.split("/").filter(Boolean);
    const hostMatches = url.hostname.toLowerCase() === "sportapi.ai" ||
      url.hostname.toLowerCase().endsWith(".sportapi.ai");
    const pathMatches = (parts.length === 4 && parts[0] === "api" &&
      parts[1] === "teams" && parts[3] === "logo") ||
      (parts.length === 5 && parts[0] === "api" &&
      parts[1] === "basketball" && parts[2] === "teams" && parts[4] === "logo");
    return hostMatches && pathMatches;
  } catch {
    return false;
  }
}

function isUnverifiedLocalTeamLogo(value) {
  try {
    return new URL(String(value || "")).pathname.includes("/data/team-logos/");
  } catch {
    return String(value || "").includes("/data/team-logos/");
  }
}

function resolvedTeamLogo(item, side) {
  // Only logos tied to this team's own verified provider ID or exact catalog name.
  // Never carry a stale logo URL from a different provider/team record.
  return exactSportApiLogo(item, side) || exactCatalogBadge(item, side) || null;
}

// Fusionne les mêmes rencontres issues de plusieurs fournisseurs.
// Les preuves restent toutes attachées à une seule fiche publique.
function deduplicateMatches(items) {
  const groups = new Map();
  for (const match of items) {
    const timestamp = Date.parse(match.date);
    if (!Number.isFinite(timestamp) || !match.home || !match.away) continue;
    const home = normalizeTeam(match.home);
    const away = normalizeTeam(match.away);
    // L’ordre domicile/extérieur fait partie de l’identité d’une rencontre.
    const key = [String(match.sport || "unknown").toLowerCase(), home, away, new Date(timestamp).toISOString()].join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(match);
  }

  const merged = [];
  for (const group of groups.values()) {
    // Priorité à la fiche la plus riche, sans perdre les preuves des autres sources.
    const ranked = [...group].sort((a, b) => {
      const score = m =>
        (m.venue ? 2 : 0) + (m.competition ? 1 : 0) +
        (Array.isArray(m.source_records) ? m.source_records.length : 0) * 3 +
        (Array.isArray(m.statistics) || m.recent_results || m.prediction ? 5 : 0);
      return score(b) - score(a);
    });
    const primary = ranked[0];
    const records = new Map();
    for (const item of group) {
      const sourceRecords = Array.isArray(item.source_records) ? item.source_records : [];
      for (const record of sourceRecords) {
        const url = record.source_url || record.url || "";
        const recordKey = [record.source || item.source || "", url, record.external_id || ""].join("|");
        records.set(recordKey, record);
      }
      if (!sourceRecords.length && item.source_url) {
        const record = { source: item.source || "Source", source_url: item.source_url, external_id: item.external_id || item.id || null, verified_at: item.verified_at || null };
        records.set([record.source, record.source_url, record.external_id || ""].join("|"), record);
      }
    }
    const sourceRecords = [...records.values()];
    const sources = [...new Set(group.flatMap(item => [
      ...(Array.isArray(item.sources) ? item.sources : []),
      ...(item.source ? [item.source] : [])
    ]).filter(Boolean))];
    const sourceUrls = [...new Set(group.flatMap(item => [
      ...(Array.isArray(item.source_urls) ? item.source_urls : []),
      ...(item.source_url ? [item.source_url] : [])
    ]).filter(Boolean))];
    merged.push({
      ...primary,
      // Only pass through logos already resolved against their own provider IDs.
      sportapi_home_team_id: ranked.map(item => item.sportapi_home_team_id || item.home_team_id).find(Boolean) || null,
      sportapi_away_team_id: ranked.map(item => item.sportapi_away_team_id || item.away_team_id).find(Boolean) || null,
      home_badge_url: ranked.map(item => resolvedTeamLogo(item, "home")).find(Boolean) || null,
      away_badge_url: ranked.map(item => resolvedTeamLogo(item, "away")).find(Boolean) || null,
      sources,
      source_records: sourceRecords,
      source_urls: sourceUrls,
      competition_aliases: [...new Set(group.map(item => String(item.competition || "").trim()).filter(Boolean))],
      source_confirmation_level: (() => {
        const count = new Set(sourceRecords.filter(record => String(record.source || "").toLowerCase() !== "sporting events" && !String(record.independence || "").includes("unverified")).map(record => {
          try { return new URL(record.source_url || record.url).hostname.toLowerCase().replace(/^www\\./, ""); }
          catch { return null; }
        }).filter(Boolean)).size;
        return count > 1 ? "multi_source" : count === 1 ? "single_source" : "no_source_evidence";
      })(),
      independent_source_count: new Set(sourceRecords.filter(record => String(record.source || "").toLowerCase() !== "sporting events").map(record => {
        try { return new URL(record.source_url || record.url).hostname.toLowerCase().replace(/^www\\./, ""); }
        catch { return null; }
      }).filter(Boolean)).size
    });
  }
  return merged;
}

const ACTIVE_SPORTS = new Set(["football", "basketball"]);
console.log("Calendar input coverage:", rawMatches.length, "fixtures;", rawMatches.filter(match => String(match?.sport || "").toLowerCase() === "basketball").length, "basketball fixtures before display filters.");
const matches = deduplicateMatches(rawMatches).filter(match => {
  const sport = String(match.sport ?? "").trim().toLowerCase();
  const home = normalizeTeam(match.home), away = normalizeTeam(match.away);
  const placeholders = new Set(["", "tbd", "tbc", "tba", "unknown", "home team", "away team"]);
  return ACTIVE_SPORTS.has(sport) && !placeholders.has(home) && !placeholders.has(away) && home !== away;
});
function sourceEvidence(match) {
  const records = Array.isArray(match.source_records) ? match.source_records : [];
  const domains = [...new Set(records.filter(record => String(record.source || "").toLowerCase() !== "sporting events" && !String(record.independence || "").includes("unverified")).map(record => {
    try {
      const host = new URL(record.source_url || record.url || "").hostname.toLowerCase().replace(/^www\./, "");
      return /(^|\.)espn\./.test(host) ? "espn.com" : host;
    }
    catch { return null; }
  }).filter(Boolean))];
  const count = domains.length;
  const level = count >= 2 ? "multi_source" : count === 1 ? "single_source" : "no_source_evidence";
  trustSummary[level]++;
  return { source_confirmation_level: level, independent_source_count: count, source_domains: domains };
}

function parts(date, options) {
  const values = new Intl.DateTimeFormat("en-CA", { timeZone, ...options }).formatToParts(date);
  return Object.fromEntries(values.map(part => [part.type, part.value]));
}

const todayParts = parts(new Date(), { year: "numeric", month: "2-digit", day: "2-digit" });
const currentLocalDateKey = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;

for (const match of matches) {
  // Keep scheduled fixtures even when providers use different pre-match status labels.
  // Only terminal records are excluded; missing provenance is reported, not hidden.
  const fixtureStatus = String(match.status || "").trim().toLowerCase().replace(/[.\s-]+/g, "_");
  if (["finished", "final", "full_time", "ft", "completed", "ended", "post", "after_extra_time", "cancelled", "canceled", "abandoned", "postponed_indefinitely"].includes(fixtureStatus)) continue;
  const timestamp = Date.parse(match.date);
  if (!Number.isFinite(timestamp)) {
    unscheduled.push({
      id: match.id ?? null,
      sport: match.sport ?? "unknown",
      home: match.home ?? "Équipe inconnue",
      away: match.away ?? "Équipe inconnue",
      competition: match.competition ?? "",
      date: match.date ?? null,
      reason: "Date ou heure absente/invalide"
    });
    continue;
  }

  const date = new Date(timestamp);
  const p = parts(date, { year: "numeric", month: "2-digit", day: "2-digit" });
  const key = `${p.year}-${p.month}-${p.day}`;
  // Apply the same expiry rules as the archive pipeline: an unconfirmed fixture
  // disappears 3h after kickoff; a source-confirmed live match may remain up to 12h.
  const started = /^(live|live_now|started|match_started|in|in_progress|inprogress|in_play|playing|playing_now|1h|2h|3h|4h|ht|half_time|halftime|break|1st_half|first_half|2nd_half|second_half|extra_time|overtime|penalties|q[1-4]|quarter_[1-4]|period_[1-4]|1st_period|2nd_period|3rd_period|4th_period|1st_quarter|2nd_quarter|3rd_quarter|4th_quarter)$/.test(fixtureStatus);
  // The calendar contains future scheduled fixtures only. Live events belong to a separate live view.
  if (timestamp <= Date.now() || started) continue;
  if (key < currentLocalDateKey) continue;
  const time = parts(date, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  if (!dayMap.has(key)) dayMap.set(key, []);
  dayMap.get(key).push({
    id: match.id ?? null,
    sport: match.sport ?? "unknown",
    home: match.home ?? "Équipe inconnue",
    away: match.away ?? "Équipe inconnue",
    country: match.country ?? match.competition_country ?? null,
    country_flag: match.country_flag ?? null,
    home_country: match.home_country ?? null,
    home_flag: match.home_flag ?? null,
    away_country: match.away_country ?? null,
    away_flag: match.away_flag ?? null,
    sportapi_home_team_id: match.sportapi_home_team_id || match.home_team_id || null,
    sportapi_away_team_id: match.sportapi_away_team_id || match.away_team_id || null,
    home_badge_url: resolvedTeamLogo(match, "home"),
    away_badge_url: resolvedTeamLogo(match, "away"),
    // The calendar is a lightweight index. Full statistics and provider context
    // live in one per-match detail file and are fetched only when a dossier opens.
    statistics_available: (() => {
      const verified = matchStatistics.fixtures?.[String(match.id)] || {};
      return Boolean(
        match.statistics || match.event_statistics || match.match_statistics ||
        match.recent_results?.some(section => (section.results || []).length) ||
        (match.basketball_analysis?.home?.sample_size && match.basketball_analysis?.away?.sample_size) ||
        verified.home?.sample_size || verified.away?.sample_size || verified.fixture_detail
      );
    })(),
    prediction_available: Boolean(
      match.prediction?.status === "available" ||
      match.basketball_analysis?.status === "available" ||
      (matchStatistics.fixtures?.[String(match.id)]?.event_prediction_markets?.markets || []).length
    ),
    competition: match.competition ?? "",
    status: match.status ?? "unknown",
    venue: match.venue ?? null,
    source: match.source ?? null,
    source_url: match.source_url ?? null,
    sources: [...new Set([
      ...(Array.isArray(match.sources) ? match.sources : []),
      ...(match.source ? [match.source] : [])
    ].filter(Boolean))],
    source_records: (Array.isArray(match.source_records) ? match.source_records : []).slice(0, 6).map(record => ({
      source: record.source || match.source || "Source",
      source_url: record.source_url || record.url || null,
      role: record.role || null,
      independence: record.independence || null
    })),
    competition_aliases: [...new Set([
      ...(Array.isArray(match.competition_aliases) ? match.competition_aliases : []),
      ...(match.competition ? [match.competition] : [])
    ].filter(Boolean))],
    ...sourceEvidence(match),
    information_level: (match.statistics || match.recent_results || match.prediction || match.basketball_analysis || match.player_statistics || match.match_statistics || match.sportscore_context) ? "enriched" : "fixture_only",
    available_information: [
      "rencontre",
      "date_heure",
      ...(match.competition ? ["competition"] : []),
      ...(match.venue ? ["lieu"] : []),
      ...(match.source || match.source_url || (match.source_records || []).length ? ["source"] : []),
      ...(match.statistics || match.recent_results || match.prediction || match.basketball_analysis || match.player_statistics || match.match_statistics || match.sportscore_context ? ["donnees_sportives"] : [])
    ],
    analysis_status: (match.statistics || match.recent_results || match.prediction || match.basketball_analysis || match.player_statistics || match.match_statistics || match.sportscore_context) ? "available_or_partial" : "waiting_for_verified_data",
    date: date.toISOString(),
    ...(match.prediction?.status === "available" ? {
      prediction: {
        status: "available",
        statistical_lean: match.prediction.statistical_lean || null,
        confidence: match.prediction.confidence || null,
        sample: match.prediction.sample || null
      }
    } : {}),
    kickoff_utc: date.toISOString(),
    kickoff_local: `${time.hour}:${time.minute}`,
    day_key: key
  });
}

const days = [...dayMap.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([key, items]) => {
    items.sort((a, b) => Date.parse(a.kickoff_utc) - Date.parse(b.kickoff_utc));
    const [year, month, day] = key.split("-").map(Number);
    const localNoon = new Date(Date.UTC(year, month - 1, day, 12));
    const title = new Intl.DateTimeFormat("fr-FR", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone
    }).format(localNoon);
    return { date: key, title, match_count: items.length, matches: items };
  });

const publishedMatchCount = days.reduce((total, day) => total + day.match_count, 0);

const output = {
  generated_at: generatedAt,
  timezone: timeZone,
  organizer: "calendar-organizer",
  agent_role: calendarAgent.role,
  agent_prompt: calendarAgent.prompt,
  purpose: "Organisation des rencontres uniquement par journée et heure locale.",
  total_matches: publishedMatchCount,
  scheduled_matches: publishedMatchCount,
  unscheduled_count: unscheduled.length,
  source_confirmation_summary: trustSummary,
  source_summary: (() => {
    const counts = {};
    for (const day of days) for (const match of day.matches) {
      for (const sourceName of (match.sources || [])) counts[sourceName] = (counts[sourceName] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])
      .map(([source, match_count]) => ({ source, match_count }));
  })(),
  competition_summary: (() => {
    const counts = {};
    for (const day of days) for (const match of day.matches) {
      const name = match.competition || "Championnat non identifié";
      if (!counts[name]) counts[name] = { competition: name, sport: match.sport, country: match.country || null, match_count: 0, sources: {} };
      counts[name].match_count++;
      for (const sourceName of (match.sources || [])) counts[name].sources[sourceName] = (counts[name].sources[sourceName] || 0) + 1;
    }
    return Object.values(counts).sort((a, b) => b.match_count - a.match_count || a.competition.localeCompare(b.competition, "fr"));
  })(),
  days,
  unscheduled
};

await fs.writeFile("data/calendar.json", JSON.stringify(output) + "\n");
console.log(`Calendar organizer: ${output.scheduled_matches}/${output.total_matches} rencontres rangées sur ${days.length} journées; ${unscheduled.length} sans date/heure valide.`);
