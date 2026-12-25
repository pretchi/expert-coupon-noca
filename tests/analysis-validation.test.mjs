import test from "node:test";
import assert from "node:assert/strict";
import { isHttpUrl, isValidFootballResult, isValidBasketballResult, isValidSampleSummary } from "../scripts/analysis-validation.mjs";

test("URL source: accepts only absolute HTTP(S) URLs", () => {
  assert.equal(isHttpUrl("https://site.api.espn.com/schedule"), true);
  assert.equal(isHttpUrl("http://example.org"), true);
  for (const value of ["", null, "ftp://example.org", "//example.org", "javascript:alert(1)", "https://", "not-a-url"]) {
    assert.equal(isHttpUrl(value), false, String(value));
  }
});

test("football evidence: rejects malformed dates, negative scores and missing sources", () => {
  const valid = { date: "2026-12-20T18:00:00Z", goals_for: 2, goals_against: 1, result: "W", source_url: "https://example.org/match" };
  assert.equal(isValidFootballResult(valid), true);
  assert.equal(isValidFootballResult({ ...valid, goals_for: -1 }), false);
  assert.equal(isValidFootballResult({ ...valid, date: "invalid" }), false);
  assert.equal(isValidFootballResult({ ...valid, source_url: null }), false);
  assert.equal(isValidFootballResult({ ...valid, result: "WIN" }), false);
});

test("basketball evidence: checks score arithmetic and provenance", () => {
  const valid = { date: "2026-12-20T18:00:00Z", points_for: 102, points_against: 98, total_points: 200, result: "W", source_url: "https://example.org/game" };
  assert.equal(isValidBasketballResult(valid), true);
  assert.equal(isValidBasketballResult({ ...valid, total_points: 199 }), false);
  assert.equal(isValidBasketballResult({ ...valid, points_against: -2 }), false);
  assert.equal(isValidBasketballResult({ ...valid, source_url: "bad" }), false);
});

test("sample summaries: reject impossible sample sizes and percentages", () => {
  assert.equal(isValidSampleSummary({ sample_size: 5, win_rate: 60 }), true);
  assert.equal(isValidSampleSummary({ sample_size: 0, win_rate: null }), true);
  assert.equal(isValidSampleSummary({ sample_size: -1, win_rate: 60 }), false);
  assert.equal(isValidSampleSummary({ sample_size: 5, win_rate: 140 }), false);
});

import { isBasketballResultFromCompetition } from "../scripts/basketball-validation.mjs";

test("basketball history: never mixes ESPN league schedules with colliding team IDs", () => {
  const nbaRow = { source_url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/13/schedule" };
  const ncaaRow = { source_url: "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/13/schedule" };
  assert.equal(isBasketballResultFromCompetition(nbaRow, "NBA"), true);
  assert.equal(isBasketballResultFromCompetition(ncaaRow, "NBA"), false);
  assert.equal(isBasketballResultFromCompetition(nbaRow, "NCAA Men's Basketball"), false);
  assert.equal(isBasketballResultFromCompetition(ncaaRow, "NCAA Men's Basketball"), true);
  assert.equal(isBasketballResultFromCompetition(nbaRow, "Unknown League"), false);
});


test("basketball history: rejects a colliding team ID when the team name differs", () => {
  const nbaRow = { team: "New York Knicks", team_id: "13", source_url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/13/schedule" };
  assert.equal(isBasketballResultFromCompetition(nbaRow, "NBA", "New York Knicks"), true);
  assert.equal(isBasketballResultFromCompetition(nbaRow, "NBA", "Los Angeles Lakers"), false);
});


test("basketball history: accepts only verified archived club results for the same competition", () => {
  const archived = {
    sport: "basketball", archived: true, historical_sample_type: "verified_archive",
    competition: "NBA", team: "Boston Celtics", date: "2026-12-20T18:00:00Z",
    verified_at: "2026-12-21T00:00:00Z", points_for: 110, points_against: 101,
    result: "W", source_url: "https://www.espn.com/nba/boxscore/_/gameId/123"
  };
  assert.equal(isBasketballResultFromCompetition(archived, "NBA", "Boston Celtics"), true);
  assert.equal(isBasketballResultFromCompetition(archived, "NCAA Men's Basketball", "Boston Celtics"), false);
  assert.equal(isBasketballResultFromCompetition({ ...archived, archived: false }, "NBA"), false);
  assert.equal(isBasketballResultFromCompetition({ ...archived, verified_at: null }, "NBA"), false);
  assert.equal(isBasketballResultFromCompetition({ ...archived, sport: "football" }, "NBA"), false);
});
