import fs from "node:fs/promises";

const index = JSON.parse(await fs.readFile("data/archive/index.json", "utf8"));
let ledger = { pending: {}, settled: {}, summary: {} };
try { ledger = JSON.parse(await fs.readFile("data/prediction-ledger.json", "utf8")); } catch {}
const now = new Date().toISOString();
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const finiteScore = (value, sport) => {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  // Cricket scorecards may publish runs/wickets (for example 152/7).
  // Only the runs component is a comparable team score; wickets remain separate data.
  if (sport === "cricket") {
    const cricket = text.match(/^(\d+)(?:\/\d+)?(?:\s|$)/);
    return cricket ? Number(cricket[1]) : null;
  }
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : null;
};
const validUrl = value => {
  try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:"; }
  catch { return false; }
};
const sourceProof = match => {
  const records = Array.isArray(match.source_records) ? match.source_records : [];
  const record = records.find(item => validUrl(item.source_url || item.url) && Date.parse(item.verified_at || ""));
  if (record) return { source: record.source || match.source || "unknown", url: record.source_url || record.url,
    verified_at: record.verified_at, license: record.license || null };
  if (validUrl(match.source_url) && Date.parse(match.verified_at || ""))
    return { source: match.source || "unknown", url: match.source_url, verified_at: match.verified_at, license: null };
  return null;
};
const scoreFrom = match => {
  const rows = Array.isArray(match.openligadb_results) ? match.openligadb_results : [];
  const finals = rows.filter(row =>
    /after90minutes|afterextratime|penaltyshootout/i.test(String(row.resultTypeKind || "")) ||
    /endresult|final result|full time|endergebnis/i.test(String(row.resultName || "")))
    .sort((a,b) => Number(a.resultOrderID || 0) - Number(b.resultOrderID || 0));
  const final = finals.at(-1);
  if (final) {
    const home = finiteScore(final.pointsTeam1, match.sport), away = finiteScore(final.pointsTeam2, match.sport);
    if (home !== null && away !== null) return { home, away, method: "source_final_score" };
  }
  const home = finiteScore(match.home_score, match.sport), away = finiteScore(match.away_score, match.sport);
  return home !== null && away !== null ? { home, away, method: "source_numeric_score" } : null;
};
const halfTimeFrom = match => {
  const row = (match.openligadb_results || []).find(item =>
    /halftime/i.test(String(item.resultTypeKind || "")) || /halbzeit|half.?time/i.test(String(item.resultName || "")));
  if (!row) return null;
  const home = finiteScore(row.pointsTeam1, match.sport), away = finiteScore(row.pointsTeam2, match.sport);
  return home !== null && away !== null ? { home, away } : null;
};
const teams = {}, headToHead = {}, competitions = {}, sports = {}, sourceCounts = {}, scorerCounts = {};
const retrievalIndex = [];
const coverage = { archive_records_read: 0, explicitly_finished: 0, verified_finished: 0,
  rejected_unconfirmed: 0, rejected_without_source: 0, rejected_without_score: 0, rejected_invalid_date: 0,
  matches_with_half_time: 0, matches_with_goal_events: 0, matches_with_named_scorers: 0 };
const seen = new Set();
for (const yearInfo of (index.years || [])) {
  if (!/^data\/archive\/matches-\d{4}\.json$/.test(String(yearInfo.file || ""))) continue;
  let data;
  try { data = JSON.parse(await fs.readFile(yearInfo.file, "utf8")); } catch { continue; }
  for (const match of (Array.isArray(data.matches) ? data.matches : [])) {
    coverage.archive_records_read++;
    const id = String(match.id || [match.sport, match.home, match.away, match.date].join("|"));
    if (seen.has(id)) continue;
    seen.add(id);
    const sourceUrls = [
      ...(Array.isArray(match.source_records) ? match.source_records.map(item => item?.source_url || item?.url) : []),
      match.source_url,
      ...(Array.isArray(match.source_urls) ? match.source_urls : [])
    ].filter(validUrl);
    const searchRow = {
      match_id: id, year: Number(yearInfo.year), file: yearInfo.file,
      sport: match.sport || "unknown", competition: match.competition || null,
      date: match.date || null, home: match.home || null, away: match.away || null,
      status: match.status || "unknown", archive_status: match.archive_status || "unknown",
      home_score: match.home_score ?? null, away_score: match.away_score ?? null,
      source_urls: [...new Set(sourceUrls)], verified_result: false
    };
    retrievalIndex.push(searchRow);
    if (match.archive_status !== "finished" || !(match.status === "finished" || match.match_is_finished === true)) {
      coverage.rejected_unconfirmed++;
      continue;
    }
    coverage.explicitly_finished++;
    if (!Number.isFinite(Date.parse(match.date || "")) || Date.parse(match.date || "") === 0) {
      coverage.rejected_invalid_date++;
      continue;
    }
    const proof = sourceProof(match);
    if (!proof) { coverage.rejected_without_source++; continue; }
    const score = scoreFrom(match);
    if (!score) { coverage.rejected_without_score++; continue; }
    if (!match.home || !match.away || !Number.isFinite(Date.parse(match.date || ""))) continue;
    coverage.verified_finished++;
    searchRow.verified_result = true;
    const sport = match.sport || "unknown";
    sports[sport] = (sports[sport] || 0) + 1;
    const competition = match.competition || "unknown";
    competitions[competition] = (competitions[competition] || 0) + 1;
    sourceCounts[proof.source] = (sourceCounts[proof.source] || 0) + 1;
    const halftime = halfTimeFrom(match);
    const goals = Array.isArray(match.openligadb_goals) ? match.openligadb_goals : [];
    if (halftime) coverage.matches_with_half_time++;
    if (goals.length) coverage.matches_with_goal_events++;
    if (goals.some(goal => String(goal.goalGetterName || "").trim())) coverage.matches_with_named_scorers++;
    const base = { event_id: id, date: match.date, sport, competition: match.competition || null,
      source: proof.source, source_url: proof.url, verified_at: proof.verified_at, license: proof.license };
    for (const [name, opponent, venue, gf, ga, htFor, htAgainst] of [
      [match.home, match.away, "home", score.home, score.away, halftime?.home ?? null, halftime?.away ?? null],
      [match.away, match.home, "away", score.away, score.home, halftime?.away ?? null, halftime?.home ?? null]
    ]) {
      const key = `${sport}:${normalize(name)}`;
      if (!key) continue;
      const team = teams[key] || { id: key, name, sport, sports: [sport], competitions: [], archive_matches: 0,
        wins: 0, draws: 0, losses: 0, score_for: 0, score_against: 0, last_results: [], last_matches: [], form_by_sport: {} };
      if (!team.sports.includes(sport)) team.sports.push(sport);
      if (match.competition && !team.competitions.includes(match.competition)) team.competitions.push(match.competition);
      const outcome = gf > ga ? "W" : gf < ga ? "L" : "D";
      team.archive_matches++;
      team.score_for += gf; team.score_against += ga;
      team[outcome === "W" ? "wins" : outcome === "D" ? "draws" : "losses"]++;
      team.last_results.push({ ...base, team: name, opponent, venue, score_for: gf, score_against: ga,
        goals_for: sport === "football" ? gf : null, goals_against: sport === "football" ? ga : null,
        halftime_goals_for: htFor, halftime_goals_against: htAgainst, result: outcome, archived: true });
      team.last_results.sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
      team.last_results = team.last_results.slice(0, 30);
      if (sport === "football") {
        team.last_matches.push({
          match_id: id, event_id: id, date: match.date, sport, team: name, opponent,
          goals_for: gf, goals_against: ga, outcome, result: outcome,
          competition: match.competition || null, source: proof.source,
          source_url: proof.url, verified_at: proof.verified_at
        });
        team.last_matches.sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
        team.last_matches = team.last_matches.slice(0, 20);
      }
      teams[key] = team;
    }
    const pair = `${sport}|${[normalize(match.home), normalize(match.away)].sort().join("|")}`;
    const h2h = headToHead[pair] || { teams: [match.home, match.away], played: 0, matches: [] };
    h2h.played++;
    h2h.matches.push({ ...base, home: match.home, away: match.away, home_score: score.home, away_score: score.away });
    h2h.matches.sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
    h2h.matches = h2h.matches.slice(0, 30);
    headToHead[pair] = h2h;
    for (const goal of goals) {
      const player = String(goal.goalGetterName || "").trim();
      if (!player) continue;
      const scorerKey = `${sport}:${normalize(player)}`;
      const scorer = scorerCounts[scorerKey] || { name: player, sport, goals: 0, matches: [], sources: [] };
      scorer.goals++;
      if (!scorer.matches.includes(id)) scorer.matches.push(id);
      if (!scorer.sources.includes(proof.source)) scorer.sources.push(proof.source);
      scorerCounts[scorerKey] = scorer;
    }
  }
}
for (const team of Object.values(teams)) {
  team.form_last_5 = team.last_matches.slice(0, 5).map(row => row.outcome).join("");
  team.form_by_sport = Object.fromEntries([...new Set(team.last_results.map(row => row.sport))].map(sport =>
    [sport, team.last_results.filter(row => row.sport === sport).slice(0, 5).map(row => row.result).join("")]));
  team.average_score_for = team.archive_matches ? Number((team.score_for / team.archive_matches).toFixed(3)) : null;
  team.average_score_against = team.archive_matches ? Number((team.score_against / team.archive_matches).toFixed(3)) : null;
  team.average_goals_for = team.sports.includes("football") ? team.average_score_for : null;
  team.average_goals_against = team.sports.includes("football") ? team.average_score_against : null;
  team.goals_for = team.sports.includes("football") ? team.score_for : null;
  team.goals_against = team.sports.includes("football") ? team.score_against : null;
}
const output = {
  schema_version: 1, agent_id: "archive-research-agent", generated_at: now,
  execution_mode: "deterministic_archive_research_not_autonomous_llm",
  policy: "Seules les rencontres explicitement terminées, avec score final et source horodatée, alimentent les historiques. Les statuts incertains sont exclus. Aucune statistique absente n'est estimée.",
  archive: { generated_at: index.generated_at || null, total_archived: Number(index.total_archived || 0), years: index.years || [] },
  coverage, sports, competitions, source_counts: sourceCounts, teams, head_to_head: headToHead,
  retrieval_index: retrievalIndex,
  scorers: Object.values(scorerCounts).sort((a,b) => b.goals - a.goals).slice(0, 500)
};
await fs.writeFile("data/archive-research.json", JSON.stringify(output, null, 2) + "\n");

const sourceRows = Object.entries(sourceCounts).sort((a, b) => b[1] - a[1]);
const sourceTotal = sourceRows.reduce((sum, [, count]) => sum + Number(count || 0), 0);
const pendingPredictions = Object.keys(ledger.pending || {}).length;
const settledPredictions = Object.keys(ledger.settled || {}).length;
const audit = {
  schema_version: 1,
  agent_id: "archive-research-agent",
  generated_at: now,
  execution_mode: "deterministic_archive_coverage_and_backtest_audit_not_autonomous_llm",
  archive_consistency: {
    index_generated_at: index.generated_at || null,
    total_in_index: Number(index.total_archived || 0),
    years: (index.years || []).map(item => ({ year: item.year, count: item.count }))
  },
  coverage: {
    records_read: coverage.archive_records_read,
    verified_finished: coverage.verified_finished,
    confirmed_score_records: coverage.verified_finished,
    finished_without_confirmed_score: coverage.rejected_without_score,
    teams_profiled: Object.keys(teams).length,
    competitions_indexed: Object.keys(competitions).length,
    head_to_head_pairs: Object.keys(headToHead).length,
    records_with_goal_events: coverage.matches_with_goal_events
  },
  source_coverage: {
    source_counts: Object.fromEntries(sourceRows),
    source_domains: sourceRows.length,
    dominant_source: sourceRows[0]?.[0] || null,
    dominant_source_share_percent: sourceTotal ? Math.round(sourceRows[0][1] / sourceTotal * 1000) / 10 : null
  },
  prediction_evaluation: {
    pending_predictions: pendingPredictions,
    settled_predictions: settledPredictions,
    accuracy_percent: ledger.summary?.accuracy_percent ?? null,
    mean_brier_score_1x2: ledger.summary?.mean_brier_score_1x2 ?? null,
    mean_log_loss: ledger.summary?.mean_log_loss ?? null,
    last_reconciliation_at: ledger.summary?.last_reconciliation_at || null,
    note: settledPredictions ? "Évaluation limitée aux prédictions rapprochées de scores finaux vérifiés." : "Aucune prédiction réglée à ce cycle; aucune performance ne peut être revendiquée."
  },
  findings: [
    coverage.rejected_without_score > 0 ? "Des rencontres terminées n'ont pas de score final exploitable et restent exclues des bilans." : "Aucune rencontre terminée sans score final exploitable détectée dans les données étudiées.",
    coverage.rejected_without_source > 0 ? "Certaines archives n'ont pas de source vérifiable et sont exclues." : "Toutes les entrées terminées retenues possèdent une source vérifiable.",
    settledPredictions ? "Des prédictions ont été évaluées à partir de résultats finaux vérifiés." : "L'évaluation prédictive reste en attente de résultats finaux vérifiés."
  ],
  policy: [
    "Les archives sans score final confirmé ne contribuent jamais aux bilans W/D/L.",
    "La couverture par source est mesurée; plusieurs URL d'un même fournisseur ne sont pas des sources indépendantes.",
    "Aucun ajustement automatique du simulateur sans backtest chronologique suffisant."
  ]
};
await fs.writeFile("data/archive-study.json", JSON.stringify(audit, null, 2) + "\n");
console.log("Archive research agent:", JSON.stringify({ coverage, teams: Object.keys(teams).length, head_to_head_pairs: Object.keys(headToHead).length, scorers: Object.keys(scorerCounts).length }));
