import test from "node:test";
import assert from "node:assert/strict";
import { deduplicateFixturesPreservingAliases, findBestFixtureStatistics } from "../scripts/fixture-statistics-merge.mjs";

test("duplicate fixtures keep every provider ID even when the other row has more history", () => {
  const rows = [
    { id: "sportscore-1", home: "Alpha FC", away: "Beta", date: "2026-12-31T18:00:00Z", recent_results: [] },
    { id: "sportapi-99", home: "Alpha FC", away: "Beta", date: "2026-12-31T18:00:00Z", recent_results: [{ results: [{}, {}] }] }
  ];
  const result = deduplicateFixturesPreservingAliases(
    rows,
    row => [row.home.toLowerCase(), row.away.toLowerCase(), row.date.slice(0, 16)].join("|"),
    row => (row.recent_results || []).reduce((sum, team) => sum + (team.results || []).length, 0)
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "sportapi-99");
  assert.deepEqual(new Set(result[0].source_fixture_ids), new Set(["sportscore-1", "sportapi-99"]));
});

test("statistics lookup recovers the richer record through a duplicate provider ID", () => {
  const fixture = { id: "sportapi-99", source_fixture_ids: ["sportscore-1", "sportapi-99"] };
  const statistics = {
    "sportapi-99": { home: { metrics: {} }, away: { metrics: {} }, event_prediction_markets: { markets: [] } },
    "sportscore-1": {
      home: { sample_size: 4, metrics: { totalShots: { average: 12, sample_size: 4 } } },
      away: { sample_size: 3, metrics: { wonCorners: { average: 5, sample_size: 3 } } },
      event_prediction_markets: { markets: [{ key: "totalShots" }, { key: "wonCorners" }] }
    }
  };
  assert.equal(findBestFixtureStatistics(fixture, statistics), statistics["sportscore-1"]);
});

test("no statistics are fabricated when no provider ID has a record", () => {
  assert.equal(findBestFixtureStatistics({ id: "missing", source_fixture_ids: ["also-missing"] }, {}), null);
});
