import fs from "node:fs/promises";

const matchesFile = "data/matches.json";
const boardFile = "data/agent-board.json";
const input = JSON.parse(await fs.readFile(matchesFile, "utf8"));
const board = JSON.parse(await fs.readFile(boardFile, "utf8"));
const matches = Array.isArray(input.matches) ? input.matches : [];
const priority = Array.isArray(board.priority_queue) ? board.priority_queue : [];
const priorityIds = new Set(priority.map(item => String(item.match_id)));
const selected = matches.filter(match => priorityIds.has(String(match.id)) && match.sport === "football");
const base = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams";
const leagueSlugs = new Map([
  ["English Premier League","eng.1"],["English Championship","eng.2"],
  ["Scottish Premiership","sco.1"],["German Bundesliga","ger.1"],
  ["Italian Serie A","ita.1"],["French Ligue 1","fra.1"],
  ["Spanish La Liga","esp.1"],["Dutch Eredivisie","ned.1"],
  ["Belgian Pro League","bel.1"],["UEFA Champions League","uefa.champions"],
  ["UEFA Europa League","uefa.europa"],["MLS","usa.1"],["Liga MX","mex.1"],
  ["Brazilian Serie A","bra.1"],["Argentine Primera División","arg.1"],
  ["Portuguese Primeira Liga","por.1"],["Turkish Süper Lig","tur.1"],
  ["Saudi Pro League","sau.1"],
  ["English League Championship","eng.2"],
  ["Scottish Premier League","sco.1"],
  ["English Premier League","eng.1"],
  ["French Ligue 1","fra.1"]
]);
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const teamIds = new Map();
const teamIdsByLeague = new Map();
const errors = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const selectedLeagues = [...new Set(selected.map(match => leagueSlugs.get(match.competition)).filter(Boolean))];
await Promise.all(selectedLeagues.map(async slug => {
  try {
    const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams?limit=500`, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-team-form/1.0" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const entries = payload.sports?.flatMap(sport => sport.leagues?.flatMap(league => league.teams || []) || [])
      || payload.teams || [];
    const lookup = new Map();
    for (const entry of entries) {
      const team = entry.team || entry;
      if (!team.id) continue;
      for (const name of [team.displayName, team.name, team.shortDisplayName, team.abbreviation]) {
        if (name) lookup.set(normalize(name), String(team.id));
      }
    }
    teamIdsByLeague.set(slug, lookup);
  } catch (error) {
    errors.push({ league: slug, message: String(error) });
    teamIdsByLeague.set(slug, new Map());
  }
}));
for (const match of selected) {
  const slug = leagueSlugs.get(match.competition);
  const lookup = teamIdsByLeague.get(slug) || new Map();
  const homeId = match.home_team_id || lookup.get(normalize(match.home));
  const awayId = match.away_team_id || lookup.get(normalize(match.away));
  if (homeId) { match.home_team_id = String(homeId); teamIds.set(String(homeId), match.home); }
  if (awayId) { match.away_team_id = String(awayId); teamIds.set(String(awayId), match.away); }
}
const cache = new Map();
const retrievedAt = new Date().toISOString();

function parseTeamResults(payload, teamId) {
  const events = Array.isArray(payload.events) ? payload.events : [];
  const results = [];
  for (const event of events) {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors || [];
    const targetName = normalize(payload.team?.displayName || payload.team?.name || "");
    const own = competitors.find(item => String(item.team?.id || item.id) === String(teamId))
      || competitors.find(item => targetName && normalize(item.team?.displayName || item.team?.name) === targetName);
    const opponent = competitors.find(item => item !== own);
    const scoreValue = competitor => Number(typeof competitor?.score === "object"
      ? (competitor.score.displayValue ?? competitor.score.value) : competitor?.score);
    const ownScore = scoreValue(own);
    const opponentScore = scoreValue(opponent);
    const date = new Date(competition?.date || event.date || "");
    if (!own || !opponent || !Number.isFinite(ownScore) ||
        !Number.isFinite(opponentScore) || !Number.isFinite(date.getTime())) continue;
    results.push({
      event_id: String(event.id || ""),
      date: date.toISOString(),
      competition: event.league?.name || competition?.name || null,
      opponent: opponent.team?.displayName || opponent.team?.name || "Adversaire non communiqué",
      venue: own.homeAway || null,
      goals_for: ownScore,
      goals_against: opponentScore,
      result: ownScore > opponentScore ? "W" : ownScore < opponentScore ? "L" : "D",
      source: "ESPN",
      source_url: `${base}/${teamId}/schedule`,
      verified_at: retrievedAt
    });
  }
  return results.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
}

const teamEntries = [...teamIds.entries()];
for (let offset = 0; offset < teamEntries.length; offset += 8) {
  const batch = teamEntries.slice(offset, offset + 8);
  await Promise.all(batch.map(async ([teamId, teamName]) => {
    try {
      const response = await fetch(`${base}/${encodeURIComponent(teamId)}/schedule`, {
        headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-team-form/1.0" },
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      cache.set(teamId, parseTeamResults(payload, teamId));
    } catch (error) {
      errors.push({ team_id: teamId, team: teamName, message: String(error) });
      cache.set(teamId, []);
    }
  }));
}

function summarize(results) {
  const played = results.length;
  const wins = results.filter(item => item.result === "W").length;
  const draws = results.filter(item => item.result === "D").length;
  const losses = results.filter(item => item.result === "L").length;
  const goalsFor = results.reduce((sum, item) => sum + item.goals_for, 0);
  const goalsAgainst = results.reduce((sum, item) => sum + item.goals_against, 0);
  const scored = results.filter(item => item.goals_for > 0).length;
  const cleanSheets = results.filter(item => item.goals_against === 0).length;
  const bothScored = results.filter(item => item.goals_for > 0 && item.goals_against > 0).length;
  const totals = results.map(item => item.goals_for + item.goals_against);
  const points = wins * 3 + draws;
  const lastFive = results.slice(0, 5);
  const lastFiveWins = lastFive.filter(item => item.result === "W").length;
  const lastFiveDraws = lastFive.filter(item => item.result === "D").length;
  const split = side => {
    const rows = results.filter(item => String(item.venue || "").toLowerCase() === side);
    const n = rows.length;
    const w = rows.filter(item => item.result === "W").length;
    const d = rows.filter(item => item.result === "D").length;
    const gf = rows.reduce((sum, item) => sum + item.goals_for, 0);
    const ga = rows.reduce((sum, item) => sum + item.goals_against, 0);
    return {
      sample_size: n, wins: w, draws: d, losses: n - w - d,
      win_rate: n ? Number((w / n * 100).toFixed(1)) : null,
      average_goals_for: n ? Number((gf / n).toFixed(2)) : null,
      average_goals_against: n ? Number((ga / n).toFixed(2)) : null
    };
  };
  let streak = "";
  if (results.length) {
    const latest = results[0].result;
    let count = 0;
    for (const item of results) { if (item.result !== latest) break; count++; }
    streak = latest + count;
  }
  const rate = (count, n) => n ? Number((count / n * 100).toFixed(1)) : null;
  return {
    sample_size: played, wins, draws, losses,
    win_rate: rate(wins, played),
    points, points_per_match: played ? Number((points / played).toFixed(2)) : null,
    goals_for: goalsFor, goals_against: goalsAgainst,
    goal_difference: goalsFor - goalsAgainst,
    average_goals_for: played ? Number((goalsFor / played).toFixed(2)) : null,
    average_goals_against: played ? Number((goalsAgainst / played).toFixed(2)) : null,
    average_total_goals: played ? Number((totals.reduce((sum, value) => sum + value, 0) / played).toFixed(2)) : null,
    scoring_rate: rate(scored, played),
    clean_sheets: cleanSheets,
    clean_sheet_rate: rate(cleanSheets, played),
    both_teams_scored: bothScored,
    both_teams_scored_rate: rate(bothScored, played),
    over_1_5: totals.filter(value => value >= 2).length,
    over_1_5_rate: rate(totals.filter(value => value >= 2).length, played),
    over_2_5: totals.filter(value => value >= 3).length,
    over_2_5_rate: rate(totals.filter(value => value >= 3).length, played),
    over_3_5: totals.filter(value => value >= 4).length,
    over_3_5_rate: rate(totals.filter(value => value >= 4).length, played),
    under_2_5_rate: rate(totals.filter(value => value <= 2).length, played),
    unbeaten: wins + draws,
    last5: {
      sample_size: lastFive.length,
      form: lastFive.map(item => item.result).join(""),
      wins: lastFiveWins, draws: lastFiveDraws,
      losses: lastFive.length - lastFiveWins - lastFiveDraws,
      win_rate: rate(lastFiveWins, lastFive.length)
    },
    venue_split: { home: split("home"), away: split("away") },
    form: results.map(item => item.result).join(""),
    current_streak: streak
  };
}

function poisson(lambda, goals) {
  let p = Math.exp(-lambda);
  const values = [p];
  for (let i = 1; i <= goals; i++) { p *= lambda / i; values.push(p); }
  return values;
}
function blendedRate(venueRate, venueN, overallRate) {
  if (!Number.isFinite(overallRate)) return Number.isFinite(venueRate) ? venueRate : null;
  if (!Number.isFinite(venueRate) || !venueN) return overallRate;
  const weight = venueN / (venueN + 3);
  return venueRate * weight + overallRate * (1 - weight);
}
function recentAverage(results, field, count = 5) {
  const rows = results.slice(0, count);
  return rows.length ? rows.reduce((sum, row) => sum + Number(row[field] || 0), 0) / rows.length : null;
}
function buildPrediction(homeResults, awayResults) {
  const h = summarize(homeResults), a = summarize(awayResults);
  const enough = homeResults.length >= 5 && awayResults.length >= 5;
  if (!enough) return {
    status: "insufficient_data", model: "Expert Coupon Poisson v2",
    sample: { home: homeResults.length, away: awayResults.length },
    message: "Pronostic suspendu : au moins 5 résultats vérifiés par équipe sont nécessaires."
  };
  const hs = h.venue_split.home, aa = a.venue_split.away;
  const blend = (venue, n, overall, recent) => {
    const venueBlend = blendedRate(venue, n, overall);
    if (!Number.isFinite(recent)) return venueBlend;
    return venueBlend * 0.7 + recent * 0.3;
  };
  const homeAttack = blend(hs.average_goals_for, hs.sample_size, h.average_goals_for, recentAverage(homeResults,"goals_for"));
  const awayDefence = blend(hs.average_goals_against, hs.sample_size, h.average_goals_against, recentAverage(homeResults,"goals_against"));
  const awayAttack = blend(aa.average_goals_for, aa.sample_size, a.average_goals_for, recentAverage(awayResults,"goals_for"));
  const homeDefence = blend(aa.average_goals_against, aa.sample_size, a.average_goals_against, recentAverage(awayResults,"goals_against"));
  const homeLambda = Math.max(0.15, Math.min(4.5, (homeAttack + awayDefence) / 2));
  const awayLambda = Math.max(0.15, Math.min(4.5, (awayAttack + homeDefence) / 2));
  const hp = poisson(homeLambda, 12), ap = poisson(awayLambda, 12);
  let homeWin = 0, draw = 0, awayWin = 0, over15 = 0, over25 = 0, over35 = 0;
  let under15 = 0, under25 = 0, under35 = 0, btts = 0, homeScores = 0, awayScores = 0;
  let homeOver15 = 0, awayOver15 = 0, homeClean = 0, awayClean = 0;
  const scores = [];
  for (let x = 0; x < hp.length; x++) for (let y = 0; y < ap.length; y++) {
    const p = hp[x] * ap[y], total = x + y;
    if (x > y) homeWin += p; else if (x === y) draw += p; else awayWin += p;
    if (total >= 2) over15 += p; else under15 += p;
    if (total >= 3) over25 += p; else under25 += p;
    if (total >= 4) over35 += p; else under35 += p;
    if (x > 0 && y > 0) btts += p;
    if (x > 0) homeScores += p;
    if (y > 0) awayScores += p;
    if (x >= 2) homeOver15 += p;
    if (y >= 2) awayOver15 += p;
    if (x === 0) homeClean += p;
    if (y === 0) awayClean += p;
    scores.push({score:x+"-"+y, probability:p});
  }
  scores.sort((a,b)=>b.probability-a.probability);
  const pct = n => Number((n * 100).toFixed(1));
  const venueSamples = hs.sample_size + aa.sample_size;
  const confidence = homeResults.length >= 9 && awayResults.length >= 9 && venueSamples >= 7 ? "modérée" : "limitée";
  const outcomes = [{key:"home_win",name:"Victoire domicile",value:homeWin},{key:"draw",name:"Match nul",value:draw},{key:"away_win",name:"Victoire extérieur",value:awayWin}].sort((x,y)=>y.value-x.value);
  const recentHomePoints = h.last5.wins*3+h.last5.draws;
  const recentAwayPoints = a.last5.wins*3+a.last5.draws;
  return {
    status: "available", model: "Expert Coupon Poisson v2",
    generated_at: retrievedAt,
    sample: { home: homeResults.length, away: awayResults.length, home_at_home: hs.sample_size, away_away: aa.sample_size },
    expected_goals: { home: Number(homeLambda.toFixed(2)), away: Number(awayLambda.toFixed(2)), total: Number((homeLambda + awayLambda).toFixed(2)) },
    probabilities: {
      home_win:pct(homeWin),draw:pct(draw),away_win:pct(awayWin),
      over_1_5:pct(over15),over_2_5:pct(over25),over_3_5:pct(over35),
      under_1_5:pct(under15),under_2_5:pct(under25),under_3_5:pct(under35),
      both_teams_score:pct(btts),home_to_score:pct(homeScores),away_to_score:pct(awayScores),
      home_over_1_5:pct(homeOver15),away_over_1_5:pct(awayOver15),
      home_clean_sheet:pct(homeClean),away_clean_sheet:pct(awayClean),
      home_or_draw:pct(homeWin+draw),draw_or_away:pct(draw+awayWin)
    },
    most_likely_score:scores[0].score,
    top_scores:scores.slice(0,3).map(x=>({score:x.score,probability:pct(x.probability)})),
    form_comparison:{
      home:{last5:h.last5.form,points_last5:recentHomePoints,points_per_match_last5:Number((recentHomePoints/Math.max(1,h.last5.sample_size)).toFixed(2)),goals_for_last5:Number(recentAverage(homeResults,"goals_for").toFixed(2)),goals_against_last5:Number(recentAverage(homeResults,"goals_against").toFixed(2)),overall_win_rate:h.win_rate,home_venue_win_rate:hs.win_rate},
      away:{last5:a.last5.form,points_last5:recentAwayPoints,points_per_match_last5:Number((recentAwayPoints/Math.max(1,a.last5.sample_size)).toFixed(2)),goals_for_last5:Number(recentAverage(awayResults,"goals_for").toFixed(2)),goals_against_last5:Number(recentAverage(awayResults,"goals_against").toFixed(2)),overall_win_rate:a.win_rate,away_venue_win_rate:aa.win_rate}
    },
    statistical_lean:{outcome:outcomes[0].key,probability:pct(outcomes[0].value),margin_vs_second:pct(outcomes[0].value-outcomes[1].value)},
    confidence,
    note:"Modèle Poisson enrichi : 10 résultats récents au maximum, pondération des 5 derniers et correction domicile/extérieur. Estimations indicatives non calibrées comme cotes réelles. Les compositions, blessures, suspensions, météo, tirs cadrés et corners ne sont pas intégrés."
  };
}

let enriched = 0;
for (const match of matches) {
  if (!priorityIds.has(String(match.id)) || match.sport !== "football") continue;
  const homeId = match.home_team_id ? String(match.home_team_id) : null;
  const awayId = match.away_team_id ? String(match.away_team_id) : null;
  const homeResults = homeId ? (cache.get(homeId) || []) : [];
  const awayResults = awayId ? (cache.get(awayId) || []) : [];
  match.recent_results = [
    { team: match.home, team_id: homeId, results: homeResults, summary: summarize(homeResults) },
    { team: match.away, team_id: awayId, results: awayResults, summary: summarize(awayResults) }
  ];
  match.statistics = {
    scope: "10 derniers matchs terminés disponibles par équipe, toutes compétitions ESPN",
    home: summarize(homeResults),
    away: summarize(awayResults),
    comparison_status: homeResults.length >= 10 && awayResults.length >= 10 ? "recent_form_complete" : (homeResults.length && awayResults.length ? "partial_evidence" : "insufficient_sample"),
    source: "ESPN",
    source_url: "https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/",
    verified_at: retrievedAt
  };
  match.analysis_evidence = {
    provider: "ESPN",
    retrieved_at: retrievedAt,
    home_schedule_url: homeId ? `${base}/${homeId}/schedule` : null,
    away_schedule_url: awayId ? `${base}/${awayId}/schedule` : null,
    errors: [homeId && !homeResults.length ? `Aucun résultat récent exploitable pour ${match.home}` : null,
      awayId && !awayResults.length ? `Aucun résultat récent exploitable pour ${match.away}` : null].filter(Boolean)
  };
  match.prediction = buildPrediction(homeResults, awayResults);
  match.analysis = {
    generated_at: retrievedAt,
    coverage: homeResults.length >= 10 && awayResults.length >= 10 ? "complete_recent_form" : "partial",
    comparison: {
      home_win_rate: summarize(homeResults).win_rate,
      away_win_rate: summarize(awayResults).win_rate,
      home_average_goals: summarize(homeResults).average_goals_for,
      away_average_goals: summarize(awayResults).average_goals_for,
      home_average_conceded: summarize(homeResults).average_goals_against,
      away_average_conceded: summarize(awayResults).average_goals_against,
      home_clean_sheets: summarize(homeResults).clean_sheets,
      away_clean_sheets: summarize(awayResults).clean_sheets
    },
    note: "Comparaison descriptive des 10 derniers résultats disponibles. Ce n'est pas une prédiction."
  };
  if (homeResults.length || awayResults.length) enriched++;
}

await fs.writeFile(matchesFile, JSON.stringify({
  ...input,
  matches,
  generated_at: retrievedAt,
  analysis_collection: {
    provider: "ESPN public team schedules",
    selected_matches: selected.length,
    analysis_window_days: 7,
    selection_policy: "Toutes les rencontres des 7 prochains jours, par ordre de coup d'envoi",
    enriched_matches: enriched,
    teams_requested: teamIds.size,
    team_schedule_errors: errors,
    retrieved_at: retrievedAt
  }
}, null, 2) + "\n");

console.log(`Priority analysis data: ${enriched}/${selected.length} fixtures enriched from ${teamIds.size} team schedules; ${errors.length} team schedule errors.`);
