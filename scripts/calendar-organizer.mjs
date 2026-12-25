import fs from "node:fs/promises";

const source = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
const promptCatalog = JSON.parse(await fs.readFile("config/agent-prompts.json", "utf8"));
const calendarAgent = promptCatalog.agents.find(agent => agent.id === "calendar-organizer");
const matches = Array.isArray(source.matches) ? source.matches : [];
const timeZone = "Africa/Algiers";
const generatedAt = new Date().toISOString();
const dayMap = new Map();
const unscheduled = [];
const trustSummary = { multi_source: 0, single_source: 0, no_source_evidence: 0 };

function sourceEvidence(match) {
  const records = Array.isArray(match.source_records) ? match.source_records : [];
  const domains = [...new Set(records.map(record => {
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

for (const match of matches) {
  // À venir exige un statut futur et une preuve de source consultable.
  if (String(match.status || "").toLowerCase() !== "upcoming") continue;
  const hasSourceUrl = /^https?:\\/\\//i.test(match.source_url || "") ||
    (Array.isArray(match.source_records) && match.source_records.some(item => /^https?:\\/\\//i.test(item?.source_url || item?.url || "")));
  if (!hasSourceUrl) continue;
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

  if (timestamp <= Date.now()) continue;

  const date = new Date(timestamp);
  const p = parts(date, { year: "numeric", month: "2-digit", day: "2-digit" });
  const key = `${p.year}-${p.month}-${p.day}`;
  const time = parts(date, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  if (!dayMap.has(key)) dayMap.set(key, []);
  dayMap.get(key).push({
    id: match.id ?? null,
    sport: match.sport ?? "unknown",
    home: match.home ?? "Équipe inconnue",
    away: match.away ?? "Équipe inconnue",
    home_country: match.home_country ?? null,
    home_flag: match.home_flag ?? null,
    away_country: match.away_country ?? null,
    away_flag: match.away_flag ?? null,
    competition: match.competition ?? "",
    status: match.status ?? "unknown",
    venue: match.venue ?? null,
    source: match.source ?? null,
    source_url: match.source_url ?? null,
    ...sourceEvidence(match),
    information_level: (match.statistics || match.recent_results || match.prediction || match.basketball_analysis || match.player_statistics || match.match_statistics) ? "enriched" : "fixture_only",
    available_information: [
      "rencontre",
      "date_heure",
      ...(match.competition ? ["competition"] : []),
      ...(match.venue ? ["lieu"] : []),
      ...(match.source || match.source_url || (match.source_records || []).length ? ["source"] : []),
      ...(match.statistics || match.recent_results || match.prediction || match.basketball_analysis || match.player_statistics || match.match_statistics ? ["donnees_sportives"] : [])
    ],
    analysis_status: (match.statistics || match.recent_results || match.prediction || match.basketball_analysis || match.player_statistics || match.match_statistics) ? "available_or_partial" : "waiting_for_verified_data",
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

const output = {
  generated_at: generatedAt,
  timezone: timeZone,
  organizer: "calendar-organizer",
  agent_role: calendarAgent.role,
  agent_prompt: calendarAgent.prompt,
  purpose: "Organisation des rencontres uniquement par journée et heure locale.",
  total_matches: matches.length,
  scheduled_matches: matches.length - unscheduled.length,
  unscheduled_count: unscheduled.length,
  source_confirmation_summary: trustSummary,
  days,
  unscheduled
};

await fs.writeFile("data/calendar.json", JSON.stringify(output, null, 2) + "\n");
console.log(`Calendar organizer: ${output.scheduled_matches}/${matches.length} rencontres rangées sur ${days.length} journées; ${unscheduled.length} sans date/heure valide.`);
