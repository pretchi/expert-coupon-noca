import fs from "node:fs/promises";

const root = "data";
const manifestPath = root + "/matches-manifest.json";
const legacyPath = root + "/matches.json";
const shardDir = root + "/matches-shards";
let manifest;
try {
  manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
} catch (error) {
  try {
    await fs.access(legacyPath);
    console.log("Legacy active match file found; first migration will split it after processing.");
    process.exit(0);
  } catch {
    throw new Error("Neither the active match manifest nor legacy matches.json exists; cannot restore fixtures.");
  }
}
if (manifest.schema_version !== 1 || !Array.isArray(manifest.shards) || !manifest.metadata) {
  throw new Error("Invalid matches manifest; refusing to rebuild active fixtures.");
}
const matches = [];
for (const name of manifest.shards) {
  const number = name.slice(8, -5);
  if (!name.startsWith("matches-") || !name.endsWith(".json") || number.length !== 4 || !/^\d{4}$/.test(number)) {
    throw new Error("Unsafe shard name: " + name);
  }
  const part = JSON.parse(await fs.readFile(shardDir + "/" + name, "utf8"));
  if (!Array.isArray(part)) throw new Error("Invalid match shard: " + name);
  matches.push(...part);
}
if (matches.length !== manifest.total_matches) throw new Error("Match shard count mismatch; refusing incomplete restore.");
const payload = { ...manifest.metadata, matches, count: matches.length };
await fs.writeFile(legacyPath, JSON.stringify(payload) + "\n");
console.log("Restored " + matches.length + " active fixtures from " + manifest.shards.length + " preserved shards.");
