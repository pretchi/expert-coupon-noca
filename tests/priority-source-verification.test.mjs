import test from "node:test";
import assert from "node:assert/strict";
import { inspectMatchProvenance } from "../scripts/verify-priority-sources.mjs";

const now = Date.parse("2026-12-25T12:00:00.000Z");
const record = (source, source_url, external_id, hoursAgo = 1) => ({
  source,
  source_url,
  external_id,
  verified_at: new Date(now - hoursAgo * 60 * 60 * 1000).toISOString()
});

test("independent providers are counted once even when a provider has multiple subdomains", () => {
  const result = inspectMatchProvenance({
    id: "fixture-1",
    sport: "football",
    home: "Home",
    away: "Away",
    date: "2026-12-26T12:00:00.000Z",
    source_records: [
      record("ESPN", "https://www.espn.com/soccer/scoreboard", "espn-123"),
      record("ESPN API", "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary", "123"),
      record("MediaFootDZ", "https://mediafootdz.dz/article/match", "article-123")
    ]
  }, now);

  assert.equal(result.status, "provenance_multi_source");
  assert.equal(result.independent_source_count, 2);
  assert.deepEqual(result.providers, ["espn.com", "mediafootdz.dz"]);
});

test("a single valid provider remains explicitly under review", () => {
  const result = inspectMatchProvenance({
    id: "fixture-2",
    source_records: [
      record("ESPN", "https://www.espn.com/soccer/scoreboard", "espn-123"),
      record("ESPN API", "https://site.api.espn.com/summary", "123")
    ]
  }, now);

  assert.equal(result.status, "single_source_review");
  assert.equal(result.independent_source_count, 1);
});

test("stale, malformed or incomplete source records are not counted as verified", () => {
  const result = inspectMatchProvenance({
    id: "fixture-3",
    source_records: [
      record("ESPN", "https://www.espn.com/soccer/scoreboard", "espn-123", 96),
      { source: "Unknown", source_url: "not-a-url", external_id: "", verified_at: "invalid" }
    ]
  }, now);

  assert.equal(result.status, "insufficient_provenance");
  assert.equal(result.independent_source_count, 0);
  assert.equal(result.invalid_source_records, 2);
  assert.ok(result.invalid_records.some(item => item.reasons.includes("source_record_stale")));
  assert.ok(result.invalid_records.some(item => item.reasons.includes("source_url_invalid")));
});
