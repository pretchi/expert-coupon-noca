import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const HOUR = 60 * 60 * 1000;
const MAX_SOURCE_AGE_HOURS = 72;

function canonicalProvider(sourceUrl) {
  let url;
  let host;
  try {
    url = new URL(String(sourceUrl || ""));
    if (!["http:", "https:"].includes(url.protocol)) return null;
    host = url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (host === "github.com" && (url.pathname.startsWith("/openfootball/football.json/") || url.pathname.startsWith("/openfootball/world/"))) return "openfootball.org";
  if (host === "espn.com" || host.endsWith(".espn.com")) return "espn.com";
  if (host === "thesportsdb.com" || host.endsWith(".thesportsdb.com")) return "thesportsdb.com";
  if (host === "openligadb.de" || host.endsWith(".openligadb.de")) return "openligadb.de";
  if (host === "mediafootdz.dz" || host.endsWith(".mediafootdz.dz")) return "mediafootdz.dz";
  if (host === "algerie-foot.com" || host.endsWith(".algerie-foot.com")) return "algerie-foot.com";
  if (host === "api-football.com" || host.endsWith(".api-football.com")) return "api-football.com";
  const labels = host.split(".").filter(Boolean);
  return labels.length > 1 ? labels.slice(-2).join(".") : host;
}

export function inspectMatchProvenance(match, nowMs = Date.now(), maxAgeHours = MAX_SOURCE_AGE_HOURS) {
  const records = Array.isArray(match?.source_records) ? match.source_records : [];
  const validRecords = [];
  const invalidRecords = [];

  for (const record of records) {
    const reasons = [];
    const provider = canonicalProvider(record?.source_url);
    const secondaryOnly = record?.role === "secondary_fixture_cross_check" || String(record?.independence || "").startsWith("unverified_upstream_lineage");
    if (secondaryOnly) reasons.push("upstream_independence_not_verified");
    const verifiedAt = Date.parse(record?.verified_at || "");
    if (!String(record?.source || "").trim()) reasons.push("source_name_missing");
    if (!provider) reasons.push("source_url_invalid");
    if (!String(record?.external_id || "").trim()) reasons.push("external_id_missing");
    if (!Number.isFinite(verifiedAt)) reasons.push("verified_at_missing");
    else if (verifiedAt > nowMs + 5 * 60 * 1000) reasons.push("verified_at_in_future");
    else if (nowMs - verifiedAt > maxAgeHours * HOUR) reasons.push("source_record_stale");

    const item = {
      source: String(record?.source || ""),
      provider,
      source_url: String(record?.source_url || ""),
      external_id: String(record?.external_id || ""),
      verified_at: Number.isFinite(verifiedAt) ? new Date(verifiedAt).toISOString() : null
    };
    if (reasons.length) invalidRecords.push({ ...item, reasons });
    else validRecords.push(item);
  }

  const providers = [...new Set(validRecords.map(record => record.provider))].sort();
  const status = providers.length >= 2
    ? "provenance_multi_source"
    : providers.length === 1
      ? "single_source_review"
      : "insufficient_provenance";
  const latestVerifiedAt = validRecords.length
    ? validRecords.map(record => record.verified_at).sort().at(-1)
    : null;

  return {
    match_id: String(match?.id || ""),
    sport: String(match?.sport || "unknown"),
    home: String(match?.home || ""),
    away: String(match?.away || ""),
    kickoff_utc: match?.date || match?.kickoff_utc || null,
    status,
    independent_source_count: providers.length,
    providers,
    valid_source_records: validRecords.length,
    invalid_source_records: invalidRecords.length,
    latest_verified_at: latestVerifiedAt,
    evidence: validRecords,
    invalid_records: invalidRecords
  };
}

export async function buildPrioritySourceReport(dataDir = "data", nowMs = Date.now()) {
  const matchesData = JSON.parse(await fs.readFile(path.join(dataDir, "matches.json"), "utf8"));
  const board = JSON.parse(await fs.readFile(path.join(dataDir, "agent-board.json"), "utf8"));
  const matches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
  const priority = Array.isArray(board.priority_queue) ? board.priority_queue : [];
  const byId = new Map(matches.filter(match => match?.id != null).map(match => [String(match.id), match]));
  const results = priority.map(item => {
    const match = byId.get(String(item.match_id));
    return match
      ? inspectMatchProvenance(match, nowMs)
      : { match_id: String(item.match_id), sport: item.sport || "unknown", home: item.home || "", away: item.away || "", status: "insufficient_provenance", independent_source_count: 0, providers: [], valid_source_records: 0, invalid_source_records: 0, latest_verified_at: null, evidence: [], invalid_records: [], missing_fixture_record: true };
  });

  const count = status => results.filter(item => item.status === status).length;
  const report = {
    schema_version: 1,
    generated_at: new Date(nowMs).toISOString(),
    window_hours: MAX_SOURCE_AGE_HOURS,
    execution_mode: "deterministic_source_provenance_audit_no_page_content_claims",
    limitations: "Contrôle des URL, identifiants externes, horodatages et domaines fournisseurs. Les références secondaires dont la filiation amont n’est pas établie sont exclues du décompte indépendant. Ce rapport ne prétend pas vérifier le contenu des pages, les compositions ou les blessures.",
    summary: {
      priority_matches_checked: results.length,
      provenance_multi_source: count("provenance_multi_source"),
      single_source_review: count("single_source_review"),
      insufficient_provenance: count("insufficient_provenance"),
      invalid_source_records: results.reduce((sum, item) => sum + Number(item.invalid_source_records || 0), 0)
    },
    matches: results
  };
  await fs.writeFile(path.join(dataDir, "priority-source-verification.json"), JSON.stringify(report, null, 2) + "\n");
  console.log("Priority source provenance:", report.summary.provenance_multi_source, "multi-source,", report.summary.single_source_review, "single-source,", report.summary.insufficient_provenance, "insufficient.");
  return report;
}

const entry = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : null;
if (entry && import.meta.url === entry) {
  await buildPrioritySourceReport(process.argv[2] || "data");
}
