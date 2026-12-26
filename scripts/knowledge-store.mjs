import fs from "node:fs/promises";
import path from "node:path";

const DEFAULT_SHARD_COUNT = 32;
const SHARD_PATTERN = /^fixtures-\\d{2}\\.json$/;

function hashKey(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export async function readKnowledgeDatabase({ dataDir = "data" } = {}) {
  const databasePath = path.join(dataDir, "match-knowledge.json");
  const database = JSON.parse(await fs.readFile(databasePath, "utf8"));
  const fixtures = {};
  const shardDir = path.join(dataDir, "match-knowledge-fixtures");

  let names = [];
  try { names = (await fs.readdir(shardDir)).filter(name => SHARD_PATTERN.test(name)).sort(); }
  catch (error) { if (error.code !== "ENOENT") throw error; }

  for (const name of names) {
    const shard = JSON.parse(await fs.readFile(path.join(shardDir, name), "utf8"));
    if (!shard || typeof shard !== "object" || Array.isArray(shard)) {
      throw new Error("Invalid match-knowledge fixture shard: " + name);
    }
    Object.assign(fixtures, shard);
  }

  // Legacy inline fixtures are merged last so an interrupted migration cannot
  // hide a newer record or discard the original database.
  if (database.fixtures && typeof database.fixtures === "object") {
    Object.assign(fixtures, database.fixtures);
  }
  database.fixtures = fixtures;
  return database;
}

export async function writeKnowledgeDatabase(database, {
  dataDir = "data",
  shardCount = DEFAULT_SHARD_COUNT
} = {}) {
  if (!Number.isInteger(shardCount) || shardCount < 2 || shardCount > 99) {
    throw new Error("shardCount must be an integer between 2 and 99");
  }

  const fixtures = database?.fixtures && typeof database.fixtures === "object"
    ? database.fixtures : {};
  const buckets = Array.from({ length: shardCount }, () => ({}));
  for (const [id, fixture] of Object.entries(fixtures)) {
    buckets[hashKey(id) % shardCount][id] = fixture;
  }

  const shardDir = path.join(dataDir, "match-knowledge-fixtures");
  await fs.mkdir(shardDir, { recursive: true });
  const written = [];

  // Write every new shard before replacing the root manifest. Existing data
  // therefore remains recoverable if a write is interrupted.
  for (let index = 0; index < buckets.length; index++) {
    const entries = Object.keys(buckets[index]);
    if (!entries.length) continue;
    const name = "fixtures-" + String(index).padStart(2, "0") + ".json";
    const target = path.join(shardDir, name);
    const temporary = target + ".tmp";
    await fs.writeFile(temporary, JSON.stringify(buckets[index]) + "\\n");
    await fs.rename(temporary, target);
    written.push(name);
  }

  const existing = await fs.readdir(shardDir);
  for (const name of existing) {
    if (SHARD_PATTERN.test(name) && !written.includes(name)) {
      await fs.unlink(path.join(shardDir, name));
    }
  }

  const output = { ...database };
  delete output.fixtures;
  output.fixture_storage = {
    schema_version: 1,
    format: "hash-sharded-json-v1",
    directory: "match-knowledge-fixtures",
    shard_count: shardCount,
    fixture_count: Object.keys(fixtures).length,
    shards: written
  };
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(path.join(dataDir, "match-knowledge.json"), JSON.stringify(output, null, 2) + "\\n");

  const bytes = await Promise.all(written.map(async name =>
    (await fs.stat(path.join(shardDir, name))).size
  ));
  const largestShardBytes = bytes.length ? Math.max(...bytes) : 0;
  console.log("Knowledge base stored:", Object.keys(fixtures).length,
    "fixtures across", written.length, "shards; largest shard",
    largestShardBytes, "bytes.");
  return { fixtureCount: Object.keys(fixtures).length, shardCount: written.length, largestShardBytes };
}
