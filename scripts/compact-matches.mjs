import fs from "node:fs/promises";

const path = "data/matches.json";
const payload = JSON.parse(await fs.readFile(path, "utf8"));
if (!Array.isArray(payload.matches)) {
  throw new Error("Cannot compact data/matches.json: matches array is missing.");
}
const before = Buffer.byteLength(await fs.readFile(path));
const compact = JSON.stringify(payload) + "\n";
await fs.writeFile(path, compact);
const after = Buffer.byteLength(compact);
console.log(`Compacted ${payload.matches.length} fixtures: ${before} -> ${after} bytes (${Math.round((1 - after / before) * 100)}% smaller).`);
