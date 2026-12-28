import fs from "node:fs/promises";
import path from "node:path";
import { preserveUnchangedTimestamps, readIndexedJson, writeTextIfChanged } from "./indexed-match-store.mjs";

const dataDir = process.argv[2] || "data";
const matchesPath = path.join(dataDir, "matches.json");
const calendarPath = path.join(dataDir, "calendar.json");
const matchesPayload = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const calendar = JSON.parse(await fs.readFile(calendarPath, "utf8"));
const matches = Array.isArray(matchesPayload.matches) ? matchesPayload.matches : [];
const days = Array.isArray(calendar.days) ? calendar.days : [];
const requestedIds = days.flatMap(day => (day.matches || []).map(match => String(match.id)));
let matchStatistics = { fixtures: {} };
try { matchStatistics = await readIndexedJson(path.join(dataDir, "match-statistics.json"), { idsByCollection: { fixtures: requestedIds } }); } catch {}
if (!matches.length || !days.length) {
  throw new Error("Cannot build public match details: matches or calendar data is empty.");
}

const byId = new Map();
for (const match of matches) {
  const id = String(match.id || "");
  if (!id) continue;
  if (byId.has(id)) throw new Error("Duplicate detailed match ID: " + id);
  byId.set(id, match);
}

const outputDir = path.join(dataDir, "match-details");
await fs.mkdir(outputDir, { recursive: true });
const expectedFiles = new Set();

let written = 0;
let changed = 0;
let missing = 0;
let totalBytes = 0;
for (const day of days) {
  const date = String(day.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Invalid calendar day key: " + date);
  }
  const dayDir = path.join(outputDir, date);
  await fs.mkdir(dayDir, { recursive: true });
  for (const calendarMatch of (Array.isArray(day.matches) ? day.matches : [])) {
    const detail = byId.get(String(calendarMatch.id || ""));
    if (!detail) {
      missing++;
      continue;
    }
    if (String(detail.sport || "").toLowerCase() !== "football") {
      throw new Error("Out-of-scope sport in public detail shard: " + detail.sport);
    }
    const verifiedStatistics = matchStatistics.fixtures?.[String(detail.id)];
    const eventMarkets = verifiedStatistics?.event_prediction_markets;
    const row = {
      ...detail,
      ...(verifiedStatistics ? { verified_statistics: verifiedStatistics } : {}),
      ...(eventMarkets ? { event_prediction_markets: eventMarkets } : {})
    };
    const fileKey = Buffer.from(String(detail.id), "utf8").toString("base64url");
    const outputPath = path.join(dayDir, fileKey + ".json");
    let previous = null;
    try { previous = JSON.parse(await fs.readFile(outputPath, "utf8")); } catch {}
    const stableRow = preserveUnchangedTimestamps(row, previous);
    const content = JSON.stringify(stableRow) + "\n";
    expectedFiles.add(outputPath);
    if (await writeTextIfChanged(outputPath, content)) changed++;
    totalBytes += Buffer.byteLength(content);
    written++;
  }
}
if (missing) {
  throw new Error("Public detail files are incomplete: " + missing + " calendar fixtures have no detailed record.");
}
// Remove only stale files after the new complete set has passed validation.
async function removeStale(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { await removeStale(file); try { await fs.rmdir(file); } catch {} }
    else if (entry.isFile() && entry.name.endsWith(".json") && !expectedFiles.has(file)) await fs.unlink(file);
  }
}
await removeStale(outputDir);
console.log("Checked", written, "individual public match-detail files across", days.length, "days;", changed, "files rewritten;", totalBytes, "bytes total.");
