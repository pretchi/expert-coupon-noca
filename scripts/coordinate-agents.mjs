import fs from "node:fs/promises";

const input = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
const matches = Array.isArray(input.matches) ? input.matches : [];
const now = new Date();
const generatedAt = now.toISOString();
const sports = ["football", "basketball", "tennis", "cricket"];
const messages = [];
const reports = [];
const DEEP_REVIEW_LIMIT = 30;
const DEEP_REVIEW_WINDOW_HOURS = 24 * 7;
const priorityQueue = matches
  .map(match => ({ match, kickoff: Date.parse(match.date) }))
  .filter(item => Number.isFinite(item.kickoff) && item.kickoff >= now.getTime() && item.kickoff <= now.getTime() + DEEP_REVIEW_WINDOW_HOURS * 60 * 60 * 1000)
  .sort((a, b) => a.kickoff - b.kickoff)
  .slice(0, DEEP_REVIEW_LIMIT);
const priorityById = new Map(priorityQueue.map((item, index) => [String(item.match.id), {
  rank: index + 1,
  hours_until_kickoff: Math.round((item.kickoff - now.getTime()) / 3600000 * 10) / 10
}]));

const addMessage = (from, to, type, matchId, content) => messages.push({
  id: `${messages.length + 1}`,
  from, to, type, match_id: matchId || null,
  created_at: generatedAt,
  content
});

function auditFixture(match) {
  const issues = [];
  if (!match.id) issues.push("Identifiant absent");
  if (!match.home || !match.away) issues.push("Équipe absente");
  if (!Number.isFinite(Date.parse(match.date))) issues.push("Date invalide");
  if (!match.competition) issues.push("Compétition absente");
  if ((!Array.isArray(match.sources) || !match.sources.length) && !match.source) issues.push("Source non tracée");
  if (!match.verified_at) issues.push("Date de vérification absente");
  if (match.home === match.away) issues.push("Équipes identiques");
  return issues;
}

for (const sport of sports) {
  const own = matches.filter(match => match.sport === sport);
  const agent = `${sport}-specialist`;
  let reviewed = 0;
  let needsData = 0;
  for (const match of own) {
    reviewed++;
    const issues = auditFixture(match);
    const hasRecentResults = Array.isArray(match.recent_results) && match.recent_results.length > 0;
    const hasStats = Boolean(match.statistics || match.team_statistics || match.xg);
    const hasLineups = Boolean(match.lineups || match.confirmed_lineups);
    const missingEvidence = [];
    if (!hasRecentResults) missingEvidence.push("résultats récents des deux équipes");
    if (!hasStats) missingEvidence.push("statistiques comparables des équipes");
    if (!hasLineups) missingEvidence.push("compositions confirmées");
    if (issues.length) missingEvidence.push("correction des métadonnées : " + issues.join(", "));
    if (missingEvidence.length) needsData++;
    const state = issues.length ? "fixture_to_verify" : (hasStats || hasRecentResults ? "partial_evidence" : "insufficient_sports_data");
    const finding = {
      match_id: match.id,
      sport,
      deep_review_selected: priorityById.has(String(match.id)),
      priority_rank: priorityById.get(String(match.id))?.rank ?? null,
      hours_until_kickoff: Number.isFinite(Date.parse(match.date)) ? Math.round((Date.parse(match.date) - now.getTime()) / 3600000 * 10) / 10 : null,
      agent,
      status: state,
      source_count: new Set([...(Array.isArray(match.sources) ? match.sources : []), ...(match.source ? [match.source] : [])]).size,
      available_evidence: {
        recent_results: hasRecentResults,
        team_statistics: hasStats,
        confirmed_lineups: hasLineups,
        head_to_head: Boolean(match.head_to_head)
      },
      missing_evidence: missingEvidence,
      betting_decision: "no_recommendation_without_verified_evidence"
    };
    reports.push(finding);
    addMessage(agent, "verification-agent", "match_review", match.id,
      `Contrôle ${sport} terminé. État : ${state}. Éléments manquants : ${missingEvidence.length ? missingEvidence.join("; ") : "aucun élément critique détecté"}.`);
  }
  addMessage(agent, "central-coordinator", "sport_summary", null,
    `Contrôle léger : ${reviewed} rencontres. Fiches nécessitant des données sportives supplémentaires : ${needsData}. Les analyses approfondies sont réservées aux ${priorityQueue.length} rencontres les plus proches, dans une fenêtre de 7 jours.`);
}

const duplicateGroups = new Map();
for (const match of matches) {
  const key = [match.sport, String(match.home || "").toLowerCase(), String(match.away || "").toLowerCase(),
    String(match.competition || "").toLowerCase(), String(match.date || "").slice(0, 16)].join("|");
  duplicateGroups.set(key, (duplicateGroups.get(key) || 0) + 1);
}
const duplicates = [...duplicateGroups].filter(([, count]) => count > 1).map(([key, count]) => ({ key, count }));
const invalidFixtures = matches.filter(match => auditFixture(match).length > 0).length;
const conflictFixtures = matches.filter(match => Array.isArray(match.source_records) && new Set(match.source_records.map(record => record.source)).size > 1).length;

addMessage("fixture-auditor", "central-coordinator", "quality_report", null,
  `Contrôle calendrier : ${matches.length} rencontres, ${invalidFixtures} fiches avec champs manquants, ${duplicates.length} groupes de doublons stricts, ${conflictFixtures} rencontres recoupées par plusieurs sources.`);
addMessage("verification-agent", "central-coordinator", "cross_check", null,
  `Contrôle croisé effectué sur les métadonnées et la provenance. Les divergences de sources restent signalées, elles ne sont pas résolues par supposition.`);

const sportSummaries = Object.fromEntries(sports.map(sport => {
  const own = reports.filter(report => report.sport === sport);
  return [sport, {
    fixtures_reviewed: own.length,
    insufficient_evidence: own.filter(report => report.status === "insufficient_sports_data").length,
    partial_evidence: own.filter(report => report.status === "partial_evidence").length,
    fixture_to_verify: own.filter(report => report.status === "fixture_to_verify").length
  }];
}));

const decisions = {
  matches_reviewed: matches.length,
  fixture_quality_issues: invalidFixtures,
  strict_duplicate_groups: duplicates.length,
  multi_source_matches: conflictFixtures,
  recommendations_published: 0,
  deep_review_queue_size: priorityQueue.length,
  deep_review_limit: DEEP_REVIEW_LIMIT,
  deep_review_window_hours: DEEP_REVIEW_WINDOW_HOURS,
  rule: "Aucune recommandation de pari n'est publiée par le coordinateur sans statistiques sportives vérifiées, comparables et suffisamment récentes."
};
addMessage("central-coordinator", "expert-coupon-site", "daily_digest", null,
  `Bilan quotidien prêt : ${matches.length} rencontres contrôlées. ${invalidFixtures} fiches à corriger. ${reports.filter(report => report.status === "insufficient_sports_data").length} fiches sans preuves sportives suffisantes. Aucune sélection automatique publiée.`);

const board = {
  schema_version: 1,
  generated_at: generatedAt,
  workflow: "daily-agent-coordination",
  communication: "Les agents échangent des messages structurés dans ce tableau partagé ; le coordinateur lit leurs retours et produit la synthèse.",
  agents: [
    { id: "fixture-auditor", role: "Contrôle des rencontres, dates, équipes et provenance" },
    { id: "football-specialist", role: "Contrôle des preuves et données football" },
    { id: "basketball-specialist", role: "Contrôle des preuves et données basket" },
    { id: "tennis-specialist", role: "Contrôle des preuves et données tennis" },
    { id: "cricket-specialist", role: "Contrôle des preuves et données cricket" },
    { id: "verification-agent", role: "Contrôle croisé et signalement des contradictions" },
    { id: "central-coordinator", role: "Agrégation des messages et décision de publication" }
  ],
  messages,
  coordinator: decisions,
  sport_summaries: sportSummaries,
  duplicate_groups: duplicates,
  priority_queue: priorityQueue.map((item, index) => ({ rank: index + 1, match_id: item.match.id, sport: item.match.sport, home: item.match.home, away: item.match.away, date: item.match.date }))
};
await fs.writeFile("data/agent-board.json", JSON.stringify(board, null, 2) + "\n");
await fs.writeFile("data/agent-reports.json", JSON.stringify({
  generated_at: generatedAt,
  summary: decisions,
  sports: sportSummaries,
  priority_queue: board.priority_queue,
  matches: reports
}, null, 2) + "\n");
console.log(`Daily coordination completed: ${matches.length} fixtures, ${messages.length} agent messages, ${reports.length} match reviews.`);
