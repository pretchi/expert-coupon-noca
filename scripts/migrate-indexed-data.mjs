import fs from "node:fs/promises";
import path from "node:path";
import { readIndexedJson, writeIndexedJson } from "./indexed-match-store.mjs";
import { readKnowledgeDatabase, writeKnowledgeDatabase } from "./knowledge-store.mjs";

const dataDir = process.argv[2] || "data";
const file = name => path.join(dataDir, name);
const read = async name => JSON.parse(await fs.readFile(file(name), "utf8"));
const externalKey = row => row.id || row.event_id || [row.sport, row.date, row.home, row.away].join("|");
const cricketKey = row => row.id || row.match_id || row.event_id || [row.date, row.venue, Array.isArray(row.teams) ? row.teams.join("-") : row.teams].join("|");
const nflKey = row => row.id || [row.game_id, row.player_id, row.week, row.season, row.player_name].join("|");

const sourceFiles = ["external-sports-knowledge.json", "match-knowledge.json", "match-statistics.json", "simulation-lab.json"];
const sourceBytes = Object.fromEntries(await Promise.all(sourceFiles.map(async name => [name, (await fs.stat(file(name))).size])));

const external = await readIndexedJson(file("external-sports-knowledge.json"));
const externalResult = await writeIndexedJson(file("external-sports-knowledge.json"), external, {
  team_results: { chunkSize: 400, key: externalKey },
  cricket_match_summaries: { chunkSize: 100, key: cricketKey },
  nfl_player_stats: { chunkSize: 400, key: nflKey }
});

const knowledge = await readKnowledgeDatabase({ dataDir });
const knowledgeResult = await writeKnowledgeDatabase(knowledge, { dataDir });

const statistics = await readIndexedJson(file("match-statistics.json"));
const statisticsResult = await writeIndexedJson(file("match-statistics.json"), statistics, {
  fixtures: { chunkSize: 1 }
});

const simulation = await readIndexedJson(file("simulation-lab.json"));
const simulationResult = await writeIndexedJson(file("simulation-lab.json"), simulation, {
  predictions: { chunkSize: 40, key: row => row.match_id }
});

const indexes = [
  "external-sports-knowledge.json",
  "match-knowledge.json",
  "match-statistics.json",
  "simulation-lab.json"
];
const sizes = {};
for (const name of indexes) {
  sizes[name] = (await fs.stat(file(name))).size;
  if (sizes[name] > 5 * 1024 * 1024) {
    throw new Error("Index remains too large after migration: " + name + " (" + sizes[name] + " bytes)");
  }
}

const fixtureIds = Object.keys(statistics.fixtures || {});
if (fixtureIds.length) {
  const sample = await readIndexedJson(file("match-statistics.json"), { idsByCollection: { fixtures: [fixtureIds[0]] } });
  if (!sample.fixtures?.[fixtureIds[0]]) throw new Error("Selective statistics read failed for " + fixtureIds[0]);
}
const predictionIds = (simulation.predictions || []).map(row => String(row.match_id));
if (predictionIds.length) {
  const sample = await readIndexedJson(file("simulation-lab.json"), { idsByCollection: { predictions: [predictionIds[0]] } });
  if (!(sample.predictions || []).some(row => String(row.match_id) === predictionIds[0])) {
    throw new Error("Selective simulation read failed for " + predictionIds[0]);
  }
}
const restoredKnowledge = await readKnowledgeDatabase({ dataDir });
if (Object.keys(restoredKnowledge.teams || {}).length !== Object.keys(knowledge.teams || {}).length ||
    Object.keys(restoredKnowledge.results || {}).length !== Object.keys(knowledge.results || {}).length) {
  throw new Error("Knowledge index/shard round-trip lost team or result records.");
}

console.log("INDEX MIGRATION OK", JSON.stringify({
  source_bytes: sourceBytes,
  index_bytes: sizes,
  external: externalResult.collections,
  knowledge: { fixtures: knowledgeResult.fixtureCount, collections: knowledgeResult.sectionCount, largest_shard_bytes: knowledgeResult.largestShardBytes },
  statistics: statisticsResult.collections,
  simulation: simulationResult.collections
}));
