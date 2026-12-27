import fs from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildEventPredictionMarkets } from "./event-prediction-markets.mjs";

const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); } catch { return fallback; }
};
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "");
const validUrl = value => { try { return ["http:", "https:"].includes(new URL(String(value)).protocol); } catch { return false; } };
const METRICS = {
  football: ["totalShots","shotsOnTarget","shotPct","crossPct","tacklePct","effectiveClearance","wonCorners","foulsCommitted","yellowCards","redCards","offsides","saves","possessionPct","totalTackles","interceptions","blockedShots","totalPasses","accuratePasses","passPct","totalCrosses","accurateCrosses","totalClearance","effectiveTackles","totalLongBalls","accurateLongBalls","longballPct","penaltyKickShots","penaltyKickGoals","firstHalfGoals","secondHalfGoals"],
  basketball: ["fieldGoalPct","threePointFieldGoalPct","freeThrowPct","totalRebounds","offensiveRebounds","defensiveRebounds","assists","steals","blocks","turnovers","pointsInPaint","fastBreakPoints","fouls"]
};
const ALIASES = new Map(Object.entries({
  totalShots:["totalshots","shots","shots_total","shotsontargetplusofftarget"],
  shotsOnTarget:["shotsontarget","ontarget","shots_on_target","shotsontargettotal"],
  wonCorners:["woncorners","corners","cornerkicks","corner_kicks"],
  foulsCommitted:["foulscommitted","fouls","fouls_committed"],
  yellowCards:["yellowcards","yellow_cards"],
  redCards:["redcards","red_cards"],
  offsides:["offsides","offside"],
  saves:["saves","goalkeepersaves"],
  possessionPct:["possession","possessionpct","possession_percentage","ballpossession"],
  totalTackles:["totaltackles","tackles","total_tackles"],
  interceptions:["interceptions"],
  blockedShots:["blockedshots","blocked_shots"],
  totalPasses:["totalpasses","passes","passes_total"],
  accuratePasses:["accuratepasses","passesaccurate","passes_completed"],
  passPct:["passpct","pass_accuracy","passes_accuracy"],
  longballPct:["longballpct","long_ball_accuracy","longballs_accuracy"],
  shotPct:["shotpct","shot_accuracy","shots_on_target_pct"],
  crossPct:["crosspct","cross_accuracy"],
  tacklePct:["tacklepct","tackle_accuracy"],
  effectiveClearance:["effectiveclearance","effective_clearances"],
  totalCrosses:["totalcrosses","crosses"],
  accurateCrosses:["accuratecrosses","crossesaccurate"],
  totalClearance:["totalclearance","clearances"],
  effectiveTackles:["effectivetackles","tackles_won"],
  totalLongBalls:["totallongballs","longballs"],
  accurateLongBalls:["accuratelongballs","longballsaccurate"],
  fieldGoalPct:["fieldgoalpct","fg_pct","field_goal_pct","field goals","fieldgoal","field_goal"],
  threePointFieldGoalPct:["threepointfieldgoalpct","tp_pct","three_point_field_goal_pct","3-pointers","three pointers","3pt"],
  freeThrowPct:["freethrowpct","ft_pct","free_throw_pct","free throws","free throw"],
  totalRebounds:["totalrebounds","reb","rebounds","total rebounds"],
  offensiveRebounds:["offensiverebounds","oreb"],
  defensiveRebounds:["defensiverebounds","dreb"],
  assists:["assists","ast"],
  steals:["steals","stl"],
  blocks:["blocks","blk"],
  turnovers:["turnovers","tov"],
  pointsInPaint:["pointsinpaint","pts_paint"],
  fastBreakPoints:["fastbreakpoints","pts_fastbreak"],
  fouls:["fouls","pf"]
}).flatMap(([canonical, aliases]) => aliases.map(alias => [normalize(alias), canonical])));
const canonicalMetric = (name, sport) => {
  const raw = String(name || "");
  const key = normalize(raw);
  if (!key) return null;
  if (key === "fouls") return sport === "football" ? "foulsCommitted" : "fouls";
  return ALIASES.get(key) || (METRICS.football.includes(raw) || METRICS.basketball.includes(raw) ? raw : key);
};

function allEvents(caches) {
  const events = [];
  for (const cache of caches) {
    for (const event of Object.values(cache?.events || {})) events.push(event);
  }
  return events;
}
const statNumber = (raw, metric) => {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const text = String(raw).trim().replace(/,/g, "");
  const ratio = text.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (ratio && ["fieldGoalPct","threePointFieldGoalPct","freeThrowPct"].includes(metric)) {
    const made = Number(ratio[1]), attempted = Number(ratio[2]);
    return attempted > 0 ? Number((made / attempted * 100).toFixed(2)) : null;
  }
  const value = Number(text.replace("%",""));
  return Number.isFinite(value) ? value : null;
};
export function sportScoreBasketballEvents(matches = []) {
  const output = [];
  for (const match of matches) {
    if (match?.sport !== "basketball" || match.status !== "finished" || !Number.isFinite(Date.parse(match.date || ""))) continue;
    const detail = match.sportscore_match_data || {};
    const stats = Array.isArray(detail.stats) ? detail.stats : Array.isArray(detail.statistics) ? detail.statistics : [];
    const retrievedAt = match.sportscore_detail_fetched_at || detail._expert_coupon_retrieved_at;
    if (!stats.length || !Number.isFinite(Date.parse(retrievedAt || ""))) continue;
    const teams = ["home","away"].map(side => ({
      name: match[side],
      statistics: stats.map(row => {
        const name = row.label || row.name || row.type || "";
        const metric = canonicalMetric(name, "basketball");
        const value = statNumber(row[side] ?? row[side + "_value"] ?? row.value, metric);
        return { name, value };
      }).filter(row => row.name && row.value !== null)
    })).filter(team => team.name);
    if (!teams.length) continue;
    output.push({
      id: "sportscore-basketball:" + String(match.sportscore_match_id || match.id),
      sport: "basketball", date: match.date, retrieved_at: retrievedAt,
      status: "available", source: "SportScore",
      source_url: match.source_url || "https://sportscore.com/",
      teams
    });
  }
  return output;
}
export function buildMatchStatistics(matchesData, cache, now = Date.now(), additionalCaches = [], sportScoreMatches = []) {
  const caches = [cache, ...additionalCaches];
  const events = [...allEvents(caches), ...sportScoreBasketballEvents(sportScoreMatches)].filter(e => e?.status === "available" &&
    METRICS[e.sport] && Number.isFinite(Date.parse(e.date)) &&
    Number.isFinite(Date.parse(e.retrieved_at)) && Date.parse(e.retrieved_at) <= now &&
    validUrl(e.source_url) && Array.isArray(e.teams));
  const fixtures = (Array.isArray(matchesData?.matches) ? matchesData.matches : [])
    .filter(m => m?.id != null && METRICS[m.sport] && Number.isFinite(Date.parse(m.date)) &&
      Date.parse(m.date) > now && Date.parse(m.date) <= now + 14 * 24 * 3600000);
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
      const selected = rows; // Use every verified prior event; no artificial sample-size cap.
      const averages = {};
      const allMetricNames = new Set(metricNames);
      for (const row of selected) for (const stat of row.team.statistics || []) {
        const key = canonicalMetric(stat.name || stat.label, fixture.sport);
        if (key) allMetricNames.add(key);
      }
      for (const key of allMetricNames) {
        const values = selected.flatMap(row => (row.team.statistics || [])
          .filter(s => canonicalMetric(s.name || s.label, fixture.sport) === key)
          .map(s => s.value ?? Number(s.display_value))
          .filter(v => typeof v === "number" && Number.isFinite(v)));
        if (values.length) averages[key] = {
          average: Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2)),
          sample_size: values.length
        };
      }
      return {
        sample_size: selected.length,
        metrics: averages,
        latest_event: selected[0]?.event.date || null,
        sources: [...new Set(selected.map(row => row.event.source || "unknown"))],
        source_count: new Set(selected.map(row=>row.event.source_url)).size,
        source_urls: [...new Set(selected.map(row=>row.event.source_url))].slice(0,5)
      };
    };
    const home = teamSummary(fixture.home);
    const away = teamSummary(fixture.away);
    const fixtureDetail = fixture.sportscore_match_data || fixture.match_statistics || null;
    output[String(fixture.id)] = {
      match_id: String(fixture.id), sport: fixture.sport,
      home, away,
      ...(fixtureDetail ? { fixture_detail: fixtureDetail, fixture_detail_source: "SportScore" } : {}),
      event_prediction_markets: buildEventPredictionMarkets(home, away),
      generated_at: new Date(now).toISOString(),
      sources_used: [...new Set([...home.sources, ...away.sources, ...(fixtureDetail ? ["SportScore"] : [])])],
      policy: "Moyennes descriptives de tous les événements vérifiés disponibles avant le coup d'envoi, sans plafond artificiel de matchs ni seuil minimum de statistiques; ESPN, SportAPI.ai et les box scores SportScore sont combinés lorsqu'ils fournissent des statistiques réelles. Les échantillons restent indiqués. Les pourcentages sont calculés uniquement à partir des valeurs publiées par la source. Aucune valeur n'est inventée."
    };
  }
  return {schema_version:1,generated_at:new Date(now).toISOString(),provider:"ESPN + SportAPI.ai + SportScore when verified data exists",fixtures:output};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [matches,espnCache,sportApiCache,sportScoreCache] = await Promise.all([
    read("data/matches.json",{matches:[]}),
    read("data/espn-event-statistics.json",{events:{}}),
    read("data/sportapi-team-statistics.json",{events:{}}),
    read("data/sportscore-basketball-cache.json",{matches:[]})
  ]);
  const result=buildMatchStatistics(matches,espnCache,Date.now(),[sportApiCache],sportScoreCache.matches||[]);
  await fs.writeFile("data/match-statistics.json",JSON.stringify(result)+"\n");
  console.log("Multi-source match statistics:",Object.keys(result.fixtures).length,"fixtures.");
}
