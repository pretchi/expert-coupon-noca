import fs from "node:fs/promises";
import path from "node:path";

const DEFAULT_SHARD_COUNT = 128;
const FIXTURE_PATTERN = /^fixtures-\d{2,3}\.json$/;
const SECTION_PATTERN = /^section-\d{2,3}\.json$/;
const LARGE_SECTIONS = ["teams", "results", "sources", "external_sports"];
const NESTED_LARGE_SECTIONS = ["sport_history.basketball.teams", "sport_history.basketball.results"];

function hashKey(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

async function writeIfChanged(target, content) {
  try {
    if (await fs.readFile(target, "utf8") === content) return false;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temporary = target + ".tmp";
  await fs.writeFile(temporary, content);
  await fs.rename(temporary, target);
  return true;
}

async function readShards(directory, pattern) {
  const combined = {};
  let names = [];
  try { names = (await fs.readdir(directory)).filter(name => pattern.test(name)).sort(); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  for (const name of names) {
    const part = JSON.parse(await fs.readFile(path.join(directory, name), "utf8"));
    if (!part || typeof part !== "object" || Array.isArray(part)) {
      throw new Error("Invalid JSON shard: " + path.join(directory, name));
    }
    Object.assign(combined, part);
  }
  return combined;
}

async function writeShards(records, directory, shardCount, pattern, prefix) {
  const buckets = Array.from({ length: shardCount }, () => ({}));
  for (const [id, value] of Object.entries(records || {})) {
    buckets[hashKey(id) % shardCount][id] = value;
  }
  await fs.mkdir(directory, { recursive: true });
  const written = [];
  for (let index = 0; index < buckets.length; index++) {
    if (!Object.keys(buckets[index]).length) continue;
    const name = prefix + String(index).padStart(2, "0") + ".json";
    const target = path.join(directory, name);
    const changed = await writeIfChanged(target, JSON.stringify(buckets[index]) + "\n");
    if (changed) written.push(name);
    else written.push(name);
  }
  for (const name of await fs.readdir(directory)) {
    if (pattern.test(name) && !written.includes(name)) await fs.unlink(path.join(directory, name));
  }
  return written;
}

/**
 * Reads the compact knowledge index and lazily composes its sharded collections.
 * Inline collections are supported for backwards-compatible migration.
 */
export async function readKnowledgeDatabase({ dataDir = "data" } = {}) {
  const database = JSON.parse(await fs.readFile(path.join(dataDir, "match-knowledge.json"), "utf8"));
  const fixtureShards = await readShards(path.join(dataDir, "match-knowledge-fixtures"), FIXTURE_PATTERN);
  const sectionManifest = database.section_storage?.sections || {};
  const sections = {};
  for (const section of LARGE_SECTIONS) {
    const directory = path.join(dataDir, "match-knowledge-sections", section);
    const sharded = sectionManifest[section] ? await readShards(directory, SECTION_PATTERN) : {};
    sections[section] = { ...sharded, ...(database[section] || {}) };
  }
  database.fixtures = { ...fixtureShards, ...(database.fixtures || {}) };
  for (const section of LARGE_SECTIONS) database[section] = sections[section];
  for (const section of NESTED_LARGE_SECTIONS) {
    const [, , collection] = section.split(".");
    const directory = path.join(dataDir, "match-knowledge-sections", section.replaceAll(".", "-"));
    const sharded = sectionManifest[section] ? await readShards(directory, SECTION_PATTERN) : {};
    database.sport_history ||= {};
    database.sport_history.basketball ||= {};
    database.sport_history.basketball[collection] = { ...sharded, ...(database.sport_history.basketball[collection] || {}) };
  }
  return database;
}

export async function writeKnowledgeDatabase(database, {
  dataDir = "data",
  shardCount = DEFAULT_SHARD_COUNT
} = {}) {
  if (!Number.isInteger(shardCount) || shardCount < 2 || shardCount > 256) {
    throw new Error("shardCount must be an integer between 2 and 256");
  }
  const fixtureDir = path.join(dataDir, "match-knowledge-fixtures");
  const fixtureNames = await writeShards(database?.fixtures || {}, fixtureDir, shardCount, FIXTURE_PATTERN, "fixtures-");
  const sectionStorage = { schema_version: 1, format: "hash-sharded-json-v1", directory: "match-knowledge-sections", sections: {} };
  for (const section of LARGE_SECTIONS) {
    const directory = path.join(dataDir, "match-knowledge-sections", section);
    const names = await writeShards(database?.[section] || {}, directory, shardCount, SECTION_PATTERN, "section-");
    sectionStorage.sections[section] = { directory: section, shard_count: shardCount, shard_count_written: names.length, shards: names };
  }
  for (const section of NESTED_LARGE_SECTIONS) {
    const [, , collection] = section.split(".");
    const directoryName = section.replaceAll(".", "-");
    const directory = path.join(dataDir, "match-knowledge-sections", directoryName);
    const names = await writeShards(database?.sport_history?.basketball?.[collection] || {}, directory, shardCount, SECTION_PATTERN, "section-");
    sectionStorage.sections[section] = { directory: directoryName, shard_count: shardCount, shard_count_written: names.length, shards: names };
  }

  const output = structuredClone(database);
  delete output.fixtures;
  for (const section of LARGE_SECTIONS) delete output[section];
  for (const section of NESTED_LARGE_SECTIONS) {
    const [, , collection] = section.split(".");
    if (output.sport_history?.basketball) delete output.sport_history.basketball[collection];
  }
  output.fixture_storage = {
    schema_version: 1, format: "hash-sharded-json-v1",
    directory: "match-knowledge-fixtures", shard_count: shardCount,
    fixture_count: Object.keys(database?.fixtures || {}).length, shards: fixtureNames
  };
  output.section_storage = sectionStorage;
  await writeIfChanged(path.join(dataDir, "match-knowledge.json"), JSON.stringify(output, null, 2) + "\n");

  const statPaths = [
    ...fixtureNames.map(name => path.join(fixtureDir, name)),
    ...LARGE_SECTIONS.flatMap(section => (sectionStorage.sections[section].shards || []).map(name =>
      path.join(dataDir, "match-knowledge-sections", section, name))),
    ...NESTED_LARGE_SECTIONS.flatMap(section => (sectionStorage.sections[section].shards || []).map(name =>
      path.join(dataDir, "match-knowledge-sections", section.replaceAll(".", "-"), name)))
  ];
  const sizes = await Promise.all(statPaths.map(async file => (await fs.stat(file)).size));
  const largestShardBytes = sizes.length ? Math.max(...sizes) : 0;
  console.log("Knowledge base stored:", Object.keys(database?.fixtures || {}).length,
    "fixtures and", LARGE_SECTIONS.length + NESTED_LARGE_SECTIONS.length, "sharded collections; largest shard", largestShardBytes, "bytes.");
  return { fixtureCount: Object.keys(database?.fixtures || {}).length, shardCount: fixtureNames.length, sectionCount: LARGE_SECTIONS.length + NESTED_LARGE_SECTIONS.length, largestShardBytes };
}
