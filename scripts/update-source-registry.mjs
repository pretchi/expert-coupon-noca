import fs from "node:fs/promises";

const registryPath = "data/source-registry.json";
const matchesPath = "data/matches.json";
const now = new Date().toISOString();
const registry = JSON.parse(await fs.readFile(registryPath, "utf8"));
const data = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const matches = Array.isArray(data.matches) ? data.matches : [];
const known = new Map((registry.sources || []).map(source => [String(source.domain || "").toLowerCase(), source]));
const discovered = new Map((registry.discovered_sources || []).map(source => [String(source.domain || "").toLowerCase(), source]));
const observations = new Map();

function add(url, meta = {}) {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return;
  let parsed;
  try { parsed = new URL(url); } catch { return; }
  const domain = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const normalizedPath = parsed.pathname.replace(/\/(\d+)(?=\/|$)/g, "/{id}");
  const endpoint = domain + normalizedPath;
  const item = observations.get(domain) || {
    domain, urls: new Set(), endpoints: new Set(), sports: new Set(),
    roles: new Set(), competitions: new Set(), matchIds: new Set(),
    verifiedAt: [], observations: 0
  };
  item.observations++;
  if (item.urls.size < 100) item.urls.add(url);
  item.endpoints.add(endpoint);
  if (meta.sport) item.sports.add(meta.sport);
  if (meta.competition) item.competitions.add(meta.competition);
  if (meta.matchId) item.matchIds.add(String(meta.matchId));
  if (meta.verifiedAt && Number.isFinite(Date.parse(meta.verifiedAt))) item.verifiedAt.push(meta.verifiedAt);
  const path = parsed.pathname.toLowerCase();
  if (/scoreboard|events|fixtures|calendar/.test(path)) item.roles.add("fixtures_and_match_status");
  if (/schedule|results/.test(path)) item.roles.add("recent_results_and_team_form");
  if (/standings|table/.test(path)) item.roles.add("league_tables");
  if (/roster|athletes|injur|news|lineup/.test(path)) item.roles.add("team_news_rosters_and_lineups");
  if (!item.roles.size) item.roles.add("match_or_team_information");
  observations.set(domain, item);
}

function visit(value, meta, seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) { for (const entry of value) visit(entry, meta, seen); return; }
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === "string" && /url$/i.test(key)) {
      add(child, { ...meta, verifiedAt: value.verified_at || value.verifiedAt || meta.verifiedAt });
    } else if (child && typeof child === "object") {
      visit(child, { ...meta, verifiedAt: value.verified_at || value.verifiedAt || meta.verifiedAt }, seen);
    }
  }
}

for (const match of matches) {
  const meta = { sport: match.sport, competition: match.competition, matchId: match.id, verifiedAt: match.verified_at };
  for (const key of ["source_url", "source_urls"]) {
    const value = match[key];
    if (Array.isArray(value)) value.forEach(url => add(url, meta));
    else add(value, meta);
  }
  visit(match.source_records || [], meta);
  visit(match.recent_results || [], meta);
  visit(match.statistics || {}, meta);
  visit(match.analysis_evidence || {}, meta);
}

const sorted = values => [...values].filter(Boolean).sort((a, b) => String(a).localeCompare(String(b)));
for (const [domain, item] of observations) {
  const knownSource = known.get(domain);
  const prior = discovered.get(domain) || {};
  const firstSeen = prior.first_seen || knownSource?.first_seen || now;
  const verified = item.verifiedAt.sort().at(-1) || prior.last_verified || knownSource?.last_verified || null;
  const record = {
    ...prior,
    id: prior.id || knownSource?.id || `discovered-${domain.replace(/[^a-z0-9]+/g, "-")}`,
    name: prior.name || knownSource?.name || domain,
    domain,
    roles: sorted(new Set([...(prior.roles || []), ...(knownSource?.role || []), ...item.roles])),
    sports: sorted(new Set([...(prior.sports || []), ...(knownSource?.sports || []), ...item.sports])),
    competitions: sorted(new Set([...(prior.competitions || []), ...item.competitions])),
    endpoint_patterns: sorted(new Set([...(prior.endpoint_patterns || []), ...item.endpoints])),
    example_urls: sorted(new Set([...(prior.example_urls || []), ...item.urls])).slice(0, 100),
    match_ids_sample: sorted(new Set([...(prior.match_ids_sample || []), ...item.matchIds])).slice(0, 100),
    first_seen: firstSeen,
    last_seen: now,
    last_verified: verified,
    discovery_count: (prior.discovery_count || 0) + item.observations,
    status: knownSource ? (knownSource.status || "registered") : (prior.status || "discovered_pending_review"),
    registration_note: knownSource
      ? "Source déjà répertoriée ; points d'accès et usages observés mis à jour automatiquement."
      : "Source découverte automatiquement ; vérifier la couverture, les limites, les conditions et les droits de réutilisation avant activation."
  };
  discovered.set(domain, record);
}
registry.discovered_sources = [...discovered.values()].sort((a, b) => a.domain.localeCompare(b.domain));
registry.updated_at = now;
registry.discovery_summary = {
  domains_catalogued: registry.discovered_sources.length,
  newly_discovered_pending_review: registry.discovered_sources.filter(source => source.status === "discovered_pending_review").length,
  observed_this_run: observations.size,
  match_records_scanned: matches.length
};
await fs.writeFile(registryPath, JSON.stringify(registry, null, 2) + "\n");
console.log(`Source registry updated: ${observations.size} domains observed, ${registry.discovered_sources.length} catalogued.`);
