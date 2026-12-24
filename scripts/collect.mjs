import fs from "node:fs/promises";

const leagues = [
  { id: "4328", label: "English Premier League" },
  { id: "4367", label: "Basketball league (source classification required)" },
  { id: "4424", label: "League 4424 (source classification required)" },
  { id: "4464", label: "League 4464 (source classification required)" }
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
    const timestamp = String(event.strTimestamp);
    const parsed = new Date(timestamp);
    if (Number.isFinite(parsed.getTime())) return parsed;
    const numeric = Number(timestamp);
    if (Number.isFinite(numeric)) return new Date(numeric < 1e12 ? numeric * 1000 : numeric);
  }
  if (event.dateEvent && event.strTime) {
    const time = String(event.strTime).replace(/Z$/i, "");
    const parsed = new Date(`${event.dateEvent}T${time}Z`);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return new Date(event.dateEvent || "");
}

function eventToMatch(event) {
  const sourceSport = String(event.strSport || "").trim().toLowerCase();
  const sport = sportAliases.get(sourceSport);
  if (!sport || !allowedSports.has(sport)) {
    skipped.push({ id: event.idEvent || null, source_sport: event.strSport || null, reason: "Unsupported or missing source sport" });
    return null;
  }
  const date = parseEventDate(event);
  if (!event.strHomeTeam || !event.strAwayTeam || !Number.isFinite(date.getTime())) return null;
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
    competition: event.strLeague || null,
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
      headers: { accept: "application/json" }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    for (const event of payload.events || []) {
      const match = eventToMatch(event);
      if (match) all.push(match);
    }
  } catch (error) {
    errors.push({ league: league.label, leagueId: league.id, message: String(error) });
    console.error(`Source error ${league.id}: ${error}`);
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
  sources: ["TheSportsDB"],
  generated_at: new Date().toISOString(),
  errors,
  skipped_events: skipped,
  coverage_note: "Le sport est déterminé par le champ strSport de la source. Les événements sans sport reconnu sont exclus pour éviter toute mauvaise classification."
}, null, 2) + "\n");
console.log(`Wrote ${matches.length} verified fixtures; source errors: ${errors.length}; skipped: ${skipped.length}`);
