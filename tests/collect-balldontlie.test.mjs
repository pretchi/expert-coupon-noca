import test from "node:test";
import assert from "node:assert/strict";
import { normalizeBallDontLieGame, mergeBallDontLieFixtures } from "../scripts/collect-balldontlie.mjs";

test("normalizes only valid scheduled NBA games and retains exact UTC kickoff", () => {
  const game = { id: 42, datetime: "2026-12-27T01:30:00.000Z", status_state: "scheduled",
    home_team: { full_name: "Boston Celtics" }, visitor_team: { full_name: "New York Knicks" } };
  const row = normalizeBallDontLieGame(game, "2026-12-25T12:00:00.000Z");
  assert.equal(row.sport, "basketball");
  assert.equal(row.date, "2026-12-27T01:30:00.000Z");
  assert.equal(row.source_records[0].external_id, "42");
  assert.equal(normalizeBallDontLieGame({ ...game, datetime: "" }), null);
  assert.equal(normalizeBallDontLieGame({ ...game, status_state: "postponed" }), null);
});

test("merges same NBA fixture into independent provenance without duplicate cards", () => {
  const existing = [{ id: "espn-42", sport: "basketball", home: "Boston Celtics", away: "New York Knicks",
    date: "2026-12-27T01:30:00.000Z", source: "ESPN", sources: ["ESPN"],
    source_records: [{ source: "ESPN", external_id: "42", source_url: "https://www.espn.com/", verified_at: "2026-12-25T11:00:00.000Z" }] }];
  const incoming = normalizeBallDontLieGame({ id: 42, datetime: "2026-12-27T01:30:00.000Z", status_state: "scheduled",
    home_team: { full_name: "Boston Celtics" }, visitor_team: { full_name: "New York Knicks" } });
  const result = mergeBallDontLieFixtures(existing, [incoming]);
  assert.equal(result.matches.length, 1);
  assert.equal(result.added, 0);
  assert.equal(result.enriched, 1);
  assert.deepEqual(new Set(result.matches[0].sources), new Set(["ESPN", "BALLDONTLIE"]));
});
