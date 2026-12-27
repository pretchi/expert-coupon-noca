import fs from "node:fs/promises";

const read = async path => JSON.parse(await fs.readFile(path, "utf8"));
const fail = message => { console.error("ARCHIVE MEMORY VALIDATION FAILED:", message); process.exitCode = 1; };
const dateOk = value => Number.isFinite(Date.parse(value || ""));
const urlOk = value => {
  try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:"; }
  catch { return false; }
};
const finiteScore = value => typeof value === "number" && Number.isFinite(value) && value >= 0;

const [index, research, study, intelligence, knowledge] = await Promise.all([
  read("data/archive/index.json"),
  read("data/archive-research.json"),
  read("data/archive-study.json"),
  read("data/archive-intelligence.json"),
  read("data/match-knowledge.json")
]);

if (!Array.isArray(index.years)) fail("archive index has no years array");
const indexedTotal = (index.years || []).reduce((sum, item) => sum + Number(item.count || 0), 0);
if (indexedTotal !== Number(index.total_archived || 0)) fail("archive index total does not match yearly counts");
if (!dateOk(index.generated_at) || !dateOk(research.generated_at) || !dateOk(study.generated_at) || !dateOk(intelligence.generated_at)) fail("archive or internal research timestamp is invalid");
if (Number(research.archive?.total_archived || -1) !== Number(index.total_archived || 0)) fail("research is not based on the current archive index");
if (Date.parse(research.generated_at) < Date.parse(index.generated_at)) fail("archive research is older than the archive index");
if (intelligence.archive_generated_at !== index.generated_at) fail("retrieval index does not match the current archive index");
if (Number(intelligence.quality?.verified_finished || 0) !== Number(research.coverage?.verified_finished || 0)) {
  fail("retrieval index verified-result count differs from archive research");
}
if (Number(study.coverage?.verified_finished || 0) !== Number(research.coverage?.verified_finished || 0)) {
  fail("archive study audit does not match archive research");
}
if (Object.keys(intelligence.teams || {}).length !== Object.keys(research.teams || {}).length) {
  fail("retrieval index team profiles do not match archive research");
}

const coverage = research.coverage || {};
for (const key of ["archive_records_read", "explicitly_finished", "verified_finished", "rejected_unconfirmed", "rejected_without_source", "rejected_without_score"]) {
  if (!Number.isFinite(Number(coverage[key])) || Number(coverage[key]) < 0) fail("invalid research coverage field: " + key);
}
if (Number(coverage.archive_records_read || 0) > indexedTotal) fail("research read more records than the archive index contains");
if (Number(coverage.verified_finished || 0) > Number(coverage.explicitly_finished || 0)) fail("verified results exceed explicitly finished matches");
if (Number(coverage.explicitly_finished || 0) > Number(coverage.archive_records_read || 0)) fail("explicitly finished matches exceed records read");
const sportRows = Object.entries(research.sport_coverage || {});
const sportArchiveTotal = sportRows.reduce((sum, [, row]) => sum + Number(row.archived_records || 0), 0);
const sportVerifiedTotal = sportRows.reduce((sum, [, row]) => sum + Number(row.verified_finished || 0), 0);
if (!sportRows.length) fail("per-sport archive coverage is missing");
// The archive index counts raw rows; research deduplicates repeated event IDs.
if (sportArchiveTotal > Number(index.total_archived || 0)) fail("unique per-sport archive totals exceed the raw archive index");
if (sportArchiveTotal > Number(coverage.archive_records_read || 0)) fail("unique per-sport archive totals exceed records read");
if (sportVerifiedTotal !== Number(coverage.verified_finished || 0)) fail("per-sport verified totals do not match overall coverage");
for (const [sport, row] of sportRows) {
  if (Number(row.verified_finished || 0) > Number(row.explicitly_finished || 0) ||
      Number(row.explicitly_finished || 0) > Number(row.archived_records || 0)) {
    fail("invalid archive coverage order for sport " + sport);
  }
}
if (!Array.isArray(research.retrieval_index)) fail("archive research retrieval index is missing");
// The retrieval index is deduplicated and intentionally capped (currently 5,000 rows).
const retrievalLimit = Math.max(1, Number(intelligence.retrieval_index_policy?.maximum_records || 5000));
const expectedRetrievalRows = Math.min(sportArchiveTotal, retrievalLimit);
if (research.retrieval_index.length !== expectedRetrievalRows) fail("bounded retrieval index count differs from unique archived records");

let usableTeamResults = 0;
for (const [teamKey, team] of Object.entries(research.teams || {})) {
  for (const result of team.last_results || []) {
    if (!dateOk(result.date) || !dateOk(result.verified_at) || !urlOk(result.source_url) ||
        !finiteScore(result.score_for) || !finiteScore(result.score_against) ||
        !["W", "D", "L"].includes(result.result)) {
      fail("unproven or malformed archived result for team " + teamKey);
      continue;
    }
    if (result.sport === "football" && (!finiteScore(result.goals_for) || !finiteScore(result.goals_against))) {
      fail("football archive result is missing goal counts for team " + teamKey);
      continue;
    }
    usableTeamResults++;
  }
}
for (const [pairKey, pair] of Object.entries(research.head_to_head || {})) {
  for (const match of pair.matches || []) {
    if (!dateOk(match.date) || !dateOk(match.verified_at) || !urlOk(match.source_url) ||
        !finiteScore(match.home_score) || !finiteScore(match.away_score)) {
      fail("unproven or malformed head-to-head result for pair " + pairKey);
    }
  }
}
if (Object.keys(intelligence.sports || {}).length !== sportRows.length) fail("retrieval index sport coverage does not match archive research");
if (!knowledge.archive_research || knowledge.archive_research.generated_at !== research.generated_at) {
  fail("central knowledge base did not import the current archive research");
}
if (!knowledge.stats || Number(knowledge.stats.verified_archived_results) !== Number(coverage.verified_finished || 0)) {
  fail("central knowledge base archive count does not match the research agent");
}
if (!knowledge.teams || !knowledge.results) fail("central knowledge base lacks team or result indexes");
if (Number(coverage.verified_finished || 0) > 0 && usableTeamResults === 0) fail("verified archive results were not exposed in team retrieval profiles");


const externalProfiles = intelligence.external_team_profiles || {};
let externalUsableResults = 0;
for (const [profileKey, profile] of Object.entries(externalProfiles)) {
  if (!profile.sport || !profile.level || !Array.isArray(profile.last_results)) {
    fail("external team profile lacks sport, level or result list: " + profileKey);
    continue;
  }
  for (const result of profile.last_results) {
    const scoreValid = result.sport === "cricket"
      ? result.score_unit === "outcome_only" && result.score_for === null && result.score_against === null
      : finiteScore(result.score_for) && finiteScore(result.score_against);
    if (result.sport !== profile.sport || result.level !== profile.level ||
        !dateOk(result.date) || !dateOk(result.verified_at) || !urlOk(result.source_url) ||
        !result.license || !scoreValid || !["W", "D", "L"].includes(result.result)) {
      fail("unproven or malformed external team result for profile " + profileKey);
      continue;
    }
    externalUsableResults++;
  }
}
const externalExpected = Number(study.external_reference_catalogue?.verified_team_result_records || study.external_reference_catalogue?.scored_team_result_records || 0);
if (externalExpected > 0 && Object.keys(externalProfiles).length !== Number(study.external_reference_catalogue?.external_team_profiles || 0)) {
  fail("external team profile count differs from the archive study report");
}
if ((intelligence.external_cricket_matches || []).length !== Number(study.external_reference_catalogue?.cricket?.verified_reference_matches || 0)) {
  fail("cricket retrieval index count differs from the archive study report");
}
if (Number(intelligence.external_player_statistics?.rows || 0) !== Number(study.external_reference_catalogue?.american_football_player_statistics?.rows || 0)) {
  fail("external player-statistics index differs from the archive study report");
}
if (externalExpected > 0 && externalUsableResults === 0) fail("external multi-sport results were not exposed in retrieval profiles");
if (!Array.isArray(intelligence.external_cricket_matches)) fail("cricket retrieval index is missing");
if (!intelligence.external_player_statistics || !Number.isFinite(Number(intelligence.external_player_statistics.rows))) {
  fail("external player-statistics retrieval index is missing");
}


const basketballHistory = knowledge.sport_history?.basketball || { teams: {}, results: {}, coverage: {} };
const basketballResults = Object.values(basketballHistory.results || {});
const basketballTeams = Object.values(basketballHistory.teams || {});
const expectedBasketballResults = Number(knowledge.stats?.basketball_historical_results || 0);
if (expectedBasketballResults !== basketballResults.length) fail("basketball history result count differs from database statistics");
for (const result of basketballResults) {
  if (result.sport !== "basketball" || result.score_unit !== "points" ||
      !finiteScore(result.score_for) || !finiteScore(result.score_against) ||
      !dateOk(result.date) || !dateOk(result.verified_at) || !urlOk(result.source_url) ||
      !["W", "L"].includes(result.result)) {
    fail("unproven or malformed basketball history result");
    break;
  }
}
for (const profile of basketballTeams) {
  if (profile.sport !== "basketball" || !Array.isArray(profile.last_results) ||
      !Number.isFinite(Number(profile.sample_size)) || profile.sample_size < profile.last_results.length) {
    fail("basketball team profile has invalid sport or sample coverage");
    break;
  }
}
if (Number(knowledge.sport_history?.national_team_references?.profiles || 0) !== Object.keys(externalProfiles).length) {
  fail("central knowledge base national-team reference count differs from archive intelligence");
}
if (Number(knowledge.sport_history?.cricket_references?.matches || 0) !== (intelligence.external_cricket_matches || []).length) {
  fail("central knowledge base cricket reference count differs from archive intelligence");
}
if (Number(knowledge.sport_history?.american_football_player_references?.rows || 0) !== Number(intelligence.external_player_statistics?.rows || 0)) {
  fail("central knowledge base NFL player reference count differs from archive intelligence");
}

if (process.exitCode) process.exit(1);
console.log("Internal archive memory validated:", JSON.stringify({
  archived_total: index.total_archived,
  records_read: coverage.archive_records_read,
  explicitly_finished: coverage.explicitly_finished,
  verified_finished: coverage.verified_finished,
  rejected_unconfirmed: coverage.rejected_unconfirmed,
  rejected_without_source: coverage.rejected_without_source,
  rejected_without_score: coverage.rejected_without_score,
  sports: Object.fromEntries(sportRows.map(([sport, row]) => [sport, { archived_records: row.archived_records, verified_finished: row.verified_finished, rejected_unconfirmed: row.rejected_unconfirmed, rejected_without_score: row.rejected_without_score }])),
  teams_profiled: Object.keys(research.teams || {}).length,
  usable_team_results: usableTeamResults,
  head_to_head_pairs: Object.keys(research.head_to_head || {}).length,
  retrieval_records: research.retrieval_index.length,
  knowledge_teams: Object.keys(knowledge.teams || {}).length,
  knowledge_results: Object.keys(knowledge.results || {}).length
}));
