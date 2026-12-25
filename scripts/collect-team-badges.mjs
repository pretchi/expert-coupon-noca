import fs from "node:fs/promises";

const leagues = [
  ...[
    "eng.1","eng.2","sco.1","ger.1","ita.1","fra.1","esp.1","ned.1","bel.1",
    "uefa.champions","uefa.europa","usa.1","mex.1","bra.1","arg.1","por.1",
    "tur.1","ksa.1","uefa.nations","fifa.world"
  ].map(slug => ({ sport: "football", slug })),
  { sport: "basketball", slug: "nba" },
  { sport: "basketball", slug: "mens-college-basketball" }
];

const teams = [];
const errors = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

for (const [index, league] of leagues.entries()) {
  if (index) await sleep(180);
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/${league.sport}/${league.slug}/teams?limit=500`;
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-team-badges/1.0" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const entries = payload.sports?.[0]?.leagues?.[0]?.teams;
    if (!Array.isArray(entries)) throw new Error("Catalogue équipes absent ou format inattendu");
    for (const entry of entries) {
      const team = entry?.team || entry;
      const logo = team?.logo || team?.logos?.find(item => item?.href)?.href || null;
      if (!logo) continue;
      let parsed;
      try { parsed = new URL(logo); } catch { continue; }
      if (parsed.protocol !== "https:" || !parsed.hostname.endsWith("espncdn.com")) continue;
      const names = [...new Set([team.displayName, team.name, team.shortDisplayName]
        .filter(value => typeof value === "string" && value.trim()))];
      if (!names.length) continue;
      teams.push({
        sport: league.sport,
        league: league.slug,
        team_id: team.id ? String(team.id) : null,
        names,
        logo: parsed.href
      });
    }
  } catch (error) {
    errors.push({ sport: league.sport, league: league.slug, error: String(error) });
    console.warn(`Catalogue ESPN indisponible pour ${league.slug}: ${error}`);
  }
}

const unique = [...new Map(teams.map(team =>
  [`${team.sport}|${team.team_id || team.names[0]}|${team.logo}`, team]
)).values()];
if (!unique.length) throw new Error("Aucun blason officiel récupéré ; fichier précédent conservé.");

await fs.mkdir("data", { recursive: true });
await fs.writeFile("data/team-badges.json", JSON.stringify({
  schema_version: 1,
  source: "ESPN team catalogues",
  generated_at: new Date().toISOString(),
  leagues_checked: leagues.length,
  teams_count: unique.length,
  teams: unique,
  errors
}, null, 2) + "\n");
console.log(`Blasons récupérés : ${unique.length} équipes ; ligues consultées : ${leagues.length} ; erreurs : ${errors.length}`);
