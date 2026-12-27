import fs from "node:fs/promises";
import path from "node:path";

const root = "data";
const file = root + "/matches.json";
const maxShardBytes = 8 * 1024 * 1024;
const payload = JSON.parse(await fs.readFile(file, "utf8"));
if (!Array.isArray(payload.matches)) throw new Error("Cannot split matches: matches array is missing.");
const matches = payload.matches;
const metadata = { ...payload };
delete metadata.matches;
metadata.count = matches.length;
const dir = root + "/matches-shards";
await fs.mkdir(dir, { recursive: true });
const chunks = [];
let chunk = [];
let bytes = 2;
for (const match of matches) {
  const encoded = JSON.stringify(match);
  const size = Buffer.byteLength(encoded) + (chunk.length ? 1 : 0);
  if (chunk.length && bytes + size > maxShardBytes) {
    chunks.push(chunk);
    chunk = [];
    bytes = 2;
  }
  chunk.push(match);
  bytes += size;
}
if (chunk.length || !chunks.length) chunks.push(chunk);

async function writeIfChanged(target, content) {
  try { if (await fs.readFile(target, "utf8") === content) return false; }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  await fs.writeFile(target, content);
  return true;
}

const names = [];
let changedShards = 0;
for (let i = 0; i < chunks.length; i++) {
  const name = "matches-" + String(i).padStart(4, "0") + ".json";
  if (await writeIfChanged(path.join(dir, name), JSON.stringify(chunks[i]) + "\n")) changedShards++;
  names.push(name);
}
const keep = new Set(names);
for (const entry of await fs.readdir(dir)) {
  const number = entry.slice(8, -5);
  if (entry.startsWith("matches-") && entry.endsWith(".json") && number.length === 4 && /^\\d{4}$/.test(number) && !keep.has(entry)) {
    await fs.unlink(path.join(dir, entry));
  }
}
let previousManifest = null;
try { previousManifest = JSON.parse(await fs.readFile(root + "/matches-manifest.json", "utf8")); }
catch (error) { if (error.code !== "ENOENT") throw error; }
const stable = value => JSON.stringify({
  schema_version: value.schema_version,
  total_matches: value.total_matches,
  shards: value.shards,
  metadata: value.metadata
});
const manifest = {
  schema_version: 1,
  generated_at: new Date().toISOString(),
  total_matches: matches.length,
  shards: names,
  metadata
};
if (previousManifest && stable(previousManifest) === stable(manifest)) {
  manifest.generated_at = previousManifest.generated_at;
}
const changedManifest = await writeIfChanged(root + "/matches-manifest.json", JSON.stringify(manifest) + "\n");
await fs.unlink(file);
const sizes = await Promise.all(names.map(async name => (await fs.stat(path.join(dir, name))).size));
if (sizes.some(size => size >= 90 * 1024 * 1024)) throw new Error("A match shard exceeds the 90 MiB safety ceiling.");
console.log("Split " + matches.length + " active fixtures into " + names.length +
  " shards; changed " + changedShards + " shards and manifest=" + changedManifest + ".");
