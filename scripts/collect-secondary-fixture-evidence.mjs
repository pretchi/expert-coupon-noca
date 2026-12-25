import fs from "node:fs/promises";

const now = new Date();
const today = now.toISOString().slice(0, 10);
const dayStart = Date.parse(today + "T00:00:00Z");
const windowStart = dayStart - 7 * 86400000;
const windowEnd = dayStart + 31 * 86400000;
const statusPath = "data/secondary-sources-status.json";
const evidencePath = "data/secondary-fixture-evidence.json";
const matchesPath = "data/matches.json";
const normalize = value => String(value || "").normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const validTeam = value => typeof value === "string" && value.trim().length >= 2
  && !/^(tbd|tbc|tba|unknown|home|away|team [ab])$/i.test(value.trim());
const safeFetch = async url => {
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "ExpertCoupon-SecondaryFixtureAudit/1.0" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
};
let status = { schema_version: 1, generated_at: null, sources: {} };
try { status = { ...status, ...JSON.parse(await fs.readFile(statusPath, "utf8")) }; } catch {}
let current = { matches: [] };
try { current = JSON.parse(await fs.readFile(matchesPath, "utf8")); } catch {}
const matches = Array.isArray(current.matches) ? current.matches : [];
let previousEvidence = [];
try {
  const old = JSON.parse(await fs.readFile(evidencePath, "utf8"));
  previousEvidence = Array.isArray(old.records) ? old.records : [];
} catch {}
const evidence = new Map(previousEvidence.map(row => [row.evidence_id, row]));
const stats = { fetched: 0, parsed: 0, matched_existing: 0, unmatched_reference_only: 0, rejected: 0, errors: [] };
const sources = [
  { id: "sporting-events-football", name: "Sporting Events Football", url: "https://sporting-events.org/data/football.json", license: "Free with visible attribution link", sport: "football", source_url: "https://sporting-events.org/data/" },
  { id: "sporting-events-basketball", name: "Sporting Events Basketball", url: "https://sporting-events.org/data/basketball.json", license: "Free with visible attribution link", sport: "basketball", source_url: "https://sporting-events.org/data/" },
  ...["en.1", "de.1", "es.1", "it.1", "fr.1"].map((league, index) => ({
    id: "openfootball-" + league, name: "OpenFootball " + league,
    url: "https://raw.githubusercontent.com/openfootball/football.json/master/2026-27/" + league + ".json",
    license: "CC0-1.0", sport: "football",
    source_url: "https://github.com/openfootball/football.json"
  }))
];
function eventDate(date, time) {
  const d = String(date || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  if (time && /^\d{2}:\d{2}(:\d{2})?$/.test(String(time))) {
    const iso = d + "T" + (String(time).length === 5 ? time + ":00" : time) + "Z";
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? { iso: new Date(ms).toISOString(), precision: "minute", day: d } : null;
  }
  return { iso: d, precision: "date", day: d };
}
function addEvidence(row) {
  const date = eventDate(row.date, row.time);
  if (!date) { stats.rejected++; return; }
  const ms = Date.parse(date.day + "T00:00:00Z");
  if (ms < windowStart || ms >= windowEnd) return;
  if (!validTeam(row.home) || !validTeam(row.away) || normalize(row.home) === normalize(row.away)) {
    stats.rejected++; return;
  }
  const evidenceId = row.evidence_id;
  const record = {
    evidence_id: evidenceId, sport: row.sport, home: row.home.trim(), away: row.away.trim(),
    date: date.iso, date_precision: date.precision, competition: row.competition || null,
    venue: row.venue || null, country: row.country || null,
    source: row.source, source_url: row.source_url, event_url: row.event_url || null,
    external_id: String(row.external_id || evidenceId), dataset_generated_at: row.dataset_generated_at || null,
    retrieved_at: now.toISOString(), license: row.license
  };
  evidence.set(evidenceId, record);
  stats.parsed++;
  const h = normalize(row.home), a = normalize(row.away);
  const candidate = matches.find(match => {
    if (String(match.sport || "").toLowerCase() !== row.sport) return false;
    const mh = normalize(match.home), ma = normalize(match.away);
    if (!((mh === h && ma === a) || (mh === a && ma === h))) return false;
    const matchMs = Date.parse(match.date || "");
    if (!Number.isFinite(matchMs)) return false;
    const targetMs = Date.parse(date.day + "T00:00:00Z");
    return Math.abs(new Date(matchMs).setUTCHours(0,0,0,0) - targetMs) <= 86400000;
  });
  if (!candidate) { stats.unmatched_reference_only++; return; }
  const sourceRecord = {
    source: row.source, source_url: row.source_url, source_event_url: row.event_url || null,
    external_id: String(row.external_id || evidenceId), verified_at: now.toISOString(),
    dataset_generated_at: row.dataset_generated_at || null, date_precision: date.precision,
    license: row.license, role: "secondary_fixture_cross_check",
    independence: "unverified_upstream_lineage_do_not_count_as_independent_confirmation"
  };
  const records = [...(candidate.source_records || [])];
  const key = sourceRecord.source + "|" + sourceRecord.external_id;
  if (!records.some(item => item.source === sourceRecord.source && String(item.external_id || "") === sourceRecord.external_id)) {
    records.push(sourceRecord);
    candidate.source_records = records;
    candidate.sources = [...new Set([...(candidate.sources || (candidate.source ? [candidate.source] : [])), row.source])];
    candidate.source_urls = [...new Set([...(candidate.source_urls || []), row.source_url])];
    stats.matched_existing++;
  }
}
for (const source of sources) {
  const prior = status.sources[source.id] || {};
  if (prior.last_attempt_date === today) continue;
  status.sources[source.id] = { ...prior, last_attempt_date: today, state: "request_started", url: source.url };
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
  try {
    const payload = await safeFetch(source.url);
    stats.fetched++;
    if (source.id.startsWith("sporting-events-")) {
      if (!Array.isArray(payload.events) || !payload.generated) throw new Error("Unexpected Sporting Events JSON schema");
      const generatedMs = Date.parse(payload.generated);
      if (!Number.isFinite(generatedMs) || now.getTime() - generatedMs > 36 * 60 * 60 * 1000 || generatedMs > now.getTime() + 60 * 60 * 1000) throw new Error("Sporting Events dataset is stale or has an invalid generated timestamp");
      for (const item of payload.events) {
        const home = item.home_team, away = item.away_team;
        if (!validTeam(home) || !validTeam(away)) { stats.rejected++; continue; }
        addEvidence({
          evidence_id: source.id + ":" + item.match, sport: source.sport, home, away,
          date: item.date_utc, time: item.time_utc, competition: payload.competition,
          venue: item.city || null, country: item.country || null, source: "Sporting Events",
          source_url: source.source_url, event_url: item.url || null,
          external_id: item.match, dataset_generated_at: payload.generated, license: source.license
        });
      }
      status.sources[source.id] = { state: "completed", last_attempt_date: today,
        generated_at: payload.generated, events_seen: payload.events.length, url: source.url,
        attribution_required: true, retrieved_at: now.toISOString() };
    } else {
      if (!Array.isArray(payload.matches)) throw new Error("Unexpected OpenFootball JSON schema");
      for (const item of payload.matches) {
        const [homeScore, awayScore] = Array.isArray(item.score?.ft) ? item.score.ft : [];
        addEvidence({
          evidence_id: source.id + ":" + item.date + ":" + normalize(item.team1) + ":" + normalize(item.team2),
          sport: "football", home: item.team1, away: item.team2, date: item.date,
          competition: payload.name || source.id, source: "OpenFootball",
          source_url: source.source_url, event_url: null, external_id: item.date + ":" + item.team1 + ":" + item.team2,
          dataset_generated_at: null, license: source.license
        });
        const key = source.id + ":" + item.date + ":" + normalize(item.team1) + ":" + normalize(item.team2);
        if (evidence.has(key) && homeScore !== null && homeScore !== undefined && awayScore !== null && awayScore !== undefined && Number.isFinite(Number(homeScore)) && Number.isFinite(Number(awayScore))) {
          evidence.get(key).published_full_time_score = [Number(homeScore), Number(awayScore)];
        }
      }
      status.sources[source.id] = { state: "completed", last_attempt_date: today,
        matches_seen: payload.matches.length, competition: payload.name || null, url: source.url,
        license: source.license, retrieved_at: now.toISOString() };
    }
  } catch (error) {
    status.sources[source.id] = { state: "skipped_for_today", last_attempt_date: today,
      url: source.url, error: String(error).slice(0, 240), retrieved_at: now.toISOString() };
    stats.errors.push({ source: source.id, error: String(error).slice(0, 200) });
  }
}
current.matches = matches;
current.count = matches.length;
if (stats.matched_existing) {
  current.generated_at = now.toISOString();
  await fs.writeFile(matchesPath, JSON.stringify(current) + "\n");
}
const records = [...evidence.values()].filter(row => {
  const ms = Date.parse(String(row.date).slice(0, 10) + "T00:00:00Z");
  return Number.isFinite(ms) && ms >= windowStart && ms < windowEnd;
});
const result = {
  schema_version: 1, generated_at: now.toISOString(),
  policy: "Secondary fixture references only. Never create active fixtures from these records alone. Date-only data never supplies a kickoff time. Upstream lineage is not yet proven independent.",
  attribution: "Sporting Events: visible link to https://sporting-events.org/data/; OpenFootball: CC0-1.0.",
  stats: { ...stats, evidence_records_retained: records.length },
  records
};
await fs.writeFile(evidencePath, JSON.stringify(result, null, 2) + "\n");
status.generated_at = now.toISOString();
status.last_run = { ...stats, evidence_records_retained: records.length };
await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
console.log("Secondary source audit:", JSON.stringify(status.last_run));
