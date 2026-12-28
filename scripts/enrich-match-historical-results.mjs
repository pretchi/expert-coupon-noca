import fs from "node:fs/promises";
import { readIndexedJson } from "./indexed-match-store.mjs";

const matchesPath = "data/matches.json";
const openLigaPath = "data/openligadb-data.json";
const externalPath = "data/external-sports-knowledge.json";
const now = new Date();
const normalize = value => String(value || "").normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/\b(the|fc|afc|cf|sc|ac|club)\b/g, " ")
  .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); } catch { return fallback; }
};
const matchesData = await read(matchesPath, { matches: [] });
const matches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
const openLiga = await read(openLigaPath, { matches: [] });
const external = await readIndexedJson(externalPath).catch(() => read(externalPath, { team_results: [] }));
const history = [];
const historyCutoff = now.getTime() - 3 * 365 * 86400000;
const validScore = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const pushHistory = row => {
  if (!row || !["football", "basketball"].includes(row.sport)) return;
  const date = new Date(row.date || "");
  if (!Number.isFinite(date.getTime()) || date.getTime() < historyCutoff || date.getTime() > now.getTime() || !validScore(row.home_score) || !validScore(row.away_score)) return;
  const homeScore = Number(row.home_score);
  const awayScore = Number(row.away_score);
  if (!row.home || !row.away || normalize(row.home) === normalize(row.away)) return;
  history.push({
    sport: row.sport, date: date.toISOString(), home: String(row.home), away: String(row.away),
    home_score: homeScore, away_score: awayScore,
    competition: row.competition || null, event_id: String(row.event_id || row.id || ""),
    source: row.source || "Source historique", source_url: row.source_url || row.source_record_url || null
  });
};

// OpenLigaDB: use only confirmed finished games and the final/90-minute result.
for (const row of Array.isArray(openLiga.matches) ? openLiga.matches : []) {
  if (row.match_is_finished !== true && String(row.status).toLowerCase() !== "finished") continue;
  const results = Array.isArray(row.openligadb_results) ? row.openligadb_results : [];
  const finalRows = results.filter(item =>
    /after90minutes|afterextratime|penalt|final|endergebnis|full.?time/i.test(
      String(item.resultTypeKind || "") + " " + String(item.resultName || "") + " " + String(item.resultDescription || "")
    ));
  const final = finalRows.sort((a, b) => Number(a.resultOrderID || 0) - Number(b.resultOrderID || 0)).at(-1)
    || results.filter(item => Number.isFinite(Number(item.pointsTeam1)) && Number.isFinite(Number(item.pointsTeam2)))
      .sort((a, b) => Number(a.resultOrderID || 0) - Number(b.resultOrderID || 0)).at(-1);
  if (!final) continue;
  pushHistory({
    sport: row.sport, date: row.date, home: row.home, away: row.away,
    home_score: final.pointsTeam1, away_score: final.pointsTeam2,
    competition: row.competition, event_id: row.openligadb_match_id || row.id,
    source: "OpenLigaDB", source_url: row.source_url
  });
}

// Openly licensed historical datasets: only use rows carrying real scores and source provenance.
for (const row of Array.isArray(external.team_results) ? external.team_results : []) {
  pushHistory({
    sport: row.sport, date: row.date, home: row.home, away: row.away,
    home_score: row.home_score, away_score: row.away_score,
    competition: row.competition, event_id: row.id,
    source: row.source || "Archives sportives", source_url: row.source_url || row.source_record_url
  });
}

const uniqueHistory = new Map();
for (const row of history) {
  const key = [row.sport, row.event_id || "", row.date, normalize(row.home), normalize(row.away)].join("|");
  if (!uniqueHistory.has(key)) uniqueHistory.set(key, row);
}
const historicalRows = [...uniqueHistory.values()];

// Index verified history once by sport and normalized team. The previous
// implementation rescanned and resorted the full historical dataset twice
// for every upcoming fixture, which became quadratic as the archives grew.
const historyByTeam = new Map();
for (const row of historicalRows) {
  for (const teamName of [row.home, row.away]) {
    const key = `${row.sport}|${normalize(teamName)}`;
    if (!historyByTeam.has(key)) historyByTeam.set(key, []);
    const result = toTeamResult(row, teamName);
    if (result) historyByTeam.get(key).push(result);
  }
}
for (const rows of historyByTeam.values()) {
  rows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
function toTeamResult(row, teamName) {
  const isHome = normalize(row.home) === normalize(teamName);
  const isAway = normalize(row.away) === normalize(teamName);
  if (!isHome && !isAway) return null;
  const goalsFor = isHome ? row.home_score : row.away_score;
  const goalsAgainst = isHome ? row.away_score : row.home_score;
  return {
    sport: row.sport, event_id: row.event_id || null, date: row.date,
    opponent: isHome ? row.away : row.home,
    goals_for: goalsFor, goals_against: goalsAgainst,
    score_for: goalsFor, score_against: goalsAgainst,
    result: goalsFor > goalsAgainst ? "W" : goalsFor < goalsAgainst ? "L" : "D",
    venue: isHome ? "home" : "away",
    competition: row.competition, source: row.source, source_url: row.source_url,
    verified_at: row.verified_at || now.toISOString()
  };
}
const rate = (count, total) => total ? Math.round(count / total * 1000) / 10 : null;
const summarize = rows => {
  const valid = rows.filter(row => Number.isFinite(Number(row.goals_for)) && Number.isFinite(Number(row.goals_against)));
  if (!valid.length) return null;
  const wins = valid.filter(row => row.result === "W").length;
  const draws = valid.filter(row => row.result === "D").length;
  const losses = valid.filter(row => row.result === "L").length;
  const gf = valid.reduce((sum, row) => sum + Number(row.goals_for), 0);
  const ga = valid.reduce((sum, row) => sum + Number(row.goals_against), 0);
  const totalGoals = valid.map(row => Number(row.goals_for) + Number(row.goals_against));
  const last = valid.slice(0, 5);
  const lastWins = last.filter(row => row.result === "W").length;
  const lastDraws = last.filter(row => row.result === "D").length;
  const lastLosses = last.filter(row => row.result === "L").length;
  const split = venue => {
    const sample = valid.filter(row => row.venue === venue);
    const splitWins = sample.filter(row => row.result === "W").length;
    return { sample_size: sample.length, wins: splitWins, win_rate: rate(splitWins, sample.length) };
  };
  return {
    sample_size: valid.length, wins, draws, losses,
    form: valid.map(row => row.result).join(""),
    win_rate: rate(wins, valid.length),
    goals_for: gf, goals_against: ga, goal_difference: gf - ga,
    average_goals_for: Math.round(gf / valid.length * 100) / 100,
    average_goals_against: Math.round(ga / valid.length * 100) / 100,
    average_total_goals: Math.round(totalGoals.reduce((sum, value) => sum + value, 0) / valid.length * 100) / 100,
    points_per_match: Math.round((wins * 3 + draws) / valid.length * 100) / 100,
    clean_sheets: valid.filter(row => Number(row.goals_against) === 0).length,
    clean_sheet_rate: rate(valid.filter(row => Number(row.goals_against) === 0).length, valid.length),
    both_teams_scored_rate: rate(valid.filter(row => Number(row.goals_for) > 0 && Number(row.goals_against) > 0).length, valid.length),
    scoring_rate: rate(valid.filter(row => Number(row.goals_for) > 0).length, valid.length),
    over_1_5_rate: rate(totalGoals.filter(value => value > 1.5).length, valid.length),
    over_2_5_rate: rate(totalGoals.filter(value => value > 2.5).length, valid.length),
    over_3_5_rate: rate(totalGoals.filter(value => value > 3.5).length, valid.length),
    under_2_5_rate: rate(totalGoals.filter(value => value < 2.5).length, valid.length),
    last5: { sample_size: last.length, wins: lastWins, draws: lastDraws, losses: lastLosses,
      form: last.map(row => row.result).join(""), win_rate: rate(lastWins, last.length) },
    venue_split: { home: split("home"), away: split("away") }
  };
};

let attachedTeams = 0, attachedRows = 0;
for (const match of matches) {
  if (!["football", "basketball"].includes(String(match.sport || "").toLowerCase())) continue;
  const kickoff = Date.parse(match.date || "");
  if (!Number.isFinite(kickoff) || kickoff <= now.getTime()) continue;
  const byTeam = [];
  for (const side of ["home", "away"]) {
    const teamName = match[side];
    const indexedRows = historyByTeam.get(`${match.sport}|${normalize(teamName)}`) || [];
    const rows = indexedRows.filter(row => Date.parse(row.date) < kickoff).slice(0, 10);
    const existing = (Array.isArray(match.historical_team_results) ? match.historical_team_results : [])
      .find(item => normalize(item.team) === normalize(teamName));
    const merged = new Map();
    for (const row of [...rows, ...(existing?.results || [])]) {
      const key = [row.event_id || "", row.date || "", normalize(row.opponent)].join("|");
      if (!merged.has(key)) merged.set(key, row);
    }
    const results = [...merged.values()].sort((a, b) => Date.parse(b.date || 0) - Date.parse(a.date || 0)).slice(0, 10);
    if (results.length) {
      byTeam.push({ team: teamName, team_id: match[side + "_team_id"] || null,
        results, summary: summarize(results), sources: [...new Set(results.map(row => row.source).filter(Boolean))] });
      attachedRows += results.length;
    }
  }
  if (byTeam.length) {
    match.historical_team_results = byTeam;
    attachedTeams += byTeam.length;
    if (match.sport === "football") {
      const oldSections = Array.isArray(match.recent_results) ? match.recent_results : [];
      match.recent_results = ["home", "away"].map(side => {
        const teamName = match[side];
        const fresh = byTeam.find(item => normalize(item.team) === normalize(teamName));
        const old = oldSections.find(item => normalize(item.team) === normalize(teamName)) || {};
        if (!fresh && !old.results?.length) return null;
        const merged = new Map();
        for (const row of [...(fresh?.results || []), ...(old.results || [])]) {
          const key = [row.event_id || "", row.date || "", normalize(row.opponent)].join("|");
          if (!merged.has(key)) merged.set(key, row);
        }
        const results = [...merged.values()].sort((a, b) => Date.parse(b.date || 0) - Date.parse(a.date || 0)).slice(0, 10);
        return { ...old, team: teamName, team_id: match[side + "_team_id"] || old.team_id || null,
          results, summary: summarize(results) || old.summary || null };
      }).filter(Boolean);
    }
    match.historical_results_sources = [...new Set([
      ...(match.historical_results_sources || []),
      ...byTeam.flatMap(item => item.sources || [])
    ])];
  }
}
matchesData.matches = matches;
matchesData.generated_at = now.toISOString();
matchesData.historical_results_enrichment = {
  generated_at: now.toISOString(), historical_source_rows: historicalRows.length,
  upcoming_matches_enriched: matches.filter(match => Array.isArray(match.historical_team_results) && match.historical_team_results.length).length,
  team_histories_attached: attachedTeams, result_rows_attached: attachedRows,
  sources: ["OpenLigaDB", ...new Set((external.team_results || []).map(row => row.source).filter(Boolean))]
};
await fs.writeFile(matchesPath, JSON.stringify(matchesData, null, 2) + "\n");
console.log("Historical multi-source enrichment:", JSON.stringify(matchesData.historical_results_enrichment));
