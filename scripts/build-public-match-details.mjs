import fs from "node:fs/promises";
import path from "node:path";

const dataDir = process.argv[2] || "data";
const matchesPath = path.join(dataDir, "matches.json");
const calendarPath = path.join(dataDir, "calendar.json");
const matchesPayload = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const calendar = JSON.parse(await fs.readFile(calendarPath, "utf8"));
let matchStatistics = { fixtures: {} };
try { matchStatistics = JSON.parse(await fs.readFile(path.join(dataDir, "match-statistics.json"), "utf8")); } catch {}
const matches = Array.isArray(matchesPayload.matches) ? matchesPayload.matches : [];
const days = Array.isArray(calendar.days) ? calendar.days : [];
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
await fs.rm(outputDir, { recursive: true, force: true });
await fs.mkdir(outputDir, { recursive: true });

let written = 0;
let missing = 0;
let totalBytes = 0;
for (const day of days) {
  const date = String(day.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Invalid calendar day key: " + date);
  }
  const rows = [];
  for (const calendarMatch of (Array.isArray(day.matches) ? day.matches : [])) {
    const detail = byId.get(String(calendarMatch.id || ""));
    if (!detail) {
      missing++;
      continue;
    }
    if (!["football", "basketball", "tennis"].includes(String(detail.sport || "").toLowerCase())) {
      throw new Error("Out-of-scope sport in public detail shard: " + detail.sport);
    }
    const eventMarkets = matchStatistics.fixtures?.[String(detail.id)]?.event_prediction_markets;
    rows.push(eventMarkets ? { ...detail, event_prediction_markets: eventMarkets } : detail);
  }
  if (!rows.length) continue;
  const content = JSON.stringify({
    date,
    generated_at: matchesPayload.generated_at || calendar.generated_at || null,
    count: rows.length,
    matches: rows
  }) + "\n";
  const filePath = path.join(outputDir, date + ".json");
  await fs.writeFile(filePath, content);
  totalBytes += Buffer.byteLength(content);
  written += rows.length;
}
if (missing) {
  throw new Error("Public detail shards are incomplete: " + missing + " calendar fixtures have no detailed record.");
}
console.log("Built", days.length, "daily detail shards for", written, "fixtures;", totalBytes, "bytes total.");
