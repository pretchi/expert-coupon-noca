import fs from "node:fs/promises";
import { readIndexedJson, writeIndexedJson } from "./indexed-match-store.mjs";

const simulationPath = "data/simulation-lab.json";
const ledgerPath = "data/prediction-ledger.json";
const archiveDir = "data/archive";
const now = new Date().toISOString();

const readJson = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const finiteScore = value => {
  if (typeof value === "number") return Number.isInteger(value) && value >= 0 ? value : null;
  if (typeof value !== "string" || !/^[0-9]+$/.test(value.trim())) return null;
  const score = Number(value.trim());
  return Number.isSafeInteger(score) && score >= 0 ? score : null;
};
const validSource = match => [match.source_url, ...(match.source_urls || []), ...(match.source_records || []).map(item => item?.source_url)]
  .some(url => {
    try { return ["http:", "https:"].includes(new URL(url).protocol); }
    catch { return false; }
  });
const actualOutcome = match => {
  if (match.sport !== "football" || match.status !== "finished" || match.archive_status !== "finished" || !validSource(match)) return null;
  const home = finiteScore(match.home_score);
  const away = finiteScore(match.away_score);
  if (home === null || away === null) return null;
  return { home_score: home, away_score: away, selection: home > away ? "1" : home < away ? "2" : "X" };
};
const normalizeProbabilities = market => {
  const rows = Array.isArray(market) ? market : [];
  const values = Object.fromEntries(rows.map(row => [row.selection, Number(row.probability_percent)]));
  if (!["1", "X", "2"].every(key => Number.isFinite(values[key]) && values[key] >= 0 && values[key] <= 100)) return null;
  const total = values["1"] + values.X + values["2"];
  if (total < 97 || total > 103) return null;
  return Object.fromEntries(["1", "X", "2"].map(key => [key, values[key] / total]));
};
const scoreForecast = (probabilities, outcome) => {
  const brier = ["1", "X", "2"].reduce((sum, key) => sum + Math.pow(probabilities[key] - (key === outcome.selection ? 1 : 0), 2), 0);
  const predicted = ["1", "X", "2"].sort((a, b) => probabilities[b] - probabilities[a])[0];
  return {
    predicted_selection: predicted,
    correct: predicted === outcome.selection,
    brier_score_1x2: Number(brier.toFixed(6)),
    log_loss: Number((-Math.log(Math.max(1e-6, probabilities[outcome.selection]))).toFixed(6))
  };
};

const simulation = await readIndexedJson(simulationPath).catch(() => readJson(simulationPath, { predictions: [] }));
const ledger = await readJson(ledgerPath, { schema_version: 1, created_at: now, updated_at: null, pending: {}, settled: [] });
ledger.pending ||= {};
ledger.settled ||= [];

const archived = [];
for (const entry of await fs.readdir(archiveDir).catch(() => [])) {
  if (!/^matches-[0-9]{4}[.]json$/.test(entry)) continue;
  const file = await readJson(`${archiveDir}/${entry}`, null);
  if (Array.isArray(file?.matches)) archived.push(...file.matches);
}
const outcomes = new Map();
for (const match of archived) {
  const outcome = actualOutcome(match);
  if (outcome) outcomes.set(String(match.id), { ...outcome, match });
}

let newlySettled = 0;
const settledIds = new Set(ledger.settled.map(item => String(item.match_id)));
for (const [matchId, forecast] of Object.entries(ledger.pending)) {
  if (settledIds.has(matchId)) {
    delete ledger.pending[matchId];
    continue;
  }
  const final = outcomes.get(matchId);
  if (!final) continue;
  const metrics = scoreForecast(forecast.probabilities, final);
  ledger.settled.push({
    match_id: matchId, sport: "football", competition: forecast.competition,
    kickoff: forecast.kickoff, home: forecast.home, away: forecast.away,
    forecast_generated_at: forecast.generated_at,
    probabilities: forecast.probabilities, model: forecast.model,
    outcome: { home_score: final.home_score, away_score: final.away_score, selection: final.selection },
    result_source: final.match.source || null,
    result_source_url: final.match.source_url || final.match.source_urls?.[0] || null,
    result_verified_at: final.match.verified_at || final.match.archived_at || now,
    evaluated_at: now, ...metrics
  });
  delete ledger.pending[matchId];
  settledIds.add(matchId);
  newlySettled++;
}

let forecastsStored = 0;
for (const prediction of simulation.predictions || []) {
  if (prediction.sport !== "football" || !prediction.match_id || !Number.isFinite(Date.parse(prediction.kickoff || ""))) continue;
  if (!Number.isFinite(Date.parse(prediction.generated_at || "")) || Date.parse(prediction.generated_at) > Date.parse(prediction.kickoff)) continue;
  const matchId = String(prediction.match_id);
  if (settledIds.has(matchId)) continue;
  const probabilities = normalizeProbabilities(prediction.markets?.result_1x2);
  if (!probabilities) continue;
  const previous = ledger.pending[matchId];
  if (previous && Date.parse(previous.generated_at) >= Date.parse(prediction.generated_at)) continue;
  ledger.pending[matchId] = {
    match_id: matchId, competition: prediction.competition || null,
    kickoff: prediction.kickoff, home: prediction.home, away: prediction.away,
    generated_at: prediction.generated_at, model: prediction.model || null,
    probabilities, evidence: prediction.evidence || null
  };
  forecastsStored++;
}

const settled = ledger.settled;
const count = settled.length;
const mean = key => count ? Number((settled.reduce((sum, item) => sum + item[key], 0) / count).toFixed(6)) : null;
const accuracy = count ? Number((settled.filter(item => item.correct).length / count * 100).toFixed(2)) : null;
ledger.updated_at = now;
ledger.summary = {
  settled_predictions: count,
  pending_predictions: Object.keys(ledger.pending).length,
  accuracy_percent: accuracy,
  mean_brier_score_1x2: mean("brier_score_1x2"),
  mean_log_loss: mean("log_loss"),
  last_reconciliation_at: now,
  newly_settled_this_run: newlySettled,
  forecasts_stored_or_updated_this_run: forecastsStored,
  policy: "Évaluation uniquement sur les scores finaux archivés avec statut finished et source vérifiable. Aucun ajustement automatique du modèle."
};
await fs.writeFile(ledgerPath, JSON.stringify(ledger, null, 2) + "\n");

simulation.learning_status = {
  outcome_tracking: "active",
  walk_forward_backtest: count >= 1 ? "collecting_verified_results" : "waiting_for_first_verified_result",
  automatic_weight_updates: false,
  evaluation: ledger.summary,
  note: "Les prévisions sont conservées avant le coup d'envoi puis évaluées sur les scores finaux vérifiés. Aucun paramètre n'est modifié automatiquement."
};
await writeIndexedJson(simulationPath, simulation, { predictions: { chunkSize: 40, key: row => row.match_id } });
console.log(`Prediction tracking: ${forecastsStored} forecasts stored/updated; ${newlySettled} newly evaluated; ${count} verified outcomes total; ${Object.keys(ledger.pending).length} pending.`);
