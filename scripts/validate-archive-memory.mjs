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
if (!dateOk(index.generated_at) || !dateOk(research.generated_at) || !dateOk(study.generated_at) || !dateOk(intelligence.generated_at)) {
  fail("one or more internal archive timestamps are invalid");
}
if (Number(research.archive?.total_archived || -1) !== Number(index.total_archived || 0)) fail("research is not based on the current archive index");
if (Date.parse(research.generated_at) < Date.parse(index.generated_at)) fail("archive research is older than the archive index");
if (intelligence.archive_generated_at !== index.generated_at) fail("retrieval index does not match the current archive index");

const coverage = research.coverage || {};
for (const key of ["archive_records_read", "explicitly_finished", "verified_finished", "rejected_unconfirmed", "rejected_without_source", "rejected_without_score"]) {
  if (!Number.isFinite(Number(coverage[key])) || Number(coverage[key]) < 0) fail("invalid research coverage field: " + key);
}
if (Number(coverage.verified_finished || 0) > Number(coverage.explicitly_finished || 0)) fail("verified results exceed explicitly finished matches");
if (Number(coverage.explicitly_finished || 0) > Number(coverage.archive_records_read || 0)) fail("explicitly finished matches exceed records read");
if (Number(intelligence.quality?.verified_finished || 0) !== Number(coverage.verified_finished || 0)) {
  fail("retrieval index verified-result count differs from archive research");
}
const externalCatalogue = study.external_reference_catalogue || {};
const intelligenceExternal = intelligence.external_reference_catalogue || {};
if (!dateOk(externalCatalogue.generated_at)) fail("external historical reference catalogue has no valid retrieval timestamp");
if (!Number.isFinite(Number(externalCatalogue.team_result_records)) || Number(externalCatalogue.team_result_records) < 0) {
  fail("external historical team-result count is invalid");
}
if (!externalCatalogue.sports || typeof externalCatalogue.sports !== "object") fail("external multi-sport reference coverage is missing");
if (intelligenceExternal.generated_at !== externalCatalogue.generated_at ||
    Number(intelligenceExternal.team_result_records || 0) !== Number(externalCatalogue.team_result_records || 0)) {
  fail("internal retrieval index does not contain the current external reference catalogue");
}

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
if (Object.keys(intelligence.teams || {}).length !== Object.keys(research.teams || {}).length) {
  fail("retrieval index team profiles do not match the archive research");
}
if (!Array.isArray(research.retrieval_index)) fail("archive research retrieval index is missing");
if (!knowledge.archive_research || knowledge.archive_research.generated_at !== research.generated_at) {
  fail("central knowledge base did not import the current archive research");
}
if (!knowledge.stats || Number(knowledge.stats.verified_archived_results) !== Number(coverage.verified_finished || 0)) {
  fail("central knowledge base archive count does not match the research agent");
}
if (!knowledge.teams || !knowledge.results) fail("central knowledge base lacks team or result indexes");
if (Number(coverage.verified_finished || 0) > 0 && usableTeamResults === 0) fail("verified archive results were not exposed in team retrieval profiles");

if (process.exitCode) process.exit(1);
console.log("Internal archive memory validated:", JSON.stringify({
  archived_total: index.total_archived,
  records_read: coverage.archive_records_read,
  explicitly_finished: coverage.explicitly_finished,
  verified_finished: coverage.verified_finished,
  rejected_unconfirmed: coverage.rejected_unconfirmed,
  rejected_without_source: coverage.rejected_without_source,
  rejected_without_score: coverage.rejected_without_score,
  teams_profiled: Object.keys(research.teams || {}).length,
  usable_team_results: usableTeamResults,
  head_to_head_pairs: Object.keys(research.head_to_head || {}).length,
  retrieval_profiles: Object.keys(intelligence.teams || {}).length,
  external_team_reference_records: Number(externalCatalogue.team_result_records || 0),
  external_sports: Object.keys(externalCatalogue.sports || {}).length,
  external_cricket_reference_matches: Number(externalCatalogue.cricket?.verified_reference_matches || 0),
  knowledge_teams: Object.keys(knowledge.teams || {}).length,
  knowledge_results: Object.keys(knowledge.results || {}).length
}));
