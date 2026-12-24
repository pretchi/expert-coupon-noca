import fs from "node:fs/promises";

const leagues = [
  { id: "4328", label: "English Premier League", expectedSport: "football" },
  { id: "4367", label: "NBA", expectedSport: "basketball" },
  { id: "4460", label: "Indian Premier League", expectedSport: "cricket" },
  { id: "4464", label: "ATP World Tour", expectedSport: "tennis" }
];
const api = "https://www.thesportsdb.com/api/v1/json/123";
const allowedSports = new Set(["football", "basketball", "cricket", "tennis"]);
const sportAliases = new Map([
  ["soccer", "football"],
  ["football", "football"],
  ["basketball", "basketball"],
  ["cricket", "cricket"],
  ["tennis", "tennis"]
]);
const all = [];
const errors = [];
const skipped = [];

function parseEventDate(event) {
  if (event.strTimestamp) {
    const parsed = new Date(String(event.strTimestamp));
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  if (event.dateEvent && event.strTime) {
    const parsed = new Date(`${event.dateEvent}T${String(event.strTime).replace(/Z$/i, "")}Z`);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return new Date(event.dateEvent || "");
}

function eventToMatch(event, league) {
  const sourceSport = String(event.strSport || "").trim().toLowerCase();
  const sport = sportAliases.get(sourceSport);
  if (!sport || !allowedSports.has(sport) || sport !== league.expectedSport) {
    skipped.push({
      id: event.idEvent || null,
      competition: event.strLeague || league.label,
      source_sport: event.strSport || null,
      expected_sport: league.expectedSport,
      reason: "Sport missing, unsupported, or inconsistent with configured league"
    });
    return null;
  }
  const date = parseEventDate(event);
  if (!event.strHomeTeam || !event.strAwayTeam || !Number.isFinite(date.getTime()) || !event.idEvent) {
    skipped.push({ id: event.idEvent || null, competition: league.label, reason: "Missing event ID, teams, or valid date" });
    return null;
  }
  const statusText = String(event.strStatus || "").toLowerCase();
  const status = /live|in.?progress|1st|2nd|quarter|inning/.test(statusText) ? "live"
    : /finished|final|full.?time|match.?finished/.test(statusText) ? "finished"
    : date > new Date() ? "upcoming" : "unknown";
  return {
    id: String(event.idEvent),
    sport,
    home: event.strHomeTeam,
    away: event.strAwayTeam,
    date: date.toISOString(),
    competition: event.strLeague || league.label,
    status,
    venue: event.strVenue || null,
    source: "TheSportsDB",
    source_url: "https://www.thesportsdb.com/",
    verified_at: new Date().toISOString()
  };
}

for (const league of leagues) {
  try {
    const response = await fetch(`${api}/eventsnextleague.php?id=${league.id}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.events)) {
      if (payload.events == null) {
        console.log(`No upcoming events returned for ${league.label}`);
        continue;
      }
      throw new Error("Unexpected events payload");
    }
    for (const event of payload.events) {
      const match = eventToMatch(event, league);
      if (match) all.push(match);
    }
  } catch (error) {
    errors.push({ league: league.label, leagueId: league.id, message: String(error) });
    console.error(`Source error ${league.id} (${league.label}): ${error}`);
  }
}

const unique = new Map();
for (const match of all) unique.set(match.id, match);
const matches = [...unique.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
await fs.mkdir("data", { recursive: true });
await fs.writeFile("data/matches.json", JSON.stringify({
  matches,
  count: matches.length,
  sports_covered: [...new Set(matches.map(match => match.sport))],
  competitions_checked: leagues.map(({ id, label, expectedSport }) => ({ id, label, sport: expectedSport })),
  sources: ["TheSportsDB"],
  generated_at: new Date().toISOString(),
  errors,
  skipped_events: skipped,
  coverage_note: "Chaque rencontre doit avoir un sport source reconnu et correspondre au sport attendu de sa compétition. Les événements incohérents ou incomplets sont exclus."
}, null, 2) + "\n");
console.log(`Wrote ${matches.length} verified fixtures across ${new Set(matches.map(m => m.sport)).size} sports; source errors: ${errors.length}; skipped: ${skipped.length}`);
