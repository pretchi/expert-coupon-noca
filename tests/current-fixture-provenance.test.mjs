import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildMatchStatistics } from "../scripts/build-match-statistics.mjs";

const read = path => JSON.parse(fs.readFileSync(path, "utf8"));

test("rebuilds provenance for Sydney–Macarthur, Carlisle–Hartlepool and Altrincham–Barrow from repository caches", () => {
  const calendar = read("data/calendar.json");
  const espn = read("data/espn-event-statistics.json");
  const sportApi = read("data/sportapi-team-statistics.json");
  const ids = new Set([
    "sportapi-football:19467744",
    "sportapi-football:19467680",
    "sportapi-football:19467679"
  ]);
  const matches = (calendar.days || []).flatMap(day => day.matches || [])
    .filter(match => ids.has(String(match.id)))
    .map(({ id, sport, home, away, date }) => ({ id, sport, home, away, date }));
  assert.equal(matches.length, 3, "all three regression fixtures must exist in calendar.json");

  // Fixed before kickoff so the same checked-in event cache is tested reproducibly.
  const rebuilt = buildMatchStatistics(
    { matches },
    espn,
    Date.parse("2026-12-28T00:00:00Z"),
    [sportApi]
  ).fixtures;

  const cases = [
    ["sportapi-football:19467744", "SportAPI.ai"],
    ["sportapi-football:19467680", "ESPN"],
    ["sportapi-football:19467679", "ESPN"]
  ];
  for (const [id, expectedSource] of cases) {
    const fixture = rebuilt[id];
    assert.ok(fixture, id + " must be rebuilt");
    assert.ok(fixture.home.sample_size > 0, id + " home sample must remain present");
    assert.ok(fixture.away.sample_size > 0, id + " away sample must remain present");
    assert.ok(fixture.home.sources.includes(expectedSource), id + " home source");
    assert.ok(fixture.away.sources.includes(expectedSource), id + " away source");
    assert.ok(!fixture.sources_used.includes("unknown"), id + " must not publish unknown provenance");
  }
});

test("labels unknown source URLs as non vérifié instead of inventing a provider", () => {
  const matches = { matches: [{
    id: "unknown-source", sport: "football", home: "Team A", away: "Team B",
    date: "2026-12-28T15:00:00Z"
  }] };
  const cache = { events: {
    one: {
      sport: "football", status: "available", date: "2026-12-20T15:00:00Z",
      retrieved_at: "2026-12-27T10:00:00Z", source_url: "https://stats.example.net/event/1",
      teams: [{ name: "Team A", statistics: [{ name: "totalShots", value: 10 }] }]
    }
  } };
  const result = buildMatchStatistics(matches, cache, Date.parse("2026-12-28T00:00:00Z")).fixtures["unknown-source"];
  assert.deepEqual(result.home.sources, ["non vérifié"]);
  assert.ok(!result.sources_used.includes("unknown"));
});
