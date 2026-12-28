import fs from "node:fs/promises";

const MATCHES = "data/matches.json";
const CACHE = "data/sportscore-basketball-cache.json";
const now = Date.now();
const end = now + 14 * 86400000;
const read = async (path, fallback) => { try { return JSON.parse(await fs.readFile(path, "utf8")); } catch { return fallback; } };
const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const flagForCountry = value => {
  const key = normalize(value);
  const flags = {
    "united states":"🇺🇸","united states of america":"🇺🇸","usa":"🇺🇸","us":"🇺🇸","argentina":"🇦🇷","spain":"🇪🇸","france":"🇫🇷",
    "germany":"🇩🇪","italy":"🇮🇹","greece":"🇬🇷","turkey":"🇹🇷","turkiye":"🇹🇷",
    "serbia":"🇷🇸","lithuania":"🇱🇹","israel":"🇮🇱","australia":"🇦🇺","canada":"🇨🇦",
    "brazil":"🇧🇷","china":"🇨🇳","japan":"🇯🇵","south korea":"🇰🇷","united kingdom":"🇬🇧",
    "england":"🏴","netherlands":"🇳🇱","belgium":"🇧🇪","algeria":"🇩🇿","morocco":"🇲🇦"
  };
  return flags[key] || null;
};
const imageUrl = value => {
  try {
    const url = new URL(String(value || ""));
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && (host === "sportscore.com" || host.endsWith(".sportscore.com") ||
      host === "espncdn.com" || host.endsWith(".espncdn.com") || host === "thesportsdb.com" ||
      host.endsWith(".thesportsdb.com")) ? url.href : null;
  } catch { return null; }
};
const payload = await read(MATCHES, { matches: [] });
const cache = await read(CACHE, { matches: [] });
const rows = (Array.isArray(payload.matches) ? payload.matches : []).filter(match => Number.isFinite(Date.parse(match.date || "")));
const incoming = (Array.isArray(cache.matches) ? cache.matches : []).filter(match => {
  const kickoff = Date.parse(match.date || "");
  return match.sport === "basketball" && match.status === "upcoming" &&
    Number.isFinite(kickoff) && kickoff > now && kickoff <= end &&
    match.home && match.away && match.source_url;
}).map(match => {
  const league = normalize(match.competition);\n  const country = match.country || match.competition_country || (/national basketball association|nba|g league|wnba/.test(league) ? "United States" : /argentinian|liga nacional/.test(league) ? "Argentina" : /spanish|acb|liga endesa/.test(league) ? "Spain" : /french|betclic elite/.test(league) ? "France" : null);
  const flag = flagForCountry(country);
  return {
    ...match,
    country,
    country_flag: flag,
    home_country: match.home_country || country,
    away_country: match.away_country || country,
    home_flag: match.home_flag || flag,
    away_flag: match.away_flag || flag,
    home_badge_url: imageUrl(match.home_badge_url || match.home_logo),
    away_badge_url: imageUrl(match.away_badge_url || match.away_logo)
  };
});
const byIdentity = new Map();
for (const match of [...rows, ...incoming]) {
  const key = [String(match.sport || "").toLowerCase(), normalize(match.home), normalize(match.away),
    new Date(Date.parse(match.date)).toISOString()].join("|");
  const previous = byIdentity.get(key);
  if (!previous || (match.sport === "basketball" && (match.source_records || []).length > (previous.source_records || []).length)) {
    byIdentity.set(key, { ...previous, ...match,
      source_records: [...new Map([...(previous?.source_records || []), ...(match.source_records || [])]
        .map(record => [[record.source, record.source_url, record.external_id].join("|"), record])).values()],
      sources: [...new Set([...(previous?.sources || []), ...(match.sources || [])])]
    });
  } else if (previous) {
    previous.source_records = [...new Map([...(previous.source_records || []), ...(match.source_records || [])]
      .map(record => [[record.source, record.source_url, record.external_id].join("|"), record])).values()];
    previous.sources = [...new Set([...(previous.sources || []), ...(match.sources || [])])];
  }
}
const merged = [...byIdentity.values()].sort((a,b) => Date.parse(a.date) - Date.parse(b.date));
payload.matches = merged;
payload.count = merged.length;
payload.generated_at = new Date().toISOString();
await fs.writeFile(MATCHES, JSON.stringify(payload) + "\\n");
console.log("Basketball merge:", incoming.length, "verified upcoming fixtures read;", merged.filter(match => match.sport === "basketball").length, "basketball fixtures active.");
