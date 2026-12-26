import fs from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ledgerPath = "data/prediction-ledger.json";
const outputPath = "data/learning-memory.json";
const MIN_SAMPLE_FOR_LESSON = 30;
const OUTCOMES = ["1", "X", "2"];

const validSettled = row => {
  if (!row || row.sport !== "football" || !row.match_id || !row.outcome ||
      !OUTCOMES.includes(row.outcome.selection) || !row.probabilities) return false;
  const values = OUTCOMES.map(key => Number(row.probabilities[key]));
  const sourceIsValid = typeof row.result_source_url === "string" &&
    /^https?:\/\//i.test(row.result_source_url);
  const kickoff = Date.parse(row.kickoff || "");
  const forecastTime = Date.parse(row.forecast_generated_at || "");
  const evaluatedTime = Date.parse(row.evaluated_at || "");
  const home = Number(row.outcome.home_score), away = Number(row.outcome.away_score);
  const scoreSelection = Number.isInteger(home) && Number.isInteger(away) && home >= 0 && away >= 0
    ? (home > away ? "1" : home < away ? "2" : "X") : null;
  return sourceIsValid && Number.isFinite(kickoff) && Number.isFinite(forecastTime) &&
    forecastTime <= kickoff && Number.isFinite(evaluatedTime) && scoreSelection === row.outcome.selection &&
    values.every(value => Number.isFinite(value) && value >= 0 && value <= 1) &&
    Math.abs(values.reduce((a,b)=>a+b,0)-1) <= 0.03 &&
    typeof row.brier_score_1x2 === "number" && Number.isFinite(row.brier_score_1x2) &&
    typeof row.log_loss === "number" && Number.isFinite(row.log_loss);
};

const mean = (rows, key) => rows.length
  ? Number((rows.reduce((sum,row)=>sum+Number(row[key]),0)/rows.length).toFixed(5))
  : null;

const summarize = rows => {
  const correct = rows.filter(row => row.correct === true).length;
  return {
    sample_size: rows.length,
    accuracy_percent: Number((correct / rows.length * 100).toFixed(2)),
    mean_brier_score_1x2: mean(rows,"brier_score_1x2"),
    mean_log_loss: mean(rows,"log_loss")
  };
};

export function buildLearningMemory(ledger, generatedAt = new Date().toISOString()) {
  const settled = Array.isArray(ledger?.settled) ? ledger.settled.filter(validSettled) : [];
  const unique = new Map();
  for (const row of settled) unique.set(String(row.match_id), row);
  const rows = [...unique.values()];
  const groups = {};
  for (const key of OUTCOMES) {
    const selected = rows.filter(row => OUTCOMES.reduce((best,current) =>
      Number(row.probabilities[current]) > Number(row.probabilities[best]) ? current : best, OUTCOMES[0]) === key);
    if (selected.length) groups[`predicted_${key}`] = summarize(selected);
  }
  const confidenceBands = [
    {id:"50_60",min:0.5,max:0.6},
    {id:"60_70",min:0.6,max:0.7},
    {id:"70_80",min:0.7,max:0.8},
    {id:"80_90",min:0.8,max:0.9},
    {id:"90_100",min:0.9,max:1.001}
  ];
  const calibration = confidenceBands.map(band => {
    const sample = rows.filter(row => {
      const confidence = Math.max(...OUTCOMES.map(key=>Number(row.probabilities[key])));
      return confidence >= band.min && confidence < band.max;
    });
    return {band:band.id,...summarize(sample)};
  }).filter(item=>item.sample_size>0);
  const lessons = [];
  for (const item of calibration) {
    if (item.sample_size < MIN_SAMPLE_FOR_LESSON) continue;
    lessons.push({
      type:"confidence_band_observation",
      segment:item.band,
      sample_size:item.sample_size,
      accuracy_percent:item.accuracy_percent,
      mean_brier_score_1x2:item.mean_brier_score_1x2,
      statement:"Observation descriptive suffisamment échantillonnée; ne prouve pas une cause et ne modifie aucun paramètre."
    });
  }
  const models = {};
  for (const model of [...new Set(rows.map(row=>row.model||"unknown"))]) {
    const sample=rows.filter(row=>(row.model||"unknown")===model);
    models[model]={...summarize(sample),eligible_for_review:sample.length>=MIN_SAMPLE_FOR_LESSON};
  }
  return {
    schema_version:1,
    generated_at:generatedAt,
    purpose:"Mémoire d'apprentissage fondée uniquement sur les prévisions football enregistrées avant le coup d'envoi et les résultats finaux vérifiés.",
    evidence:{settled_verified_predictions:rows.length,pending_predictions:Object.keys(ledger?.pending||{}).length,minimum_sample_for_lesson:MIN_SAMPLE_FOR_LESSON},
    overall:rows.length?summarize(rows):{sample_size:0,accuracy_percent:null,mean_brier_score_1x2:null,mean_log_loss:null},
    by_predicted_outcome:groups,
    confidence_calibration:calibration,
    by_model:models,
    lessons,
    learning_policy:{
      current_stage:"observe_and_measure",
      automatic_parameter_changes:false,
      bookmaker_data_used:false,
      minimum_sample_for_descriptive_lesson:MIN_SAMPLE_FOR_LESSON,
      next_step:"Accumuler des résultats vérifiés, contrôler la calibration et comparer les périodes avant toute proposition d'ajustement."
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const ledger=JSON.parse(await fs.readFile(ledgerPath,"utf8"));
  const memory=buildLearningMemory(ledger);
  await fs.writeFile(outputPath,JSON.stringify(memory,null,2)+"\\n");
  console.log(`Learning memory: ${memory.evidence.settled_verified_predictions} verified forecasts; ${memory.lessons.length} sufficiently sampled observations.`);
}
