import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildPrioritySourceReport, inspectMatchProvenance } from "../scripts/verify-priority-sources.mjs";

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

test("OpenFootball GitHub URLs are classified without crashing", () => {
  const result = inspectMatchProvenance({
    id: "fixture-openfootball",
    sport: "football",
    source_records: [
      record("OpenFootball", "https://github.com/openfootball/football.json/blob/master/2026-27/eng.1.json", "openfootball-123")
    ]
  }, now);

  assert.equal(result.status, "single_source_review");
  assert.deepEqual(result.providers, ["openfootball.org"]);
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

test("the priority report is written from the real fixture and queue inputs", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-provenance-"));
  try {
    const matches = [{
      id: "fixture-4",
      sport: "football",
      home: "Home",
      away: "Away",
      date: "2026-12-26T12:00:00.000Z",
      source_records: [
        record("ESPN", "https://www.espn.com/soccer/scoreboard", "espn-456"),
        record("MediaFootDZ", "https://mediafootdz.dz/article/match", "article-456")
      ]
    }];
    await fs.writeFile(path.join(dir, "matches.json"), JSON.stringify({ matches }));
    await fs.writeFile(path.join(dir, "agent-board.json"), JSON.stringify({
      priority_queue: [{ match_id: "fixture-4", sport: "football", home: "Home", away: "Away" }]
    }));
    const report = await buildPrioritySourceReport(dir, now);
    const saved = JSON.parse(await fs.readFile(path.join(dir, "priority-source-verification.json"), "utf8"));
    assert.equal(report.summary.provenance_multi_source, 1);
    assert.equal(saved.matches[0].match_id, "fixture-4");
    assert.equal(saved.matches[0].status, "provenance_multi_source");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
