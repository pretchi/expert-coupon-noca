import fs from "node:fs/promises";

const now = new Date();
const nowIso = now.toISOString();
const index = JSON.parse(await fs.readFile("data/archive/index.json", "utf8"));
const years = Array.isArray(index.years) ? index.years : [];
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
   .replace(/[^a-z0-9]+/g, " ").trim();
const teams = new Map();
const headToHead = new Map();
const coverage = { archive_entries: 0, explicitly_finished: 0, verified_finished: 0,
  rejected_unconfirmed: 0, rejected_without_source: 0, rejected_without_score: 0 };
const sportCounts = {};
const archiveSearchIndex = [];
const archiveStatusCounts = {};
const missingDateCount = { count: 0 };

const sourceCounts = {};
const scorerCounts = {};
const validUrl = value => { try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:"; } catch { return false; } };
const numeric = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
function finalScore(match) {
  const results = Array.isArray(match.openligadb_results) ? match.openligadb_results : [];
  const final = results.filter(item => /after90minutes|afterextratime|penaltyshootout/i.test(String(item.resultTypeKind || "")) ||
    /endresult|final|endergebnis/i.test(String(item.resultName || "")))
    .sort((a,b) => Number(a.resultOrderID || 0) - Number(b.resultOrderID || 0)).at(-1);
  if (final && numeric(final.pointsTeam1) && numeric(final.pointsTeam2))
    return { home: Number(final.pointsTeam1), away: Number(final.pointsTeam2), method: "source_final_score" };
  if (numeric(match.home_score) && numeric(match.away_score))
    return { home: Number(match.home_score), away: Number(match.away_score), method: "source_match_score" };
  return null;
}
function halfTimeScore(match) {
  const item = (match.openligadb_results || []).find(row => /halftime/i.test(String(row.resultTypeKind || "")) || /halbzeit|half.?time/i.test(String(row.resultName || "")));
  return item && numeric(item.pointsTeam1) && numeric(item.pointsTeam2)
    ? { home: Number(item.pointsTeam1), away: Number(item.pointsTeam2) } : null;
}
function addTeamResult(name, opponent, side, own, other, match, score, halftime, evidence) {
  const key = normalize(name);
  if (!key) return;
  if (!teams.has(key)) teams.set(key, { key, name, sports: [], competitions: [], results: [], opponents: {} });
  const team = teams.get(key);
  if (match.sport && !team.sports.includes(match.sport)) team.sports.push(match.sport);
  if (match.competition && !team.competitions.includes(match.competition)) team.competitions.push(match.competition);
  const result = own > other ? "W" : own < other ? "L" : "D";
  const row = {
    event_id: String(match.id || match.external_id || ""),
    date: match.date,
    sport: match.sport || "unknown",
    competition: match.competition || null,
    team: name,
    opponent,
    venue: side,
    goals_for: own,
    goals_against: other,
    result,
    halftime_goals_for: halftime ? (side === "home" ? halftime.home : halftime.away) : null,
    halftime_goals_against: halftime ? (side === "home" ? halftime.away : halftime.home) : null,
    source: evidence.source,
    source_url: evidence.url,
    verified_at: evidence.verified_at,
    license: evidence.license || null,
    archived: true
  };
  if (!team.results.some(old => old.event_id === row.event_id && old.date === row.date)) team.results.push(row);
  const opponentKey = normalize(opponent);
  const opponentRow = team.opponents[opponentKey] || { name: opponent, played: 0, wins: 0, draws: 0, losses: 0, goals_for: 0, goals_against: 0 };
  opponentRow.played++; opponentRow[result === "W" ? "wins" : result === "D" ? "draws" : "losses"]++;
  opponentRow.goals_for += own; opponentRow.goals_against += other;
  team.opponents[opponentKey] = opponentRow;
}
for (const yearEntry of years) {
  let payload;
  try { payload = JSON.parse(await fs.readFile(yearEntry.file, "utf8")); }
  catch { continue; }
  for (const match of Array.isArray(payload.matches) ? payload.matches : []) {
    coverage.archive_entries++;
    const sourceUrls = [
      ...(Array.isArray(match.source_records) ? match.source_records.map(item => item?.source_url || item?.url) : []),
      match.source_url,
      ...(Array.isArray(match.source_urls) ? match.source_urls : [])
    ].filter(validUrl);
    archiveStatusCounts[match.archive_status || "unknown"] = (archiveStatusCounts[match.archive_status || "unknown"] || 0) + 1;
    if (!Date.parse(match.date || "")) missingDateCount.count++;
    archiveSearchIndex.push({
      id: String(match.id || ""),
      year: Number(yearEntry.year),
      file: yearEntry.file,
      sport: match.sport || "unknown",
      competition: match.competition || null,
      date: match.date || null,
      home: match.home || null,
      away: match.away || null,
      status: match.status || "unknown",
      archive_status: match.archive_status || "unknown",
      home_score: match.home_score ?? null,
      away_score: match.away_score ?? null,
      source_urls: [...new Set(sourceUrls)],
      searchable: [match.id, match.home, match.away, match.competition, match.sport, match.date].filter(Boolean).join(" ")
    });
    if (match.archive_status !== "finished" || !(match.status === "finished" || match.match_is_finished === true)) {
      coverage.rejected_unconfirmed++;
      continue;
    }
    coverage.explicitly_finished++;
    const records = Array.isArray(match.source_records) ? match.source_records : [];
    const evidence = records.find(item => validUrl(item.source_url || item.url) && Date.parse(item.verified_at || match.verified_at));
    const fallbackUrl = match.source_url;
    const fallbackTime = match.verified_at;
    const proof = evidence || (validUrl(fallbackUrl) && Date.parse(fallbackTime)
      ? { source: match.source || "unknown", source_url: fallbackUrl, verified_at: fallbackTime } : null);
    if (!proof) { coverage.rejected_without_source++; continue; }
    const score = finalScore(match);
    if (!score) { coverage.rejected_without_score++; continue; }
    const home = String(match.home || "").trim(), away = String(match.away || "").trim();
    if (!home || !away || normalize(home) === normalize(away)) continue;
    const proofRecord = { source: proof.source || match.source || "unknown", url: proof.source_url || proof.url,
      verified_at: proof.verified_at || match.verified_at, license: proof.license || null };
    coverage.verified_finished++;
    sportCounts[match.sport || "unknown"] = (sportCounts[match.sport || "unknown"] || 0) + 1;
    sourceCounts[proofRecord.source] = (sourceCounts[proofRecord.source] || 0) + 1;
    const halftime = halfTimeScore(match);
    addTeamResult(home, away, "home", score.home, score.away, match, score, halftime, proofRecord);
    addTeamResult(away, home, "away", score.away, score.home, match, score, halftime, proofRecord);
    const pair = [normalize(home), normalize(away)].sort().join("|");
    const h2h = headToHead.get(pair) || { teams: [home, away], played: 0, matches: [] };
    h2h.played++;
    h2h.matches.push({ id: String(match.id || ""), date: match.date, home, away, home_score: score.home,
      away_score: score.away, source: proofRecord.source, source_url: proofRecord.url, verified_at: proofRecord.verified_at });
    headToHead.set(pair, h2h);
    for (const goal of Array.isArray(match.openligadb_goals) ? match.openligadb_goals : []) {
      const scorer = String(goal.goalGetterName || "").trim();
      if (!scorer) continue;
      const scorerKey = normalize(scorer);
      if (!scorerCounts[scorerKey]) scorerCounts[scorerKey] = { name: scorer, goals: 0, matches: [], sources: [] };
      scorerCounts[scorerKey].goals++;
      if (!scorerCounts[scorerKey].matches.includes(String(match.id || ""))) scorerCounts[scorerKey].matches.push(String(match.id || ""));
      if (!scorerCounts[scorerKey].sources.includes(proofRecord.source)) scorerCounts[scorerKey].sources.push(proofRecord.source);
    }
  }
}
const teamRows = [...teams.values()].map(team => {
  team.results.sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
  const rows = team.results;
  const wins = rows.filter(x=>x.result==="W").length, draws=rows.filter(x=>x.result==="D").length, losses=rows.filter(x=>x.result==="L").length;
  return { key: team.key, name: team.name, sports: team.sports, competitions: team.competitions,
    archive_matches: rows.length, wins, draws, losses,
    goals_for: rows.reduce((s,x)=>s+x.goals_for,0), goals_against: rows.reduce((s,x)=>s+x.goals_against,0),
    average_goals_for: rows.length ? Number((rows.reduce((s,x)=>s+x.goals_for,0)/rows.length).toFixed(3)) : null,
    average_goals_against: rows.length ? Number((rows.reduce((s,x)=>s+x.goals_against,0)/rows.length).toFixed(3)) : null,
    form_last_5: rows.slice(0,5).map(x=>x.result).join(""),
    last_results: rows.slice(0,30), opponents: Object.values(team.opponents).sort((a,b)=>b.played-a.played).slice(0,30) };
});
const report = {
  schema_version: 1, agent_id: "archive-study-agent", generated_at: nowIso,
  archive_generated_at: index.generated_at || null,
  execution_mode: "deterministic_archive_research_not_autonomous_llm",
  policy: "Seules les rencontres explicitement terminées, avec score et preuve source horodatée, alimentent les résultats historiques. Les archives au résultat non confirmé sont exclues. Aucune statistique absente n'est estimée.",
  coverage, sport_counts: sportCounts, source_counts: sourceCounts,
  archive_status_counts: archiveStatusCounts,
  invalid_date_count: missingDateCount.count,
  retrieval_index: archiveSearchIndex,
  teams: Object.fromEntries(teamRows.map(team => [team.key, team])),
  head_to_head: Object.fromEntries([...headToHead.entries()].map(([key,value]) => [key, { ...value, matches: value.matches.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,50) }])),
  scorers: Object.values(scorerCounts).sort((a,b)=>b.goals-a.goals).slice(0,500)
};
await fs.writeFile("data/archive-research.json", JSON.stringify(report, null, 2) + "\n");
console.log("Archive research agent:", JSON.stringify({coverage, teams: teamRows.length, head_to_head: headToHead.size, scorers: report.scorers.length}));
