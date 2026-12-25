import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MAX_REQUESTS_PER_RUN = 12;
const CHECK_FRESH_HOURS = 8;
const REQUEST_TIMEOUT_MS = 8000;

export function resolveEspnEvent(match) {
  const records = Array.isArray(match?.source_records) ? match.source_records : [];
  const candidates = [
    ...records.map(record => ({ source: record.source, source_url: record.source_url, external_id: record.external_id })),
    { source: match?.source, source_url: match?.source_url, external_id: match?.id }
  ];
  for (const candidate of candidates) {
    let url;
    try { url = new URL(String(candidate.source_url || "")); } catch { continue; }
    const host = url.hostname.toLowerCase();
    if (!(host === "espn.com" || host.endsWith(".espn.com"))) continue;
    const id = String(candidate.external_id || match?.id || "").match(/(\d{6,})$/)?.[1];
    const pathParts = url.pathname.split("/").filter(Boolean);
    const leagueIndex = pathParts.indexOf("league");
    let league = leagueIndex >= 0 ? pathParts[leagueIndex + 1] : null;
    if (!league && String(match?.competition || "").toLowerCase() === "nba") league = "nba";
    if (!league && /ncaa|college basketball/i.test(String(match?.competition || ""))) league = "mens-college-basketball";
    const sport = match?.sport === "football" ? "soccer" : match?.sport === "basketball" ? "basketball" : null;
    if (!id || !league || !sport) continue;
    return {
      event_id: id,
      sport_path: sport,
      league_slug: league,
      source_page_url: url.href,
      summary_url: "https://site.api.espn.com/apis/site/v2/sports/" + sport + "/" + league + "/summary?event=" + encodeURIComponent(id)
    };
  }
  return null;
}

export function inspectTeamNewsPayload(payload) {
  const injuryRows = Array.isArray(payload?.injuries)
    ? payload.injuries
    : payload?.injuries && typeof payload.injuries === "object"
      ? Object.values(payload.injuries).flat().filter(Boolean)
      : [];
  const newsRows = Array.isArray(payload?.news?.articles)
    ? payload.news.articles
    : Array.isArray(payload?.news)
      ? payload.news
      : Array.isArray(payload?.articles)
        ? payload.articles
        : [];
  const competitors = payload?.header?.competitions?.[0]?.competitors || [];
  const lineupGroups = [
    ...(Array.isArray(payload?.rosters) ? payload.rosters : []),
    ...(Array.isArray(payload?.lineups) ? payload.lineups : [])
  ];
  const competitorLineups = competitors.filter(item =>
    Array.isArray(item?.lineup) ||
    Array.isArray(item?.roster) ||
    Array.isArray(item?.roster?.athletes) ||
    Array.isArray(item?.lineup?.athletes)
  ).length;
  const injuries = injuryRows.slice(0, 12).map(item => ({
    player: item?.athlete?.displayName || item?.athlete?.name || item?.player?.displayName || item?.player?.name || null,
    team: item?.team?.displayName || item?.team?.name || null,
    status: item?.status || item?.type?.description || null,
    details: item?.details || item?.description || null,
    date: item?.date || null
  }));
  const newsArticles = newsRows.slice(0, 8).map(item => ({
    title: item?.headline || item?.title || null,
    published_at: item?.published || item?.publishedAt || item?.date || null,
    url: item?.links?.web?.href || item?.link || item?.url || null
  })).filter(item => item.title || item.url);
  const lineupCount = lineupGroups.length + competitorLineups;
  return {
    injuries_status: injuries.length ? "records_present" : "no_records_in_response",
    injury_record_count: injuryRows.length,
    injuries,
    news_status: newsArticles.length ? "articles_present" : "no_articles_in_response",
    news_article_count: newsRows.length,
    news_articles: newsArticles,
    lineups_status: lineupCount ? "lineup_fields_present" : "not_listed_in_response",
    lineup_group_count: lineupCount,
    note: "Une réponse sans champ blessure, actualité ou composition ne prouve pas l'absence d'information; elle indique seulement que ces éléments ne figurent pas dans cette réponse au moment du contrôle."
  };
}

const fresh = (stamp, nowMs) => {
  const parsed = Date.parse(stamp || "");
  return Number.isFinite(parsed) && nowMs - parsed <= CHECK_FRESH_HOURS * 60 * 60 * 1000 && nowMs >= parsed - 5 * 60 * 1000;
};

export async function buildTeamNewsReport(dataDir = "data", fetchImpl = fetch, nowMs = Date.now()) {
  const matchesData = JSON.parse(await fs.readFile(path.join(dataDir, "matches.json"), "utf8"));
  const board = JSON.parse(await fs.readFile(path.join(dataDir, "agent-board.json"), "utf8"));
  let previous = { entries: [], quota_blocked: false };
  try { previous = JSON.parse(await fs.readFile(path.join(dataDir, "team-news-verification.json"), "utf8")); } catch {}
  const matches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
  const priority = Array.isArray(board.priority_queue) ? board.priority_queue : [];
  const byId = new Map(matches.filter(match => match?.id != null).map(match => [String(match.id), match]));
  const previousById = new Map((Array.isArray(previous.entries) ? previous.entries : []).map(item => [String(item.match_id), item]));
  const entries = [];
  const pending = [];
  let requestsMade = 0;
  let quotaBlocked = Boolean(previous.quota_blocked);

  for (const item of priority) {
    const matchId = String(item.match_id);
    const match = byId.get(matchId);
    if (!match) {
      entries.push({ match_id: matchId, status: "review_required", reason: "fixture_record_missing", checked_at: null });
      continue;
    }
    const reference = resolveEspnEvent(match);
    const old = previousById.get(matchId);
    if (!reference) {
      entries.push({
        match_id: matchId,
        sport: match.sport,
        home: match.home,
        away: match.away,
        status: "review_required",
        reason: "no_espn_event_reference",
        checked_at: null,
        source_page_url: match.source_url || null
      });
      continue;
    }
    if (old?.status === "checked" && fresh(old.checked_at, nowMs)) {
      entries.push(old);
      continue;
    }
    if (old?.status === "http_error" && fresh(old.checked_at, nowMs)) {
      entries.push(old);
      continue;
    }
    if (old?.status === "network_error" && fresh(old.checked_at, nowMs)) {
      entries.push(old);
      continue;
    }
    if (quotaBlocked) {
      entries.push({
        ...old,
        match_id: matchId,
        sport: match.sport,
        home: match.home,
        away: match.away,
        status: "quota_blocked",
        reason: "Aucun nouvel appel après une réponse HTTP 429.",
        checked_at: old?.checked_at || null,
        source_page_url: reference.source_page_url,
        summary_url: reference.summary_url
      });
      continue;
    }
    pending.push({ match, reference, old });
    entries.push(null);
  }

  let pendingCursor = 0;
  while (pendingCursor < pending.length && requestsMade < MAX_REQUESTS_PER_RUN) {
    const { match, reference } = pending[pendingCursor++];
    const entryIndex = entries.findIndex(item => item === null);
    if (entryIndex < 0) break;
    const checkedAt = new Date(nowMs).toISOString();
    let requestCounted = false;
    try {
      const response = await fetchImpl(reference.summary_url, {
        headers: { accept: "application/json", "user-agent": "Expert-Coupon-public-source-check/1.0" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      requestsMade++;
      requestCounted = true;
      if (response.status === 429) {
        quotaBlocked = true;
        entries[entryIndex] = {
          match_id: String(match.id),
          sport: match.sport,
          home: match.home,
          away: match.away,
          status: "quota_blocked",
          reason: "ESPN a répondu HTTP 429; aucun nouvel appel ne sera tenté automatiquement.",
          checked_at: checkedAt,
          source_page_url: reference.source_page_url,
          summary_url: reference.summary_url
        };
        break;
      }
      if (!response.ok) {
        entries[entryIndex] = {
          match_id: String(match.id),
          sport: match.sport,
          home: match.home,
          away: match.away,
          status: "http_error",
          reason: "ESPN summary HTTP " + response.status,
          checked_at: checkedAt,
          source_page_url: reference.source_page_url,
          summary_url: reference.summary_url
        };
        continue;
      }
      const payload = await response.json();
      entries[entryIndex] = {
        match_id: String(match.id),
        sport: match.sport,
        home: match.home,
        away: match.away,
        status: "checked",
        event_id: reference.event_id,
        league_slug: reference.league_slug,
        checked_at: checkedAt,
        source: "ESPN event summary",
        source_page_url: reference.source_page_url,
        summary_url: reference.summary_url,
        ...inspectTeamNewsPayload(payload)
      };
    } catch (error) {
      if (!requestCounted) requestsMade++;
      entries[entryIndex] = {
        match_id: String(match.id),
        sport: match.sport,
        home: match.home,
        away: match.away,
        status: "network_error",
        reason: String(error?.message || error).slice(0, 240),
        checked_at: checkedAt,
        source_page_url: reference.source_page_url,
        summary_url: reference.summary_url
      };
    }
  }

  for (let index = 0; index < entries.length; index++) {
    if (entries[index] === null) {
      const { match, reference, old } = pending[pendingCursor++];
      entries[index] = old || {
        match_id: String(match.id),
        sport: match.sport,
        home: match.home,
        away: match.away,
        status: quotaBlocked ? "quota_blocked" : "pending",
        reason: quotaBlocked ? "Aucun nouvel appel après une réponse HTTP 429." : "Contrôle en attente du prochain cycle limité.",
        checked_at: null,
        source_page_url: reference.source_page_url,
        summary_url: reference.summary_url
      };
    }
  }

  const count = status => entries.filter(item => item?.status === status).length;
  const report = {
    schema_version: 1,
    generated_at: new Date(nowMs).toISOString(),
    execution_mode: "deterministic_limited_espn_event_summary_check_no_absence_claims",
    max_requests_per_run: MAX_REQUESTS_PER_RUN,
    request_timeout_ms: REQUEST_TIMEOUT_MS,
    quota_blocked: quotaBlocked,
    limitations: "Contrôle des résumés d'événements ESPN publics. Une absence de champ dans la réponse ne prouve pas l'absence de blessure, d'actualité ou de composition. Aucun appel après HTTP 429.",
    summary: {
      priority_matches: entries.length,
      requests_made: requestsMade,
      checked: count("checked"),
      pending: count("pending"),
      no_espn_reference: entries.filter(item => item?.reason === "no_espn_event_reference").length,
      review_required: count("review_required"),
      http_errors: count("http_error"),
      network_errors: count("network_error"),
      quota_blocked: count("quota_blocked"),
      with_injury_records: entries.filter(item => item?.status === "checked" && item.injuries_status === "records_present").length,
      with_news_articles: entries.filter(item => item?.status === "checked" && item.news_status === "articles_present").length,
      with_lineup_fields: entries.filter(item => item?.status === "checked" && item.lineups_status === "lineup_fields_present").length
    },
    entries
  };
  await fs.writeFile(path.join(dataDir, "team-news-verification.json"), JSON.stringify(report, null, 2) + "\n");
  console.log("Team-news verification:", requestsMade, "ESPN checks;", report.summary.checked, "checked,", report.summary.pending, "pending,", report.summary.review_required, "without an ESPN event reference.");
  return report;
}

const entry = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : null;
if (entry && import.meta.url === entry) {
  await buildTeamNewsReport(process.argv[2] || "data");
}
