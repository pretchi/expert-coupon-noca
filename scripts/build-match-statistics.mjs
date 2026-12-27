import fs from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildEventPredictionMarkets } from "./event-prediction-markets.mjs";

const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); } catch { return fallback; }
};
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const validUrl = value => { try { return ["http:", "https:"].includes(new URL(String(value)).protocol); } catch { return false; } };
const METRICS = {
  football: ["totalShots","shotsOnTarget","wonCorners","foulsCommitted","yellowCards","redCards","offsides","saves","possessionPct","totalTackles","interceptions","blockedShots","totalPasses","accuratePasses","passPct","totalCrosses","accurateCrosses","totalClearance","effectiveTackles","totalLongBalls","accurateLongBalls","longballPct","penaltyKickShots","penaltyKickGoals","firstHalfGoals","secondHalfGoals"],
  basketball: ["fieldGoalPct","threePointFieldGoalPct","freeThrowPct","totalRebounds","offensiveRebounds","defensiveRebounds","assists","steals","blocks","turnovers","pointsInPaint","fastBreakPoints","fouls"]
};
export function buildMatchStatistics(matchesData, cache, now = Date.now()) {
  const fixtures = (Array.isArray(matchesData?.matches) ? matchesData.matches : [])
    .filter(m => m?.id != null && METRICS[m.sport] && Number.isFinite(Date.parse(m.date)) &&
      Date.parse(m.date) > now && Date.parse(m.date) <= now + 14 * 24 * 3600000);
  const events = Object.values(cache?.events || {}).filter(e => e?.status === "available" &&
    METRICS[e.sport] && Number.isFinite(Date.parse(e.date)) &&
    Number.isFinite(Date.parse(e.retrieved_at)) && Date.parse(e.retrieved_at) <= now &&
    validUrl(e.source_url) && Array.isArray(e.teams));
  const output = {};
  for (const fixture of fixtures) {
    const kickoff = Date.parse(fixture.date), metricNames = METRICS[fixture.sport];
    const teamSummary = teamName => {
      const target = normalize(teamName);
      const rows = [];
      for (const event of events) {
        const date = Date.parse(event.date);
        if (event.sport !== fixture.sport || date >= kickoff) continue;
        const team = event.teams.find(t => normalize(t.name) === target);
        if (!team) continue;
        rows.push({event, team});
      }
      rows.sort((a,b) => Date.parse(b.event.date)-Date.parse(a.event.date));
      const selected = rows.slice(0,5);
      const averages = {};
      for (const key of metricNames) {
        const values = selected.map(row => row.team.statistics?.find(s => s.name === key)?.value)
          .filter(v => typeof v === "number" && Number.isFinite(v));
        if (values.length) averages[key] = {
          average: Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2)),
          sample_size: values.length
        };
      }
      return {
        sample_size: selected.length,
        metrics: averages,
        latest_event: selected[0]?.event.date || null,
        source_count: new Set(selected.map(row=>row.event.source_url)).size,
        source_urls: [...new Set(selected.map(row=>row.event.source_url))].slice(0,5)
      };
    };
    const home = teamSummary(fixture.home);
    const away = teamSummary(fixture.away);
    output[String(fixture.id)] = {
      match_id: String(fixture.id), sport: fixture.sport,
      home, away,
      event_prediction_markets: buildEventPredictionMarkets(home, away),
      generated_at: new Date(now).toISOString(),
      policy: "Moyennes descriptives des cinq derniers événements ESPN disponibles avant le coup d'envoi, pour les rencontres des 14 prochains jours; aucune valeur n'est extrapolée."
    };
  }
  return {schema_version:1,generated_at:new Date(now).toISOString(),provider:"ESPN public event summaries",fixtures:output};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [matches,cache] = await Promise.all([
    read("data/matches.json",{matches:[]}),read("data/espn-event-statistics.json",{events:{}})
  ]);
  const result=buildMatchStatistics(matches,cache);
  await fs.writeFile("data/match-statistics.json",JSON.stringify(result)+"\n");
  console.log("Compact match statistics:",Object.keys(result.fixtures).length,"fixtures.");
}
