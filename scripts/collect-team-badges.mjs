import fs from "node:fs/promises";

const leagues = [
  ...[
    "eng.1","eng.2","eng.3","eng.4","sco.1","sco.2","ger.1","ger.2","ita.1","ita.2","fra.1","fra.2","esp.1","esp.2","ned.1","ned.2","bel.1","bel.2",
    "uefa.champions","uefa.europa","uefa.europa.conf","uefa.nations","uefa.womens.champions","usa.1","usa.2","usa.nwsl","mex.1","mex.2","bra.1","bra.2","arg.1","arg.2","por.1","por.2",
    "tur.1","tur.2","ksa.1","jpn.1","aus.1","fifa.world"
  ].map(slug => ({ sport: "soccer", dataSport: "football", slug })),
  { sport: "basketball", dataSport: "basketball", slug: "nba" },
  { sport: "basketball", dataSport: "basketball", slug: "mens-college-basketball" }
];

const teams = [];
const errors = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

for (const [index, league] of leagues.entries()) {
  if (index) await sleep(180);
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/${league.sport}/${league.slug}/scoreboard?limit=500`;
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-team-badges/1.0" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.events)) throw new Error("Calendrier ESPN inattendu");
    for (const event of payload.events) {
      for (const competition of event.competitions || []) {
        for (const competitor of competition.competitors || []) {
          const team = competitor?.team;
          if (!team) continue;
          const logo = team.logo || team.logos?.find(item => item?.href)?.href || null;
          if (!logo) continue;
          let parsed;
          try { parsed = new URL(logo); } catch { continue; }
          if (parsed.protocol !== "https:" || !parsed.hostname.endsWith("espncdn.com")) continue;
          const names = [...new Set([
            team.displayName,
            team.location && team.name ? `${team.location} ${team.name}` : null,
            team.shortDisplayName
          ].filter(value => typeof value === "string" && value.trim()))];
          if (!names.length) continue;
          teams.push({
            sport: league.dataSport,
            league: league.slug,
            team_id: team.id ? String(team.id) : null,
            names,
            logo: parsed.href
          });
        }
      }
    }

    // Also load the league's complete team catalogue, not only teams playing today.
    // This supplies exact ESPN fallback badges for future fixtures across the season.
    try {
      const teamsUrl = `https://site.api.espn.com/apis/site/v2/sports/${league.sport}/${league.slug}/teams?limit=1000`;
      const teamsResponse = await fetch(teamsUrl, {
        headers: { accept: "application/json", "user-agent": "ExpertCoupon-team-badges/1.0" },
        signal: AbortSignal.timeout(10000)
      });
      if (!teamsResponse.ok) throw new Error(`HTTP ${teamsResponse.status}`);
      const teamsPayload = await teamsResponse.json();
      const listedTeams = (teamsPayload.sports || [])
        .flatMap(sport => sport.leagues || [])
        .flatMap(item => item.teams || [])
        .map(item => item.team || item)
        .filter(Boolean);
      for (const team of listedTeams) {
        const logo = team.logo || team.logos?.find(item => item?.href)?.href || null;
        if (!logo) continue;
        let parsed;
        try { parsed = new URL(logo); } catch { continue; }
        if (parsed.protocol !== "https:" || !parsed.hostname.endsWith("espncdn.com")) continue;
        const names = [...new Set([
          team.displayName,
          team.location && team.name ? `${team.location} ${team.name}` : null,
          team.shortDisplayName,
          team.name
        ].filter(value => typeof value === "string" && value.trim()))];
        if (!names.length) continue;
        teams.push({
          sport: league.dataSport,
          league: league.slug,
          team_id: team.id ? String(team.id) : null,
          names,
          logo: parsed.href
        });
      }
    } catch (error) {
      errors.push({ sport: league.dataSport, league: league.slug, endpoint: "teams", error: String(error) });
      console.warn(`Catalogue complet ESPN indisponible pour ${league.slug}: ${error}`);
    }
  } catch (error) {
    errors.push({ sport: league.dataSport, league: league.slug, error: String(error) });
    console.warn(`Tableau ESPN indisponible pour ${league.slug}: ${error}`);
  }
}

const unique = [...new Map(teams.map(team =>
  [`${team.sport}|${team.team_id || team.names[0]}|${team.logo}`, team]
)).values()];
if (!unique.length) throw new Error("Aucun blason officiel récupéré ; fichier précédent conservé.");

await fs.mkdir("data", { recursive: true });
await fs.writeFile("data/team-badges.json", JSON.stringify({
  schema_version: 1,
  source: "ESPN scoreboard team metadata",
  generated_at: new Date().toISOString(),
  leagues_checked: leagues.length,
  teams_count: unique.length,
  teams: unique,
  errors
}, null, 2) + "\n");
console.log(`Blasons récupérés : ${unique.length} équipes ; ligues consultées : ${leagues.length} ; erreurs : ${errors.length}`);
