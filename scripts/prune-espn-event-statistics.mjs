import fs from "node:fs/promises";

const matches = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
const cache = JSON.parse(await fs.readFile("data/espn-event-statistics.json", "utf8"));
const now = Date.now();
const horizon = now + 14 * 24 * 60 * 60 * 1000;
const football = new Map([
  ["English Premier League","eng.1"],["Premier League 2026/2027","eng.1"],["English Championship","eng.2"],
  ["Scottish Premiership","sco.1"],["German Bundesliga","ger.1"],["1. Fußball-Bundesliga 2026/2027","ger.1"],
  ["Italian Serie A","ita.1"],["French Ligue 1","fra.1"],["Spanish La Liga","esp.1"],["Dutch Eredivisie","ned.1"],
  ["Eredivisie 2026/2027","ned.1"],["Belgian Pro League","bel.1"],["UEFA Champions League","uefa.champions"],
  ["Champions League 2026/2027","uefa.champions"],["UEFA Europa League","uefa.europa"],["Europa League 2026/27","uefa.europa"],
  ["MLS","usa.1"],["Liga MX","mex.1"],["Brazilian Serie A","bra.1"],["Argentine Primera División","arg.1"],
  ["Portuguese Primeira Liga","por.1"],["Turkish Süper Lig","tur.1"],["Saudi Pro League","ksa.1"],
  ["Australian A-League Men","aus.1"],["Italian Serie B","ita.2"],["National League","eng.5"],
  ["English League Championship","eng.2"],["Championship","eng.2"],["Scottish Premier League","sco.1"],
  ["Premier League","eng.1"],["Ligue 1","fra.1"],["Serie A","ita.1"],["Primera Division","esp.1"],["Primeira Liga","por.1"]
]);
const basketball = new Map([["NBA","nba"],["NCAA Men's Basketball","mens-college-basketball"]]);
const needed = new Set();
for (const match of matches.matches || []) {
  const kickoff = Date.parse(match.date || "");
  if (!Number.isFinite(kickoff) || kickoff < now || kickoff > horizon) continue;
  const slug = match.sport === "football" ? football.get(match.competition)
    : match.sport === "basketball" ? basketball.get(match.competition) : null;
  if (!slug) continue;
  const sections = match.sport === "football" ? (match.recent_results || []) : [
    ...(match.basketball_analysis?.home?.recent_results || []),
    ...(match.basketball_analysis?.away?.recent_results || [])
  ];
  for (const section of sections) for (const result of section.results || []) {
    const id = String(result.event_id || "");
    if (/^\d+$/.test(id) && String(result.source || "").toLowerCase() === "espn") {
      needed.add([match.sport, slug, id].join("|"));
    }
  }
}
const before = Object.keys(cache.events || {}).length;
for (const key of Object.keys(cache.events || {})) if (!needed.has(key)) delete cache.events[key];
const after = Object.keys(cache.events || {}).length;
cache.pruned_at = new Date(now).toISOString();
cache.pruned_entries = (cache.pruned_entries || 0) + (before - after);
await fs.writeFile("data/espn-event-statistics.json", JSON.stringify(cache) + "\n");
console.log("ESPN cache cleanup:", before, "entries ->", after, "entries; removed", before - after, "unreferenced entries.");
