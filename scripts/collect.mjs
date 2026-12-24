import fs from "node:fs/promises";

const sports = {
  football: ["4328"],
  basketball: ["4367"],
  cricket: ["4424"],
  tennis: ["4464"]
};
const api = "https://www.thesportsdb.com/api/v1/json/123";
const all = [];
const errors = [];

function eventToMatch(event, sport) {
  const date = event.strTimestamp
    ? new Date(`${event.strTimestamp}Z`)
    : event.dateEvent && event.strTime
      ? new Date(`${event.dateEvent}T${event.strTime}Z`)
      : new Date(event.dateEvent || "");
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

for (const [sport, leagueIds] of Object.entries(sports)) {
  for (const leagueId of leagueIds) {
    try {
      const response = await fetch(`${api}/eventsnextleague.php?id=${leagueId}`, {
        headers: { accept: "application/json" }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      for (const event of payload.events || []) {
        const match = eventToMatch(event, sport);
        if (match) all.push(match);
      }
    } catch (error) {
      errors.push({ sport, leagueId, message: String(error) });
      console.error(`Source error ${sport}/${leagueId}: ${error}`);
    }
  }
}

const unique = new Map();
for (const match of all) unique.set(match.id, match);
const matches = [...unique.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
await fs.mkdir("data", { recursive: true });
await fs.writeFile("data/matches.json", JSON.stringify({
  matches,
  count: matches.length,
  sources: ["TheSportsDB"],
  generated_at: new Date().toISOString(),
  errors,
  coverage_note: "Calendriers des ligues configurées. Une source indisponible ne produit aucune rencontre inventée."
}, null, 2) + "\n");
console.log(`Wrote ${matches.length} verified fixtures; source errors: ${errors.length}`);
