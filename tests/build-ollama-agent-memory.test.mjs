import test from "node:test";
import assert from "node:assert/strict";
import { buildOllamaAgentMemory } from "../scripts/build-ollama-agent-memory.mjs";

test("keeps only selected match reports and strips non-evidence fields", () => {
  const reports = {
    generated_at: "2026-12-26T00:00:00Z",
    summary: { matches_reviewed: 200, recommendations_published: 0 },
    sports: { football: { fixtures_reviewed: 150, insufficient_evidence: 100 } },
    priority_queue: [{ rank: 1, match_id: "m1", sport: "football", home: "A", away: "B", kickoff_utc: "2026-12-26T12:30:00Z" }],
    matches: [
      { match_id: "m1", sport: "football", deep_review_selected: true, source_count: 2, status: "partial_evidence", available_evidence: { recent_results: true }, missing_evidence: ["lineups"], betting_decision: "no_recommendation_without_verified_evidence", raw_private_field: "drop" },
      { match_id: "m2", sport: "football", home: "C", away: "D", deep_review_selected: false }
    ]
  };
  const memory = buildOllamaAgentMemory(reports, { evidence: { settled_verified_predictions: 0 } }, "fixed", {fixtures:{m1:{sport:"football",home:{sample_size:5,metrics:{totalShots:{average:12,sample_size:5}}}}}});
  assert.equal(memory.matches.length, 1);
  assert.equal(memory.matches[0].match_id, "m1");
  assert.equal(memory.matches[0].home, "A");
  assert.equal(memory.matches[0].away, "B");
  assert.equal(memory.matches[0].statistics.home.metrics.totalShots.average, 12);
  assert.equal(memory.matches[0].kickoff_utc, "2026-12-26T12:30:00Z");
  assert.equal(memory.matches[0].available_evidence.recent_results, true);
  assert.equal("raw_private_field" in memory.matches[0], false);
  assert.equal(memory.agent_summary.recommendations_published, 0);
  assert.equal(memory.verified_learning.settled_verified_predictions, 0);
});

test("does not invent match records or learning lessons when inputs are empty", () => {
  const memory = buildOllamaAgentMemory({}, {}, "fixed");
  assert.deepEqual(memory.matches, []);
  assert.deepEqual(memory.verified_learning.lessons, []);
  assert.equal(memory.verified_learning.automatic_parameter_changes, false);
  assert.equal(memory.verified_learning.bookmaker_data_used, false);
});
