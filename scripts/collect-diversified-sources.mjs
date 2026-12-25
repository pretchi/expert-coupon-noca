import fs from "node:fs/promises";

const now = new Date();
const day = now.toISOString().slice(0, 10);
const HOUR = 60 * 60 * 1000;
const timeout = ms => AbortSignal.timeout(ms);
async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "ExpertCoupon-source-diversification/1.0" }, signal: timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
  return response.json();
}
async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return fallback; }
}
async function writeJson(file, value) {
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2) + "\n");
}
const norm = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/\b(the|fc|afc|cf|sc|ac|club)\b/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
const validTeam = value => Boolean(String(value || "").trim()) && !/^(tbd|tbc|tba|unknown|home team|away team|team [ab])$/i.test(String(value).trim());

async function collectSportingEvents(existingFixtures) {
  const cachePath = "data/sporting-events-cache.json";
  const statusPath = "data/sporting-events-status.json";
  let cache = await readJson(cachePath, { generated_at: null, events: [] });
  let status = await readJson(statusPath, { provider: "Sporting Events", requests_made: 0 });
  const slot = Math.floor(now.getTime() / (4 * HOUR));
  const cacheAge = cache.generated_at ? now.getTime() - Date.parse(cache.generated_at) : Infinity;
  const cacheFresh = Number.isFinite(cacheAge) && cacheAge >= 0 && cacheAge <= 8 * HOUR;
  if (status.last_attempt_slot !== slot) {
    status = { ...status, last_attempt_slot: slot, last_attempt_at: now.toISOString(), state: "request_started", requests_made: 0 };
    const feeds = [
      ["football", "https://sporting-events.org/data/football.json"],
      ["basketball", "https://sporting-events.org/data/nba.json"]
    ];
    const events = [];
    const errors = [];
    for (const [sport, url] of feeds) {
      try {
        status.requests_made++;
        const payload = await fetchJson(url);
        if (!Array.isArray(payload.events)) throw new Error("Unexpected events payload");
        for (const event of payload.events) events.push({ ...event, _sport: sport, _feed_url: url, _generated_at: payload.generated || null });
      } catch (error) { errors.push({ sport, url, error: String(error).slice(0, 240) }); }
    }
    if (events.length) {
      cache = { generated_at: now.toISOString(), events, errors };
      await writeJson(cachePath, cache);
    } else if (!cacheFresh) {
      cache = { generated_at: null, events: [], errors };
    }
    status = {
      ...status,
      state: errors.length ? (events.length ? "partial" : cacheFresh ? "cached_fallback" : "unavailable") : "completed",
      errors, events_seen: events.length, completed_at: now.toISOString()
    };
    await writeJson(statusPath, status);
  }
  const usableCache = cache.generated_at && cacheFresh || cache.generated_at && now.getTime() - Date.parse(cache.generated_at) <= 8 * HOUR;
  const matches = [];
  let rejected = 0, footballCrossChecks = 0, nbaAdded = 0, nbaEnriched = 0;
  const teamKey = value => {
    const valueNorm = norm(value).replace(/\b(the|fc|afc|cf|sc|ac|club)\b/g, " ").replace(/\s+/g, " ").trim();
    const aliases = new Map([["la clippers", "los angeles clippers"], ["los angeles clippers", "los angeles clippers"]]);
    return aliases.get(valueNorm) || valueNorm;
  };
  const findExisting = (sport, home, away, kickoff) => {
    const h = teamKey(home), a = teamKey(away), t = kickoff.getTime();
    return existingFixtures.find(match => {
      if (match.sport !== sport || teamKey(match.home) !== h || teamKey(match.away) !== a) return false;
      const existingTime = Date.parse(match.date || "");
      return Number.isFinite(existingTime) && Math.abs(existingTime - t) <= 36 * HOUR;
    }) || null;
  };
  if (usableCache) for (const event of cache.events || []) {
    const sport = event._sport;
    if (!["football", "basketball"].includes(sport) || event.status !== "scheduled") continue;
    const home = String(event.home_team || "").trim();
    const away = String(event.away_team || "").trim();
    const date = String(event.date_utc || "").slice(0, 10);
    const time = String(event.time_utc || "").slice(0, 5);
    if (!validTeam(home) || !validTeam(away) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { rejected++; continue; }
    const kickoff = new Date(date + "T" + time + ":00Z");
    if (!Number.isFinite(kickoff.getTime()) || kickoff <= now || kickoff.getTime() > now.getTime() + 45 * 24 * HOUR) { rejected++; continue; }
    const sourceUrl = sport === "basketball" ? "https://sporting-events.org/data/nba/" : "https://sporting-events.org/data/";
    const eventUrl = String(event.url || "").startsWith("https://sporting-events.org/event/") ? event.url : sourceUrl;
    const ext = `sporting-events:${sport}:${event.match ?? norm(home)+"-"+norm(away)}:${date}`;
    const existing = findExisting(sport, home, away, kickoff);
    const sourceRecord = {
      source: "Sporting Events", source_url: sourceUrl, verified_at: cache.generated_at || now.toISOString(),
      external_id: ext, event_url: eventUrl, license: "Free with attribution"
    };
    if (sport === "football") {
      // The general football feed does not identify the league reliably. It may
      // corroborate an existing fixture, but it must not create generic "Football" cards.
      if (!existing) { rejected++; continue; }
      existing.sources = [...new Set([...(existing.sources || (existing.source ? [existing.source] : [])), "Sporting Events"])];
      existing.source_urls = [...new Set([...(existing.source_urls || []), sourceUrl, eventUrl])];
      const records = [...(existing.source_records || []), sourceRecord];
      existing.source_records = [...new Map(records.map(row => [`${row.source}|${row.external_id}`, row])).values()];
      existing.sporting_events_event_url = eventUrl;
      footballCrossChecks++;
      continue;
    }
    if (existing) {
      existing.sources = [...new Set([...(existing.sources || (existing.source ? [existing.source] : [])), "Sporting Events"])];
      existing.source_urls = [...new Set([...(existing.source_urls || []), sourceUrl, eventUrl])];
      const records = [...(existing.source_records || []), sourceRecord];
      existing.source_records = [...new Map(records.map(row => [`${row.source}|${row.external_id}`, row])).values()];
      existing.sporting_events_event_url = eventUrl;
      nbaEnriched++;
      continue;
    }
    matches.push({
      id: ext, sport: "basketball", home, away, date: kickoff.toISOString(), competition: "NBA",
      status: "upcoming", venue: event.city || null, country: event.country || "United States",
      source: "Sporting Events", source_url: sourceUrl, source_urls: [sourceUrl, eventUrl],
      source_records: [sourceRecord], sporting_events_event_url: eventUrl,
      verified_at: cache.generated_at || now.toISOString(),
      source_data_quality: { kickoff_precision: "minute", timezone: "UTC", status_from_provider: event.status, attribution_required: true }
    });
    nbaAdded++;
  }
  status = {
    ...status, cache_age_hours: Number.isFinite(cacheAge) ? Math.round(cacheAge / HOUR * 10) / 10 : null,
    cache_used: Boolean(usableCache), accepted_new_nba_fixtures: nbaAdded,
    football_cross_checks: footballCrossChecks, nba_existing_fixtures_enriched: nbaEnriched,
    rejected_missing_past_or_out_of_window: rejected
  };
  await writeJson(statusPath, status);
  return matches;
}


async function collectSportsEvents24() {
  const cachePath="data/sportsevents24-cache.json", statusPath="data/sportsevents24-status.json";
  let cache=await readJson(cachePath,{generated_at:null,events:[]});
  let status=await readJson(statusPath,{provider:"SportsEvents24",records_this_month:0});
  const month=day.slice(0,7), dayNumber=Number(day.slice(8,10));
  const combos=[
    ["football","DZ",1],["football","GB",1],["football","ES",1],["football","FR",1],
    ["football","DE",1],["football","IT",1],["football","PT",1],["football","BR",1],
    ["basketball","US",2],["basketball","ES",2],["basketball","FR",2],
    ["basketball","DE",2],["basketball","IT",2],["basketball","TR",2],["basketball","AU",2]
  ];
  const monthUsed=status.month===month?Number(status.records_this_month||0):0;
  // 15 requests/month maximum, 25 records/request: 375-record safety ceiling.
  const shouldRun=dayNumber%2===1 && status.last_attempt_date!==day && monthUsed<375;
  if(shouldRun){
    const combo=combos[Math.floor((dayNumber-1)/2)%combos.length];
    const sport=combo[0],country=combo[1],sportId=combo[2];
    const to=new Date(now.getTime()+8*86400000).toISOString().slice(0,10);
    const url="https://sportsevents24.com/api/v1/events?country="+country+"&sport_id="+sportId+"&from="+day+"&to="+to+"&limit=25";
    status={...status,month,last_attempt_date:day,last_attempt_at:now.toISOString(),state:"request_started",
      selected_sport:sport,selected_country:country,records_this_month:monthUsed,
      requests_this_month:status.month===month?Number(status.requests_this_month||0):0};
    await writeJson(statusPath,status);
    try{
      const payload=await fetchJson(url);
      if(!Array.isArray(payload.data)) throw new Error("Unexpected SportsEvents24 schema: data[] missing");
      const normalized=payload.data.map(event=>{
        const home=String(event.home_team||event.homeTeam||event.home||"").trim();
        const away=String(event.away_team||event.awayTeam||event.away||"").trim();
        const date=new Date(event.scheduled_at||event.start_time||event.date_utc||event.date||event.datetime||"");
        const id=event.id??event.event_id??event.match_id;
        const sportValue=String(event.sport||event.sport_name||sport).toLowerCase();
        const normalizedSport=/basket/.test(sportValue)?"basketball":/football|soccer/.test(sportValue)?"football":sport;
        if(!id||!validTeam(home)||!validTeam(away)||home.toLowerCase()===away.toLowerCase()||!Number.isFinite(date.getTime()))return null;
        if(date<=now||date.getTime()>now.getTime()+31*86400000)return null;
        return {id:"sportsevents24:"+normalizedSport+":"+id,sport:normalizedSport,home,away,date:date.toISOString(),
          competition:String(event.tournament_name||event.tournament||event.competition||event.league||"SportsEvents24"),
          status:"upcoming",venue:event.venue||event.city||null,source:"SportsEvents24",
          source_url:"https://sportsevents24.com/api",source_urls:["https://sportsevents24.com/api"],
          source_records:[{source:"SportsEvents24",source_url:"https://sportsevents24.com/api",verified_at:now.toISOString(),
            external_id:String(id),license:"Free open beta; visible attribution"}]};
      }).filter(Boolean);
      cache={generated_at:now.toISOString(),month,events:normalized};
      await writeJson(cachePath,cache);
      status={...status,state:"completed",requests_this_month:Number(status.requests_this_month||0)+1,
        records_this_month:monthUsed+25,records_received:payload.data.length,accepted_future_fixtures:normalized.length,
        provider_usage:payload.usage||null,completed_at:now.toISOString(),errors:[]};
    }catch(error){
      const message=String(error),http=Number(message.match(/HTTP (\\d+)/)?.[1]||0);
      status={...status,state:[401,403].includes(http)?"blocked_until_manual_review":http===429?"blocked_until_month_reset":"error",
        block_reason:http===429?"provider_quota_or_rate_limit":http?[401,403].includes(http)?"authentication_or_access_error":"provider_http_error":"request_or_schema_error",
        error:message,completed_at:now.toISOString()};
    }
    await writeJson(statusPath,status);
  }
  return (cache.events||[]).filter(event=>["football","basketball"].includes(event.sport)
    &&validTeam(event.home)&&validTeam(event.away)&&new Date(event.date)>now);
}

async function collectBallDontLie() {
  const cachePath="data/balldontlie-cache.json",statusPath="data/balldontlie-status.json";
  let cache=await readJson(cachePath,{generated_at:null,games:[]});
  let status=await readJson(statusPath,{provider:"BALLDONTLIE",requests_made:0});
  const key=process.env.BALLDONTLIE_API_KEY;
  if(!key){
    status={...status,state:"waiting_for_free_api_key",last_checked:now.toISOString(),
      note:"No request made. Configure BALLDONTLIE_API_KEY only while the account is on the $0 Free tier."};
    await writeJson(statusPath,status);
  }else if(status.last_attempt_date!==day&&status.blocked_until_manual_review!==true){
    const params=new URLSearchParams({per_page:"100"});
    for(let i=0;i<7;i++)params.append("dates[]",new Date(now.getTime()+i*86400000).toISOString().slice(0,10));
    status={...status,last_attempt_date:day,last_attempt_at:now.toISOString(),state:"request_started"};
    await writeJson(statusPath,status);
    try{
      const response=await fetch("https://api.balldontlie.io/v1/games?"+params.toString(),{
        headers:{accept:"application/json",Authorization:key,"user-agent":"ExpertCoupon-free-NBA-fixture-collector/1.0"},
        signal:timeout(15000)});
      if(!response.ok)throw new Error("HTTP "+response.status);
      const payload=await response.json();
      if(!Array.isArray(payload.data))throw new Error("Unexpected BALLDONTLIE schema: data[] missing");
      const games=payload.data.map(game=>{
        const home=String(game.home_team?.full_name||"").trim(),away=String(game.visitor_team?.full_name||"").trim();
        const date=new Date(game.datetime||(game.date?game.date+"T23:59:00Z":""));
        if(!game.id||!validTeam(home)||!validTeam(away)||!Number.isFinite(date.getTime())||date<=now)return null;
        return {id:"balldontlie-nba:"+game.id,sport:"basketball",home,away,date:date.toISOString(),
          competition:"NBA",status:"upcoming",source:"BALLDONTLIE",source_url:"https://docs.balldontlie.io/",
          source_records:[{source:"BALLDONTLIE",source_url:"https://docs.balldontlie.io/",verified_at:now.toISOString(),
            external_id:String(game.id),license:"BALLDONTLIE Terms section 6 permits lawful data reuse and redistribution"}]};
      }).filter(Boolean);
      cache={generated_at:now.toISOString(),games};
      await writeJson(cachePath,cache);
      status={...status,state:"completed",requests_made:Number(status.requests_made||0)+1,
        games_received:payload.data.length,accepted_future_fixtures:games.length,completed_at:now.toISOString(),errors:[]};
    }catch(error){
      const message=String(error),http=Number(message.match(/HTTP (\\d+)/)?.[1]||0);
      status={...status,state:[401,403,429].includes(http)?"blocked_until_manual_review":"error",
        blocked_until_manual_review:[401,403,429].includes(http),
        block_reason:http===429?"rate_limit_no_retry":http?[401,403].includes(http)?"authentication_or_tier_error":"provider_http_error":"request_or_schema_error",
        error:message,completed_at:now.toISOString()};
    }
    await writeJson(statusPath,status);
  }
  return (cache.games||[]).filter(game=>new Date(game.date)>now);
}

async function collectOpenFootball(existingFixtures) {
  const cachePath = "data/openfootball-cache.json";
  const statusPath = "data/openfootball-status.json";
  let cache = await readJson(cachePath, { generated_at: null, fixtures: [] });
  let status = await readJson(statusPath, { provider: "OpenFootball", requests_made: 0 });
  if (status.last_attempt_date !== day) {
    const season = now.getUTCFullYear() + "-" + String((now.getUTCFullYear() + 1) % 100).padStart(2, "0");
    const files = ["en.1.json", "en.2.json", "de.1.json", "es.1.json", "fr.1.json", "it.1.json", "nl.1.json", "pt.1.json"];
    const fixtures = [];
    const errors = [];
    status = { ...status, last_attempt_date: day, last_attempt_at: now.toISOString(), state: "request_started", requests_made: 0 };
    for (const file of files) {
      const url = `https://raw.githubusercontent.com/openfootball/football.json/master/${season}/${file}`;
      try {
        status.requests_made++;
        const payload = await fetchJson(url);
        if (!Array.isArray(payload.matches)) throw new Error("Unexpected matches payload");
        for (const match of payload.matches) {
          const date = String(match.date || "").slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !validTeam(match.team1) || !validTeam(match.team2)) continue;
          fixtures.push({ date, home: match.team1, away: match.team2, competition: payload.name || file, file, score: match.score || null });
        }
      } catch (error) { errors.push({ file, error: String(error) }); }
    }
    if (fixtures.length) {
      cache = { generated_at: now.toISOString(), season, fixtures, errors };
      await writeJson(cachePath, cache);
    }
    status = { ...status, state: errors.length ? (fixtures.length ? "partial" : "error") : "completed", errors, fixtures_seen: fixtures.length, completed_at: now.toISOString() };
    await writeJson(statusPath, status);
  }
  const recordsAdded = [];
  for (const row of cache.fixtures || []) {
    const rowTime = Date.parse(row.date + "T12:00:00Z");
    const home = norm(row.home), away = norm(row.away);
    const target = existingFixtures.find(match => {
      if (match.sport !== "football" || norm(match.home) !== home || norm(match.away) !== away) return false;
      const matchTime = Date.parse(match.date || "");
      return Number.isFinite(matchTime) && Math.abs(matchTime - rowTime) <= 36 * HOUR;
    });
    if (!target) continue;
    const sourceUrl = `https://github.com/openfootball/football.json/blob/master/${cache.season}/${row.file}`;
    const externalId = `openfootball:${cache.season}:${row.file}:${row.date}:${home}:${away}`;
    target.sources = [...new Set([...(target.sources || []), "OpenFootball"])];
    target.source_urls = [...new Set([...(target.source_urls || []), sourceUrl])];
    const priorRecords = Array.isArray(target.source_records) ? target.source_records : [];
    if (!priorRecords.some(record => record.source === "OpenFootball" && record.external_id === externalId)) {
      target.source_records = [...priorRecords, {
        source: "OpenFootball", source_url: sourceUrl, verified_at: cache.generated_at || now.toISOString(),
        external_id: externalId, date_precision: "date_only", role: "independent_fixture_date_cross_check"
      }];
      recordsAdded.push(externalId);
    }
  }
  status = { ...status, matched_existing_fixtures: recordsAdded.length, unmatched_fixture_dates: Math.max(0, (cache.fixtures || []).length - recordsAdded.length) };
  await writeJson(statusPath, status);
  return { recordsAdded: recordsAdded.length, fixturesSeen: (cache.fixtures || []).length };
}

function parseCsv(text) {
  const rows = []; let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field.replace(/\r$/, "")); if (row.some(Boolean)) rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const headers = (rows.shift() || []).map(x => x.trim());
  return rows.map(values => Object.fromEntries(headers.map((key, i) => [key, values[i] ?? ""])));
}

async function collectForecastZonePriors() {
  const outputPath = "data/football-statistical-priors.json";
  const statusPath = "data/forecast-zone-status.json";
  let existing = await readJson(outputPath, null);
  let status = await readJson(statusPath, {});
  if (status.last_attempt_date !== day || !existing) {
    const files = [
      ["league_seasons", "https://forecast.zone/api/data/dataset.league-seasons.csv"],
      ["bundesliga", "https://forecast.zone/api/data/dataset.team-seasons.bundesliga-4na7kwm4.csv"],
      ["eredivisie", "https://forecast.zone/api/data/dataset.team-seasons.eredivisie-cbwhba9m.csv"],
      ["la_liga", "https://forecast.zone/api/data/dataset.team-seasons.la-liga-e3gbxabh.csv"],
      ["ligue_1", "https://forecast.zone/api/data/dataset.team-seasons.ligue-1-sarnpy9y.csv"],
      ["mls", "https://forecast.zone/api/data/dataset.team-seasons.major-league-soccer-39m6bjsm.csv"],
      ["premier_league", "https://forecast.zone/api/data/dataset.team-seasons.premier-league-c2ke88qt.csv"],
      ["primeira_liga", "https://forecast.zone/api/data/dataset.team-seasons.primeira-liga-vnfvs87e.csv"],
      ["pro_league", "https://forecast.zone/api/data/dataset.team-seasons.pro-league-438c8yhz.csv"],
      ["serie_a", "https://forecast.zone/api/data/dataset.team-seasons.serie-a-ytzm7dja.csv"],
      ["super_lig", "https://forecast.zone/api/data/dataset.team-seasons.super-lig-jy5bp8b2.csv"]
    ];
    const datasets = {}; const errors = [];
    for (const [id, url] of files) {
      try {
        const response = await fetch(url, { headers: { accept: "text/csv", "user-agent": "ExpertCoupon-licensed-statistical-reference/1.0" }, signal: timeout(15000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        datasets[id] = parseCsv(await response.text());
      } catch (error) { errors.push({ id, url, error: String(error) }); }
    }
    if (Object.keys(datasets).length) {
      existing = {
        schema_version: 1, generated_at: now.toISOString(),
        policy: "Season-level context only. Never treat aggregate values as match-specific statistics, live form, confirmed lineups, or match predictions. Use match counts and data_to freshness.",
        source: "Forecast.Zone", source_url: "https://forecast.zone/data", upstream_dependency: "API-Football",
        attribution: "Data: Forecast.Zone (forecast.zone), CC BY 4.0",
        license: "CC-BY-4.0", methodology_url: "https://forecast.zone/methodology",
        datasets
      };
      await writeJson(outputPath, existing);
    }
    status = { provider: "Forecast.Zone", last_attempt_date: day, state: errors.length ? (Object.keys(datasets).length ? "partial" : "error") : "completed", datasets_collected: Object.keys(datasets), errors, completed_at: now.toISOString() };
    await writeJson(statusPath, status);
  }
  return { datasets: Object.keys(existing?.datasets || {}).length, rows: Object.values(existing?.datasets || {}).reduce((n, rows) => n + rows.length, 0) };
}

export async function collectDiversifiedSources(fixtures) {
  const sporting = await collectSportingEvents(fixtures);
  const sportsEvents24 = await collectSportsEvents24();
  const ballDontLie = await collectBallDontLie();
  const openfootball = await collectOpenFootball(fixtures);
  const forecast = await collectForecastZonePriors();
  console.log("Diversified sources:", JSON.stringify({
    sporting_events_fixtures: sporting.length,
    sportsevents24_fixtures: sportsEvents24.length,
    balldontlie_nba_fixtures: ballDontLie.length,
    openfootball_date_cross_checks: openfootball.recordsAdded,
    openfootball_fixtures_seen: openfootball.fixturesSeen,
    forecast_zone_datasets: forecast.datasets,
    forecast_zone_rows: forecast.rows
  }));
  return [...sporting, ...sportsEvents24, ...ballDontLie];
}
