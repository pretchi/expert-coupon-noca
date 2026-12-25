import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildTeamNewsReport, inspectTeamNewsPayload, resolveEspnEvent } from "../scripts/verify-team-news.mjs";

const now = Date.parse("2026-12-25T12:00:00.000Z");
const nbaMatch = (id = "espn-basketball-401909099") => ({
  id,
  sport: "basketball",
  competition: "NBA",
  home: "Los Angeles Lakers",
  away: "Philadelphia 76ers",
  date: "2026-12-26T12:00:00.000Z",
  source: "ESPN",
  source_url: "https://www.espn.com/basketball/scoreboard/_/league/nba",
  source_records: [{
    source: "ESPN",
    source_url: "https://www.espn.com/basketball/scoreboard/_/league/nba",
    external_id: id,
    verified_at: new Date(now).toISOString()
  }]
});

test("resolves an ESPN event summary from the fixture source URL and ID", () => {
  const reference = resolveEspnEvent(nbaMatch());
  assert.equal(reference.event_id, "401909099");
  assert.equal(reference.sport_path, "basketball");
  assert.equal(reference.league_slug, "nba");
  assert.match(reference.summary_url, /sports\/basketball\/nba\/summary\?event=401909099/);
});

test("records injuries, news and lineup fields without inferring missing information", () => {
  const result = inspectTeamNewsPayload({
    injuries: [{ athlete: { displayName: "Player A" }, team: { displayName: "Team A" }, status: "Questionable" }],
    news: { articles: [{ headline: "Team update", published: "2026-12-25T10:00:00Z", links: { web: { href: "https://www.espn.com/article" } } }] },
    rosters: [{ team: "Team A", athletes: [{ displayName: "Player A" }] }]
  });
  assert.equal(result.injuries_status, "records_present");
  assert.equal(result.news_status, "articles_present");
  assert.equal(result.lineups_status, "lineup_fields_present");
  assert.equal(result.injuries[0].player, "Player A");
  assert.equal(result.news_articles[0].title, "Team update");
});

test("an empty ESPN response is recorded as unknown, not as proof of no injuries or lineups", () => {
  const result = inspectTeamNewsPayload({});
  assert.equal(result.injuries_status, "no_records_in_response");
  assert.equal(result.news_status, "no_articles_in_response");
  assert.equal(result.lineups_status, "not_listed_in_response");
  assert.match(result.note, /ne prouve pas l'absence/i);
});

test("the report checks ESPN fixtures and keeps unsupported fixtures under review", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-team-news-"));
  try {
    const nba = nbaMatch();
    const local = {
      id: "local-1", sport: "football", home: "Team A", away: "Team B",
      source: "TheSportsDB", source_url: "https://www.thesportsdb.com/event/123",
      source_records: [{ source: "TheSportsDB", source_url: "https://www.thesportsdb.com/event/123", external_id: "123", verified_at: new Date(now).toISOString() }]
    };
    await fs.writeFile(path.join(dir, "matches.json"), JSON.stringify({ matches: [nba, local] }));
    await fs.writeFile(path.join(dir, "agent-board.json"), JSON.stringify({
      priority_queue: [{ match_id: nba.id }, { match_id: local.id }]
    }));
    let calls = 0;
    const report = await buildTeamNewsReport(dir, async url => {
      calls++;
      assert.match(url, /site\.api\.espn\.com/);
      return {
        ok: true,
        status: 200,
        json: async () => ({ injuries: [], news: { articles: [] } })
      };
    }, now);
    const saved = JSON.parse(await fs.readFile(path.join(dir, "team-news-verification.json"), "utf8"));
    assert.equal(calls, 1);
    assert.equal(report.summary.checked, 1);
    assert.equal(report.summary.review_required, 1);
    assert.equal(saved.entries[0].status, "checked");
    assert.equal(saved.entries[1].status, "review_required");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("an ESPN HTTP 429 stops all remaining requests and blocks automatic retries", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-team-news-429-"));
  try {
    const first = nbaMatch("espn-basketball-401909099");
    const second = nbaMatch("espn-basketball-401909100");
    await fs.writeFile(path.join(dir, "matches.json"), JSON.stringify({ matches: [first, second] }));
    await fs.writeFile(path.join(dir, "agent-board.json"), JSON.stringify({
      priority_queue: [{ match_id: first.id }, { match_id: second.id }]
    }));
    let calls = 0;
    const report = await buildTeamNewsReport(dir, async () => {
      calls++;
      return { ok: false, status: 429 };
    }, now);
    assert.equal(calls, 1);
    assert.equal(report.quota_blocked, true);
    assert.equal(report.entries[0].status, "quota_blocked");
    assert.equal(report.entries[1].status, "quota_blocked");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
