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
if (indexedTotal !== Number(index.total_archived || 0)) {
  fail(`archive index total mismatch: declared ${index.total_archived}, year sum ${indexedTotal}`);
}
if (!dateOk(index.generated_at) || !dateOk(research.generated_at)) fail("archive index or research timestamp is invalid");
if (dateOk(index.generated_at) && dateOk(research.generated_at) &&
    Date.parse(research.generated_at) < Date.parse(index.generated_at)) {
  fail("archive research is older than the archive index");
}
const coverage = research.coverage || {};
for (const key of ["archive_records_read", "verified_finished", "confirmed_score_records", "finished_without_confirmed_score"]) {
  if (!Number.isFinite(Number(coverage[key])) || Number(coverage[key]) < 0) fail(`invalid research coverage field: ${key}`);
}
if (Number(coverage.verified_finished || 0) > Number(coverage.archive_records_read || 0)) {
  fail("verified finished count exceeds records read");
}
if (Number(coverage.confirmed_score_records || 0) > Number(coverage.verified_finished || 0)) {
  fail("confirmed score count exceeds verified finished count");
}

let usableTeamResults = 0;
for (const [teamKey, team] of Object.entries(research.teams || {})) {
  for (const result of team.last_results || []) {
    if (!dateOk(result.date) || !dateOk(result.verified_at) || !urlOk(result.source_url) ||
        !finiteScore(result.goals_for) || !finiteScore(result.goals_against) ||
        !["W", "D", "L"].includes(result.result)) {
      fail(`unproven or malformed archived result for team ${teamKey}`);
      continue;
    }
    usableTeamResults++;
  }
}
for (const [pairKey, pair] of Object.entries(research.head_to_head || {})) {
  for (const match of pair.matches || []) {
    if (!dateOk(match.date) || !dateOk(match.verified_at) || !urlOk(match.source_url) ||
        !finiteScore(match.home_score) || !finiteScore(match.away_score)) {
      fail(`unproven or malformed head-to-head result for pair ${pairKey}`);
    }
  }
}

if (!dateOk(study.generated_at) || !dateOk(intelligence.generated_at)) fail("archive study outputs are missing valid timestamps");
if (!knowledge.archive_research || knowledge.archive_research.generated_at !== research.generated_at) {
  fail("central knowledge base did not import the current archive research");
}
if (!knowledge.stats || Number(knowledge.stats.verified_archived_results) !== Number(coverage.confirmed_score_records || 0)) {
  fail("central knowledge base verified archive score count does not match research");
}
if (!knowledge.archive_intelligence || !knowledge.teams || !knowledge.results) {
  fail("central knowledge base is missing internal archive/team/result indexes");
}

if (process.exitCode) process.exit(1);
console.log("Internal archive memory validated:", JSON.stringify({
  archived_total: index.total_archived,
  records_read: coverage.archive_records_read,
  verified_finished: coverage.verified_finished,
  confirmed_score_records: coverage.confirmed_score_records,
  teams_profiled: Object.keys(research.teams || {}).length,
  usable_team_results: usableTeamResults,
  head_to_head_pairs: Object.keys(research.head_to_head || {}).length,
  knowledge_teams: Object.keys(knowledge.teams || {}).length,
  knowledge_results: Object.keys(knowledge.results || {}).length
}));
