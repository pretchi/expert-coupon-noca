import fs from "node:fs/promises";
import path from "node:path";

const dataDir = process.argv[2] || "data";
const matchesPath = path.join(dataDir, "matches.json");
const calendarPath = path.join(dataDir, "calendar.json");
const matchesPayload = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const calendar = JSON.parse(await fs.readFile(calendarPath, "utf8"));
let matchStatistics = { fixtures: {} };
try { matchStatistics = JSON.parse(await fs.readFile(path.join(dataDir, "match-statistics.json"), "utf8")); } catch {}
let agentReports = { matches: [] };
try { agentReports = JSON.parse(await fs.readFile(path.join(dataDir, "agent-reports.json"), "utf8")); } catch {}
const agentReportByMatch = new Map((Array.isArray(agentReports.matches) ? agentReports.matches : [])
  .filter(item => item?.match_id != null).map(item => [String(item.match_id), item]));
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
  const dayDir = path.join(outputDir, date);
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
    const agentReport = agentReportByMatch.get(String(detail.id));
    const row = {
      ...detail,
      ...(verifiedStatistics ? { verified_statistics: verifiedStatistics } : {}),
      ...(eventMarkets ? { event_prediction_markets: eventMarkets } : {}),
      ...(agentReport ? { agent_review: {
        generated_at: agentReports.generated_at || null,
        execution_mode: "deterministic_precheck_not_autonomous_ai_analysis",
        status: agentReport.status || "unknown",
        agent: agentReport.agent || null,
        available_evidence: agentReport.available_evidence || {},
        missing_evidence: Array.isArray(agentReport.missing_evidence) ? agentReport.missing_evidence : [],
        source_count: Number(agentReport.source_count || 0),
        betting_decision: agentReport.betting_decision || "no_recommendation_without_verified_evidence"
      } } : {})
    };
    const fileKey = Buffer.from(String(detail.id), "utf8").toString("base64url");
    const content = JSON.stringify(row) + "\n";
    await fs.writeFile(path.join(dayDir, fileKey + ".json"), content);
    totalBytes += Buffer.byteLength(content);
    written++;
  }
}
if (missing) {
  throw new Error("Public detail files are incomplete: " + missing + " calendar fixtures have no detailed record.");
}
console.log("Built", written, "individual public match-detail files across", days.length, "days;", totalBytes, "bytes total.");
