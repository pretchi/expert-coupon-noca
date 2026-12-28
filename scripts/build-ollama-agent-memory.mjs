import fs from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readIndexedJson } from "./indexed-match-store.mjs";

const REPORTS_PATH = "data/agent-reports.json";
const LEARNING_PATH = "data/learning-memory.json";
const OUTPUT_PATH = "data/ollama-agent-memory.json";
const STATS_PATH = "data/match-statistics.json";
const ARCHIVE_PATH = "data/archive-research.json";
const BOARD_PATH = "data/agent-board.json";

const normalize = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const STAT_METRICS = {
  football:["totalShots","shotsOnTarget","wonCorners","foulsCommitted","yellowCards","saves"],
  basketball:["fieldGoalPct","threePointFieldGoalPct","freeThrowPct","totalRebounds","assists","turnovers"]
};
const compactStatistics = (fixture,sport) => {
  if(!fixture||typeof fixture!=="object")return null;
  const compactTeam = side => {
    if(!side||typeof side!=="object")return null;
    const allowed=STAT_METRICS[sport]||[];
    const metrics={};
    for(const key of allowed){
      const value=side.metrics?.[key];
      if(value&&Number.isFinite(Number(value.average))&&Number(value.sample_size)>0)
        metrics[key]={average:Number(value.average),sample_size:Number(value.sample_size)};
    }
    return {sample_size:Number(side.sample_size||0),metrics,latest_event:side.latest_event||null,source_count:Number(side.source_count||0)};
  };
  return {sport:fixture.sport||sport,generated_at:fixture.generated_at||null,home:compactTeam(fixture.home),away:compactTeam(fixture.away)};
};

export function buildOllamaAgentMemory(reports, learning, generatedAt = new Date().toISOString(), statistics = {}, archive = {}, board = {}) {
  const all = Array.isArray(reports?.matches) ? reports.matches : [];
  const priorityById = new Map((Array.isArray(reports?.priority_queue) ? reports.priority_queue : [])
    .filter(item => item?.match_id != null)
    .map(item => [String(item.match_id), item]));
  const selected = all.filter(row => row?.deep_review_selected === true).slice(0, 90);
  const matches = selected.map(row => {
    const priority = priorityById.get(String(row.match_id || "")) || {};
    return ({
    match_id: String(row.match_id || ""),
    sport: String(row.sport || priority.sport || ""),
    home: String(row.home || priority.home || ""),
    away: String(row.away || priority.away || ""),
    kickoff_utc: priority.kickoff_utc || priority.date || null,
    priority_rank: Number.isFinite(Number(priority.rank)) ? Number(priority.rank) : null,
    status: String(row.status || "unknown"),
    source_count: Number.isFinite(Number(row.source_count)) ? Number(row.source_count) : 0,
    available_evidence: {
      recent_results: row.available_evidence?.recent_results === true,
      team_statistics: row.available_evidence?.team_statistics === true,
      confirmed_lineups: row.available_evidence?.confirmed_lineups === true,
      head_to_head: row.available_evidence?.head_to_head === true,
      sport_specific_analysis: row.available_evidence?.sport_specific_analysis === true
    },
    missing_evidence: Array.isArray(row.missing_evidence) ? row.missing_evidence.slice(0, 6).map(String) : [],
    decision: String(row.betting_decision || "no_recommendation_without_verified_evidence"),
    statistics: compactStatistics(statistics?.fixtures?.[String(row.match_id)],String(row.sport||priority.sport||""))
  });
  }).filter(row => row.match_id);

  const recentFinishedMatches = (Array.isArray(archive?.retrieval_index) ? archive.retrieval_index : [])
    .filter(row => row?.verified_result === true && row.match_id && Number.isFinite(Date.parse(row.date || "")))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 12)
    .map(row => ({
      match_id: String(row.match_id),
      date: String(row.date).slice(0, 10),
      sport: String(row.sport || "unknown"),
      competition: row.competition || null,
      home: String(row.home || ""),
      away: String(row.away || ""),
      home_score: Number.isFinite(Number(row.home_score)) ? Number(row.home_score) : null,
      away_score: Number.isFinite(Number(row.away_score)) ? Number(row.away_score) : null,
      source: row.source || null,
      source_url: row.source_url || row.source_urls?.[0] || null,
      verified_at: row.verified_at || null,
      verified_result: true
    }));
  const selectedIds = new Set(matches.map(row => row.match_id));
  const agentMessages = (Array.isArray(board?.messages) ? board.messages : [])
    .filter(message => message?.match_id && selectedIds.has(String(message.match_id)))
    .slice(-24)
    .map(message => ({
      from: String(message.from || ""),
      to: String(message.to || ""),
      type: String(message.type || ""),
      match_id: String(message.match_id),
      content: String(message.content || "").slice(0, 320)
    }));
  const summary = reports?.summary || {};
  const sports = reports?.sports || {};
  const learn = learning || {};
  return {
    schema_version: 1,
    generated_at: generatedAt,
    purpose: "Contexte compact des contrôles d'agents à transmettre à Ollama au moment de l'analyse.",
    agent_summary: {
      generated_at: reports?.generated_at || null,
      matches_reviewed: Number(summary.matches_reviewed || 0),
      multi_source_matches: Number(summary.multi_source_matches || 0),
      recommendations_published: Number(summary.recommendations_published || 0),
      queued_deep_review_tasks: Number(summary.queued_deep_review_tasks || 0),
      completed_deep_review_tasks: Number(summary.completed_deep_review_tasks || 0),
      football: {
        reviewed: Number(sports.football?.fixtures_reviewed || 0),
        insufficient_evidence: Number(sports.football?.insufficient_evidence || 0),
        partial_evidence: Number(sports.football?.partial_evidence || 0)
      },
      basketball: {
        reviewed: Number(sports.basketball?.fixtures_reviewed || 0),
        insufficient_evidence: Number(sports.basketball?.insufficient_evidence || 0),
        partial_evidence: Number(sports.basketball?.partial_evidence || 0)
      },
      policy: "Aucune recommandation de pari sans preuves sportives vérifiées, comparables et suffisamment récentes."
    },
    agent_collaboration: {
      messages_count: agentMessages.length,
      messages: agentMessages
    },
    recent_finished_matches: recentFinishedMatches,
    verified_learning: {
      generated_at: learn.generated_at || null,
      settled_verified_predictions: Number(learn.evidence?.settled_verified_predictions || 0),
      pending_predictions: Number(learn.evidence?.pending_predictions || 0),
      overall: learn.overall || null,
      confidence_calibration: Array.isArray(learn.confidence_calibration) ? learn.confidence_calibration.slice(0, 5) : [],
      lessons: Array.isArray(learn.lessons) ? learn.lessons.slice(0, 8) : [],
      automatic_parameter_changes: false,
      bookmaker_data_used: false
    },
    matches
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [reports, learning, statistics, archive, board] = await Promise.all([
    fs.readFile(REPORTS_PATH, "utf8").then(JSON.parse),
    fs.readFile(LEARNING_PATH, "utf8").then(JSON.parse).catch(() => ({})),
    fs.readFile(ARCHIVE_PATH, "utf8").then(JSON.parse).catch(() => ({})),
    fs.readFile(BOARD_PATH, "utf8").then(JSON.parse).catch(() => ({}))
  ]);
  const statIds = (reports.matches || []).filter(row => row.deep_review_selected === true).map(row => String(row.match_id));
  const statistics = await readIndexedJson(STATS_PATH, { idsByCollection: { fixtures: statIds } }).catch(() => ({}));
  const memory = buildOllamaAgentMemory(reports, learning, new Date().toISOString(), statistics, archive, board);
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(memory) + "\n");
  console.log("Ollama agent memory:", memory.matches.length, "match-specific reports;", memory.verified_learning.settled_verified_predictions, "verified settled forecasts;", (await fs.stat(OUTPUT_PATH)).size, "bytes.");
}
