import fs from "node:fs/promises";
import path from "node:path";

const dataDir = process.argv[2] || "data";
const matchesPath = path.join(dataDir, "matches.json");
const calendarPath = path.join(dataDir, "calendar.json");
const matchesPayload = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const calendar = JSON.parse(await fs.readFile(calendarPath, "utf8"));
let matchStatistics = { fixtures: {} };
try { matchStatistics = JSON.parse(await fs.readFile(path.join(dataDir, "match-statistics.json"), "utf8")); } catch {}
let footballSimulation = { predictions: [] };
let basketballSimulation = { predictions: [] };
try { footballSimulation = JSON.parse(await fs.readFile(path.join(dataDir, "simulation-lab.json"), "utf8")); } catch {}
try { basketballSimulation = JSON.parse(await fs.readFile(path.join(dataDir, "basketball-simulation-lab.json"), "utf8")); } catch {}
const agentPredictions = new Map(
  [...(footballSimulation.predictions || []), ...(basketballSimulation.predictions || [])]
    .filter(item => item?.match_id)
    .map(item => [String(item.match_id), item])
);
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
const stagingDir = path.join(dataDir, ".match-details-staging");
const backupDir = path.join(dataDir, ".match-details-backup");
await fs.rm(stagingDir, { recursive: true, force: true });
await fs.rm(backupDir, { recursive: true, force: true });
await fs.mkdir(stagingDir, { recursive: true });

let written = 0;
let missing = 0;
let totalBytes = 0;
try {
  for (const day of days) {
    const date = String(day.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error("Invalid calendar day key: " + date);
    }
    const dayDir = path.join(stagingDir, date);
    await fs.mkdir(dayDir, { recursive: true });
    for (const calendarMatch of (Array.isArray(day.matches) ? day.matches : [])) {
      const detail = byId.get(String(calendarMatch.id || ""));
      if (!detail) {
        missing++;
        continue;
      }
      const sport = String(detail.sport || "").toLowerCase();
      if (!new Set(["football", "basketball"]).has(sport)) {
        throw new Error("Unsupported sport in public detail shard: " + detail.sport);
      }
      const verifiedStatistics = matchStatistics.fixtures?.[String(detail.id)];
      const eventMarkets = verifiedStatistics?.event_prediction_markets;
      const agentPrediction = agentPredictions.get(String(detail.id));
      const row = {
        ...detail,
        ...(verifiedStatistics ? { verified_statistics: verifiedStatistics } : {}),
        ...(eventMarkets ? { event_prediction_markets: eventMarkets } : {}),
        ...(agentPrediction ? { agent_prediction: agentPrediction } : {})
      };
      const fileKey = Buffer.from(String(detail.id), "utf8").toString("base64url");
      const serialized = JSON.stringify(row) + "\n";
      await fs.writeFile(path.join(dayDir, fileKey + ".json"), serialized);
      totalBytes += Buffer.byteLength(serialized);
      written++;
    }
  }
  if (missing) {
    throw new Error("Public detail files are incomplete: " + missing + " calendar fixtures have no detailed record.");
  }

  // Never delete the published details until the complete replacement has been built.
  let hadPrevious = false;
  try {
    await fs.rename(outputDir, backupDir);
    hadPrevious = true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    await fs.rename(stagingDir, outputDir);
  } catch (error) {
    if (hadPrevious) await fs.rename(backupDir, outputDir);
    throw error;
  }
  await fs.rm(backupDir, { recursive: true, force: true });
  console.log("Built", written, "individual public match-detail files across", days.length, "days;", totalBytes, "bytes total.");
} catch (error) {
  await fs.rm(stagingDir, { recursive: true, force: true });
  throw error;
}
