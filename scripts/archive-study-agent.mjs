import fs from "node:fs/promises";

const now = new Date();
const isoNow = now.toISOString();
const readJson = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const finiteScore = value => {
  if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0 ? value : null;
  if (typeof value !== "string" || !/^\\d+$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return Number.isSafeInteger(parsed) ? parsed : null;
};
const validUrl = value => {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:"; }
  catch { return false; }
};
const sourceUrl = match => [
  match.source_url,
  ...(Array.isArray(match.source_urls) ? match.source_urls : []),
  ...(Array.isArray(match.source_records) ? match.source_records.map(item => item?.source_url || item?.url) : [])
].find(validUrl) || null;
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const archiveIndex = await readJson("data/archive/index.json", { years: [], total_archived: 0 });
const years = Array.isArray(archiveIndex.years) ? archiveIndex.years : [];
const archived = [];
for (const year of years) {
  if (!/^data\\/archive\\/matches-\\d{4}\\.json$/.test(String(year.file || ""))) continue;
  const payload = await readJson(year.file, null);
  if (Array.isArray(payload?.matches)) archived.push(...payload.matches);
}
const seen = new Set();
const uniqueArchive = archived.filter(match => {
  const key = String(match.id || [match.sport, match.home, match.away, match.date].join("|"));
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});
const finished = uniqueArchive.filter(match => match.status === "finished" && match.archive_status === "finished");
const usableArchive = [];
const missingScore = [];
const missingSource = [];
for (const match of finished) {
  const url = sourceUrl(match);
  const home = finiteScore(match.home_score);
  const away = finiteScore(match.away_score);
  if (!url) missingSource.push(match);
  if (home === null || away === null) missingScore.push(match);
  if (!url || !match.verified_at || home === null || away === null) continue;
  usableArchive.push({
    match_id: String(match.id),
    sport: match.sport || "unknown",
    competition: match.competition || null,
    date: match.date,
    home: match.home,
    away: match.away,
    home_score: home,
    away_score: away,
    source: match.source || null,
    source_url: url,
    verified_at: match.verified_at,
    archive_status: match.archive_status
  });
}
const bySport = {};
const byCompetition = {};
const teamMap = new Map();
const addTeamResult = (name, opponent, scored, conceded, date, sport, competition, source, sourceUrlValue, dataset) => {
  if (!name || !opponent || !Number.isFinite(scored) || !Number.isFinite(conceded) || !Number.isFinite(Date.parse(date || "")) || !validUrl(sourceUrlValue)) return;
  const key = normalize(name);
  if (!key) return;
  const team = teamMap.get(key) || { name, sport, matches: [], sources: new Set(), competitions: new Set() };
  if (team.sport !== sport) team.sport = "multi-sport";
  team.matches.push({ date, opponent, goals_for: scored, goals_against: conceded, outcome: scored > conceded ? "W" : scored < conceded ? "L" : "D", competition: competition || null, source: source || null, source_url: sourceUrlValue, dataset });
  team.sources.add(source || new URL(sourceUrlValue).hostname);
  if (competition) team.competitions.add(competition);
  teamMap.set(key, team);
};
for (const match of usableArchive) {
  const sport = String(match.sport || "unknown");
  bySport[sport] = (bySport[sport] || 0) + 1;
  if (match.competition) byCompetition[match.competition] = (byCompetition[match.competition] || 0) + 1;
  addTeamResult(match.home, match.away, match.home_score, match.away_score, match.date, sport, match.competition, match.source, match.source_url, "confirmed_archive");
  addTeamResult(match.away, match.home, match.away_score, match.home_score, match.date, sport, match.competition, match.source, match.source_url, "confirmed_archive");
}
const knowledge = await readJson("data/match-knowledge.json", { teams: {} });
let reusableRecentResults = 0;
for (const team of Object.values(knowledge.teams || {})) {
  const results = Array.isArray(team.last_results) ? team.last_results : [];
  for (const result of results) {
    if (!result.verified_at || !validUrl(result.source_url)) continue;
    const gf = finiteScore(result.goals_for), ga = finiteScore(result.goals_against);
    if (gf === null || ga === null) continue;
    const before = teamMap.get(normalize(team.name))?.matches.length || 0;
    addTeamResult(result.team || team.name, result.opponent, gf, ga, result.date, result.sport || (team.sports || [])[0] || "unknown", result.competition, result.source, result.source_url, "verified_recent_knowledge");
    const after = teamMap.get(normalize(team.name))?.matches.length || 0;
    if (after > before) reusableRecentResults++;
  }
}
const teamProfiles = [...teamMap.values()].map(team => {
  const matches = team.matches.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const wins = matches.filter(item => item.outcome === "W").length;
  const draws = matches.filter(item => item.outcome === "D").length;
  const losses = matches.filter(item => item.outcome === "L").length;
  const archiveMatches = matches.filter(item => item.dataset === "confirmed_archive").length;
  const recent = matches.slice(0, 10);
  return {
    name: team.name,
    sport: team.sport,
    verified_matches: matches.length,
    archived_verified_matches: archiveMatches,
    recent_10: { sample: recent.length, wins: recent.filter(item => item.outcome === "W").length, draws: recent.filter(item => item.outcome === "D").length, losses: recent.filter(item => item.outcome === "L").length, form: recent.map(item => item.outcome).join("") },
    goals: { for: matches.reduce((sum, item) => sum + item.goals_for, 0), against: matches.reduce((sum, item) => sum + item.goals_against, 0), average_for: matches.length ? Number((matches.reduce((sum, item) => sum + item.goals_for, 0) / matches.length).toFixed(3)) : null, average_against: matches.length ? Number((matches.reduce((sum, item) => sum + item.goals_against, 0) / matches.length).toFixed(3)) : null },
    competitions: [...team.competitions],
    sources: [...team.sources],
    last_results: matches.slice(0, 10)
  };
}).sort((a, b) => b.verified_matches - a.verified_matches);
const ledger = await readJson("data/prediction-ledger.json", { settled: [], summary: {} });
const settled = Array.isArray(ledger.settled) ? ledger.settled : [];
const statKeys = ["brier_score_1x2", "log_loss"];
const predictionEvaluation = {
  settled_predictions: settled.length,
  accuracy_percent: ledger.summary?.accuracy_percent ?? null,
  mean_brier_score_1x2: ledger.summary?.mean_brier_score_1x2 ?? null,
  mean_log_loss: ledger.summary?.mean_log_loss ?? null,
  policy: "Constat uniquement ; aucune modification automatique des paramètres du simulateur."
};
const report = {
  schema_version: 1,
  agent: "archive-research-agent",
  generated_at: isoNow,
  mode: "read_only_evidence_research",
  objective: "Transformer les archives et l'historique sportif vérifié en mémoire réutilisable, sans assimiler les statuts incertains à des résultats finaux.",
  archive: {
    indexed_total: Number(archiveIndex.total_archived || uniqueArchive.length),
    unique_records_loaded: uniqueArchive.length,
    years: years.map(item => ({ year: item.year, count: item.count, file: item.file })),
    explicitly_finished: finished.length,
    past_result_unconfirmed: uniqueArchive.filter(match => match.archive_status === "past_result_unconfirmed").length,
    finished_with_verified_numeric_score_and_source: usableArchive.length,
    finished_missing_score: missingScore.length,
    finished_missing_source: missingSource.length,
    usable_by_sport: bySport,
    usable_by_competition: byCompetition,
    event_statistics_coverage: {
      matches_with_detailed_statistics: usableArchive.filter(match => match.statistics && Object.keys(match.statistics).length).length,
      note: "Les statistiques d'événements ne sont pas supposées présentes lorsqu'elles ne figurent pas dans les données."
    }
  },
  reusable_knowledge: {
    verified_team_profiles: teamProfiles.length,
    verified_recent_results_added: reusableRecentResults,
    team_profiles: teamProfiles,
    source_policy: "Chaque résultat réutilisable conserve son URL et sa date de vérification. Les lignes non vérifiées ou sans score exploitable sont exclues."
  },
  prediction_evaluation: predictionEvaluation,
  findings: [
    usableArchive.length === 0
      ? "Aucun match archivé ne contient actuellement à la fois un score numérique final, un statut finished, une preuve URL et une date de vérification ; les archives seules ne peuvent donc pas encore servir à entraîner ou calibrer le simulateur."
      : `${usableArchive.length} résultats archivés possèdent un score final numérique et une preuve de source exploitable.`,
    missingScore.length
      ? `${missingScore.length} rencontres marquées terminées ne contiennent pas de score numérique ; elles ne sont pas utilisées comme résultats d'apprentissage.`
      : "Aucun score final manquant détecté parmi les rencontres explicitement terminées.",
    `${reusableRecentResults} résultats récents vérifiés de la banque de connaissances sont disponibles séparément pour l'étude de forme des équipes.`
  ],
  safeguards: [
    "Exclure archive_status=past_result_unconfirmed de toute étude de résultat.",
    "Ne jamais déduire un score final du simple dépassement de l'heure de coup d'envoi.",
    "Ne jamais transformer une donnée manquante en zéro.",
    "Conserver sport, compétition, date, source et URL pour chaque observation.",
    "Aucune mise à jour automatique des poids ou probabilités du simulateur."
  ],
  next_research_tasks: [
    "Améliorer la collecte et l'archivage des scores finaux, notamment pour les rencontres OpenLigaDB.",
    "Récupérer les statistiques détaillées d'événements uniquement auprès de sources qui les publient réellement.",
    "Étendre les profils historiques aux sports pour lesquels des résultats structurés vérifiés sont disponibles.",
    "Évaluer les prévisions avant toute proposition de modification du simulateur."
  ]
};
const outputPath = "data/archive-study.json";
await fs.writeFile(outputPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  agent: report.agent,
  archive_records: uniqueArchive.length,
  explicitly_finished: finished.length,
  verified_scored_archive_records: usableArchive.length,
  missing_final_scores: missingScore.length,
  reusable_verified_recent_results: reusableRecentResults,
  team_profiles: teamProfiles.length,
  prediction_evaluation: predictionEvaluation
}, null, 2));
