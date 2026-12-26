import fs from "node:fs/promises";

const now = new Date();
const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
const inputPath = "data/matches.json";
const archiveDir = "data/archive";
const payload = JSON.parse(await fs.readFile(inputPath, "utf8"));
const active = Array.isArray(payload.matches) ? payload.matches : [];
const keep = [];
const moved = new Map();

function archiveKey(match) {
  if (match.source && match.id) return `${match.source}:${match.id}`;
  return `${String(match.home).toLowerCase()}|${String(match.away).toLowerCase()}|${match.date}`;
}

for (const original of active) {
  // SportScore is an isolated, page-only live source. Never move its records
  // into the central historical archive, even if one is accidentally copied
  // into data/matches.json by another process.
  const sourceNames = [
    original.source,
    ...(Array.isArray(original.sources) ? original.sources : []),
    ...(Array.isArray(original.source_records) ? original.source_records.map(item => item?.source) : [])
  ].filter(Boolean).map(value => String(value).trim().toLowerCase());
  if (sourceNames.some(value => value === "sportscore" || value.includes("sportscore.com"))) {
    keep.push(original);
    continue;
  }
  const kickoff = Date.parse(original.date || "");
  // Ne jamais archiver une fiche sans date fiable ni la date sentinelle Unix 1970.
  if (!Number.isFinite(kickoff) || kickoff <= 0 || String(original.date || "").startsWith("1970-01-01")) {
    keep.push(original);
    continue;
  }
  const match = original;
  const sourceStatus = String(match.status || "").toLowerCase().replace(/[.\s-]+/g, "_");
  const explicitlyFinished = /^(finished|final|full_time|ft|completed|ended|post|after_extra_time)$/.test(sourceStatus);
  const explicitlyStarted = /^(live|live_now|started|match_started|in|in_progress|inprogress|in_play|playing|playing_now|1h|2h|3h|4h|ht|half_time|halftime|break|1st_half|first_half|2nd_half|second_half|extra_time|overtime|penalties|q[1-4]|quarter_[1-4]|period_[1-4]|1st_period|2nd_period|3rd_period|4th_period|1st_quarter|2nd_quarter|3rd_quarter|4th_quarter)$/.test(sourceStatus);
  // Any source-confirmed started match leaves active fixtures immediately and is archived,
  // including live periods/halves. A past kickoff alone is not enough to claim it started.
  const safelyPast = Number.isFinite(kickoff) && kickoff < cutoff && !explicitlyStarted;
  if (!explicitlyFinished && !explicitlyStarted && !safelyPast) {
    keep.push(match);
    continue;
  }
  const year = new Date(match.date).getUTCFullYear();
  const entry = {
    ...match,
    archive_status: explicitlyFinished ? "finished" : explicitlyStarted ? "in_progress" : "past_result_unconfirmed",
    archived_at: now.toISOString()
  };
  if (!moved.has(year)) moved.set(year, []);
  moved.get(year).push(entry);
}

await fs.mkdir(archiveDir, { recursive: true });
const indexPath = `${archiveDir}/index.json`;
let index = { generated_at: null, years: [] };
try {
  const previousIndex = JSON.parse(await fs.readFile(indexPath, "utf8"));
  if (Array.isArray(previousIndex.years)) index = previousIndex;
} catch {}

for (const [year, additions] of moved) {
  const file = `${archiveDir}/matches-${year}.json`;
  let existing = [];
  try {
    const previous = JSON.parse(await fs.readFile(file, "utf8"));
    if (Array.isArray(previous.matches)) existing = previous.matches;
  } catch {}
  const merged = new Map();
  for (const match of [...existing, ...additions]) {
    const key = archiveKey(match);
    const old = merged.get(key);
    if (!old) {
      merged.set(key, match);
      continue;
    }
    const oldIsFinished = old.archive_status === "finished" || /^(finished|final|full_time|ft|completed|ended|post|after_extra_time)$/.test(String(old.status || "").toLowerCase().replaceAll(".", "_").replaceAll(" ", "_").replaceAll("-", "_"));
    const incomingIsFinished = match.archive_status === "finished" || /^(finished|final|full_time|ft|completed|ended|post|after_extra_time)$/.test(String(match.status || "").toLowerCase().replaceAll(".", "_").replaceAll(" ", "_").replaceAll("-", "_"));
    // A later stale LIVE snapshot must never overwrite a result already confirmed final.
    const keepFinal = oldIsFinished && !incomingIsFinished;
    merged.set(key, {
      ...old,
      ...match,
      ...(keepFinal ? {
        status: old.status,
        archive_status: "finished",
        home_score: old.home_score ?? match.home_score ?? null,
        away_score: old.away_score ?? match.away_score ?? null
      } : {}),
      archived_at: old.archived_at || match.archived_at
    });
  }
  const matches = [...merged.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  await fs.writeFile(file, JSON.stringify({ year, count: matches.length, updated_at: now.toISOString(), matches }, null, 2) + "\n");
}

const archivedCount = [...moved.values()].reduce((sum, list) => sum + list.length, 0);
const years = new Set(index.years.map(item => Number(item.year)));
for (const year of moved.keys()) years.add(year);
const refreshed = [];
for (const year of [...years].sort((a, b) => b - a)) {
  const file = `${archiveDir}/matches-${year}.json`;
  try {
    const data = JSON.parse(await fs.readFile(file, "utf8"));
    refreshed.push({ year, file, count: Array.isArray(data.matches) ? data.matches.length : 0 });
  } catch {}
}
const archiveTotal = refreshed.reduce((sum, item) => sum + item.count, 0);
// Keep the archive heartbeat current even on runs with no new completed fixtures.
if (archivedCount > 0 || !index.generated_at) {
  await fs.writeFile(indexPath, JSON.stringify({
    generated_at: now.toISOString(),
    total_archived: archiveTotal,
    years: refreshed
  }, null, 2) + "\n");
}

if (archivedCount > 0) {
  payload.matches = keep.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  payload.count = keep.length;
  payload.generated_at = now.toISOString();
  if (archivedCount > 0) payload.archived_this_run = archivedCount;
  await fs.writeFile(inputPath, JSON.stringify(payload, null, 2) + "\n");
}
console.log(`Archived ${archivedCount} started/finished or safely past fixtures; ${keep.length} remain active; archive total: ${archiveTotal}.`);
