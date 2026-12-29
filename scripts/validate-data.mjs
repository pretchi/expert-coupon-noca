import fs from "node:fs/promises";

const matchesPath = "data/matches.json";
const registryPath = "data/source-registry.json";
const fail = message => { console.error("DATA VALIDATION FAILED:", message); process.exitCode = 1; };
const matchesPayload = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const registry = JSON.parse(await fs.readFile(registryPath, "utf8"));
if (!Array.isArray(matchesPayload.matches)) fail("data/matches.json must contain a matches array");
if (!Array.isArray(registry.sources) || !Array.isArray(registry.candidate_sources)) fail("source registry is incomplete");
const allowed = new Set(registry.sources.flatMap(source => [source.name, source.id, ...(Array.isArray(source.aliases) ? source.aliases : [])]).filter(Boolean));
const competitionAliases = new Map([
  ["english league championship", "english championship"],
  ["scottish premier league", "scottish premiership"]
]);
const normalizeCompetition = value => {
  const normalized = String(value || "").normalize("NFKD")
    .replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return competitionAliases.get(normalized) || normalized;
};
const seen = new Set();
let provenanceMissing = 0;
for (const match of matchesPayload.matches || []) {
  const sport = String(match.sport || "").trim().toLowerCase();
  if (!new Set(["football", "basketball"]).has(sport)) {
    fail("unsupported active sport: " + String(match.sport || "unknown"));
    continue;
  }
  const fixtureSources = Array.isArray(match.sources) ? match.sources : [];
  if (sport === "basketball") {
    const allowedBasketballSources = new Set([
      "espn-fixtures", "ESPN public scoreboard", "ESPN",
      "sportapi-free-football-basketball", "SportAPI.ai"
    ]);
    const recordedSources = [
      ...fixtureSources,
      ...(match.source ? [match.source] : []),
      ...(Array.isArray(match.source_records) ? match.source_records.map(record => record?.source) : [])
    ].filter(Boolean).map(source => String(source).trim());
    if (!recordedSources.some(source => allowedBasketballSources.has(source))) {
      fail("basketball fixture has no ESPN or SportAPI.ai provenance: " + String(match.id || "unknown"));
      continue;
    }
    const forbidden = recordedSources.filter(source => !allowedBasketballSources.has(source));
    if (forbidden.length) {
      fail("basketball fixture uses a forbidden source (" + [...new Set(forbidden)].join(", ") + "): " + String(match.id || "unknown"));
      continue;
    }
  }
  if (!match.id || !match.home || !match.away || !Number.isFinite(Date.parse(match.date))) {
    fail("fixture missing ID, team or valid date");
    continue;
  }
  const key = [match.sport, normalizeCompetition(match.competition), match.home, match.away, match.date].join("|").toLowerCase();
  if (seen.has(key)) fail("duplicate fixture: " + key);
  seen.add(key);
  if (!Array.isArray(match.sources) || !match.sources.length) provenanceMissing++;
  for (const source of match.sources || []) {
    if (!allowed.has(source)) fail("fixture references unregistered source: " + source);
  }
  if (match.source_records && !Array.isArray(match.source_records)) fail("source_records must be an array");
}
if (provenanceMissing) console.warn("Fixtures without explicit source arrays:", provenanceMissing);
console.log("Validated", (matchesPayload.matches || []).length, "fixtures and", registry.sources.length, "registered sources.");
