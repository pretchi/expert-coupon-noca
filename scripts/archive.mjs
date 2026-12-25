import fs from "node:fs/promises";

const now = new Date();
const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
const staleLiveThreshold = 6 * 60 * 60 * 1000;
const inputPath = "data/matches.json";
const archiveDir = "data/archive";
const payload = JSON.parse(await fs.readFile(inputPath, "utf8"));
const active = Array.isArray(payload.matches) ? payload.matches : [];
const keep = [];
const moved = new Map();
let statusesUpdated = 0;

function archiveKey(match) {
  if (match.source && match.id) return `${match.source}:${match.id}`;
  return `${String(match.home).toLowerCase()}|${String(match.away).toLowerCase()}|${match.date}`;
}

for (const original of active) {
  const kickoff = Date.parse(original.date || "");
  // Ne jamais archiver une fiche sans date fiable ni la date sentinelle Unix 1970.
  if (!Number.isFinite(kickoff) || kickoff <= 0 || String(original.date || "").startsWith("1970-01-01")) {
    keep.push(original);
    continue;
  }
  const staleLive = original.status === "live" && Number.isFinite(kickoff)
    && now.getTime() - kickoff > staleLiveThreshold;
  const match = staleLive
    ? {
        ...original,
        status: "unknown",
        status_detail: [original.status_detail, "Ancien statut en direct expiré après 6 h sans confirmation ; résultat en attente."].filter(Boolean).join(" ")
      }
    : original;
  if (staleLive) statusesUpdated++;
  const explicitlyFinished = match.status === "finished";
  const safelyPast = Number.isFinite(kickoff) && kickoff < cutoff && match.status !== "live";
  if (!explicitlyFinished && !safelyPast) {
    keep.push(match);
    continue;
  }
  const year = new Date(match.date).getUTCFullYear();
  const entry = {
    ...match,
    archive_status: explicitlyFinished ? "finished" : "past_result_unconfirmed",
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
    merged.set(key, old ? { ...old, ...match, archived_at: old.archived_at || match.archived_at } : match);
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
await fs.writeFile(indexPath, JSON.stringify({
  generated_at: now.toISOString(),
  total_archived: archiveTotal,
  years: refreshed
}, null, 2) + "\n");

if (archivedCount > 0 || statusesUpdated > 0) {
  payload.matches = keep.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  payload.count = keep.length;
  payload.generated_at = now.toISOString();
  if (archivedCount > 0) payload.archived_this_run = archivedCount;
  await fs.writeFile(inputPath, JSON.stringify(payload, null, 2) + "\n");
}
console.log(`Archived ${archivedCount} fixtures; expired ${statusesUpdated} stale live labels; ${keep.length} remain active; archive total: ${archiveTotal}.`);
