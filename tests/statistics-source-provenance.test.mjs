import test from "node:test";
import assert from "node:assert/strict";
import { buildMatchStatistics } from "../scripts/build-match-statistics.mjs";

test("recovers ESPN attribution from verified event URLs when source metadata is missing", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  const matches = { matches: [{
    id: "carlisle-hartlepool",
    sport: "football",
    home: "Carlisle United",
    away: "Hartlepool United",
    date: "2026-12-28T15:00:00Z"
  }] };
  const cache = { events: {
    home: {
      sport: "football", status: "available", date: "2026-12-20T15:00:00Z",
      retrieved_at: "2026-12-26T10:00:00Z",
      source_url: "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.5/summary?event=401889131",
      teams: [{ name: "Carlisle United", statistics: [{ name: "totalShots", value: 12 }] }]
    },
    away: {
      sport: "football", status: "available", date: "2026-12-21T15:00:00Z",
      retrieved_at: "2026-12-26T10:00:00Z",
      source_url: "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.5/summary?event=401889129",
      teams: [{ name: "Hartlepool United", statistics: [{ name: "totalShots", value: 9 }] }]
    },
    unknown: {
      sport: "football", status: "available", date: "2026-12-22T15:00:00Z",
      retrieved_at: "2026-12-26T10:00:00Z",
      source_url: "https://stats.example.net/event/1",
      teams: [{ name: "Carlisle United", statistics: [{ name: "wonCorners", value: 4 }] }]
    }
  } };
  const fixture = buildMatchStatistics(matches, cache, now).fixtures["carlisle-hartlepool"];
  assert.deepEqual(fixture.home.metrics.totalShots.sources, ["ESPN"]);
  assert.deepEqual(fixture.away.metrics.totalShots.sources, ["ESPN"]);
  assert.deepEqual(fixture.home.metrics.wonCorners.sources, ["non vérifié"]);
  assert.ok(!fixture.sources_used.includes("unknown"));
  assert.ok(fixture.sources_used.includes("ESPN"));
  assert.ok(fixture.sources_used.includes("non vérifié"));
});
