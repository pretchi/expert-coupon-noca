import fs from "node:fs/promises";

const LIMIT = 120;
const GRACE_MS = 3 * 60 * 60 * 1000;
const now = Date.now();
const read = async path => JSON.parse(await fs.readFile(path, "utf8"));
const write = (path, data) => fs.writeFile(path, JSON.stringify(data, null, 2) + "\n");
const isScore = value => Number.isSafeInteger(value) && value >= 0;

async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (response.status === 429) throw Object.assign(new Error("Quota atteint (429)"), { stop: true });
  if (!response.ok) throw new Error(`HTTP ${response.status} pour ${url}`);
  return response.json();
}

function espnDetails(match) {
  const id = String(match.id || "");
  if (!/^espn-(?:soccer-)?\d+$/.test(id)) return null;
  const urls = [
    match.source_url,
    ...(Array.isArray(match.source_urls) ? match.source_urls : []),
    ...(Array.isArray(match.source_records) ? match.source_records.map(item => item?.source_url) : [])
  ].filter(Boolean);
  let slug = null;
  for (const value of urls) {
    try {
      const url = new URL(value);
      slug = url.pathname.match(/\/league\/([a-z0-9_.-]+)/i)?.[1]
        || url.pathname.match(/\/sports\/soccer\/([a-z0-9_.-]+)\//i)?.[1];
      if (slug) break;
    } catch {}
  }
  return slug ? { eventId: id.replace(/^espn-(?:soccer-)?/, ""), slug } : null;
}

async function fetchResult(match) {
  const id = String(match.id || "");
  if (id.startsWith("openligadb-")) {
    const url = `https://api.openligadb.de/getmatchdata/${encodeURIComponent(id.slice("openligadb-".length))}`;
    const row = await getJson(url);
    const final = row.matchIsFinished && (row.matchResults || []).find(result =>
      result.resultTypeID === 2 || result.resultOrderID === 2
    );
    if (!final) return null;
    return { home: Number(final.pointsTeam1), away: Number(final.pointsTeam2), url };
  }

  const details = espnDetails(match);
  if (!details) return null;
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(details.slug)}/summary?event=${encodeURIComponent(details.eventId)}`;
  const data = await getJson(url);
  const competition = data.header?.competitions?.[0];
  if (competition?.status?.type?.name !== "STATUS_FULL_TIME") return null;

  // Les rencontres décidées après prolongation ou aux tirs au but ne doivent
  // pas fausser le résultat 1X2 calculé sur les 90 minutes.
  const detail = [
    competition.status?.type?.detail,
    competition.status?.type?.shortDetail,
    competition.status?.displayClock
  ].filter(Boolean).join(" ").toUpperCase();
  if (/\b(AET|ET|PEN|PENS|EXTRA TIME|PENALT(?:Y|IES))\b/.test(detail)) return null;

  const score = side => {
    const raw = competition.competitors?.find(item => item.homeAway === side)?.score;
    if (raw === undefined || raw === null || raw === "") return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  };
  return { home: score("home"), away: score("away"), url };
}

const files = ["data/matches.json"];
for (const name of await fs.readdir("data/archive").catch(() => [])) {
  if (/^matches-\d{4}\.json$/.test(name)) files.push(`data/archive/${name}`);
}
const stores = [];
for (const path of files) {
  try {
    const data = await read(path);
    if (Array.isArray(data.matches)) stores.push({ path, data, changed: false });
  } catch (error) {
    if (path === "data/matches.json") throw error;
    console.warn(`Archive ignorée (${path}) : ${error.message}`);
  }
}

// Une même rencontre peut exister dans plusieurs fichiers : on ne fait qu'un
// appel réseau par identifiant, puis on propage le score à toutes ses copies.
const candidates = new Map();
for (const store of stores) {
  for (const match of store.data.matches) {
    if (String(match.sport || "").toLowerCase() !== "football") continue;
    const kickoff = Date.parse(match.date || match.kickoff || "");
    if (!Number.isFinite(kickoff) || kickoff >= now - GRACE_MS) continue;
    const hasScore = isScore(match.home_score) && isScore(match.away_score);
    if (hasScore && (match.archive_status === "finished" || match.status === "finished")) continue;
    const id = String(match.id || "");
    if (!id) continue;
    if (!candidates.has(id)) candidates.set(id, { match, stores: [] });
    candidates.get(id).stores.push(store);
  }
}

let updated = 0, waiting = 0, failed = 0, skipped = 0;
const due = [...candidates.entries()]
  .sort((a, b) => Date.parse(b[1].match.date || b[1].match.kickoff) - Date.parse(a[1].match.date || a[1].match.kickoff))
  .slice(0, LIMIT);

for (const [id, item] of due) {
  try {
    const result = await fetchResult(item.match);
    if (!result || !isScore(result.home) || !isScore(result.away)) {
      waiting++;
      continue;
    }
    const verifiedAt = new Date().toISOString();
    for (const store of stores) {
      let touched = false;
      for (const match of store.data.matches) {
        if (String(match.id) !== id) continue;
        Object.assign(match, {
          status: "finished",
          home_score: result.home,
          away_score: result.away,
          result_source: item.match.source || (id.startsWith("openligadb-") ? "OpenLigaDB" : "ESPN"),
          result_source_url: result.url,
          verified_at: verifiedAt
        });
        if (store.path.includes("/archive/")) match.archive_status = "finished";
        store.changed = true;
        touched = true;
      }
      if (touched) item.stores.push(store);
    }
    updated++;
  } catch (error) {
    failed++;
    console.warn(`${id} : ${error.message}`);
    if (error.stop) break;
  }
  await new Promise(resolve => setTimeout(resolve, 800));
}

for (const store of stores) if (store.changed) await write(store.path, store.data);
console.log(`Scores finaux : ${updated} mis à jour, ${waiting} en attente, ${failed} erreurs, ${skipped} ignorés, sur ${due.length} rencontres examinées.`);
