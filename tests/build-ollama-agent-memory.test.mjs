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

test("keeps Ollama memory below the 128 KiB limit when event statistics are rich",()=>{
 const metricKeys=["totalShots","shotsOnTarget","wonCorners","foulsCommitted","yellowCards","redCards","offsides","saves","possessionPct","totalTackles","blockedShots","totalPasses","accuratePasses","totalCrosses","accurateCrosses","totalClearance","effectiveTackles","totalLongBalls","accurateLongBalls","penaltyKickShots","penaltyKickGoals","firstHalfGoals","secondHalfGoals"];
 const metrics=Object.fromEntries(metricKeys.map((key,i)=>[key,{average:i+1,sample_size:5}]));
 const matches=Array.from({length:108},(_,i)=>({match_id:"m"+i,sport:"football",deep_review_selected:true,home:"Home "+i,away:"Away "+i,source_count:5,available_evidence:{team_statistics:true}}));
 const fixtures=Object.fromEntries(matches.map(row=>[row.match_id,{sport:"football",home:{sample_size:5,source_count:5,latest_event:"2026-12-26T00:00:00Z",source_urls:Array(5).fill("https://example.com/long-source-url"),metrics},away:{sample_size:5,source_count:5,latest_event:"2026-12-26T00:00:00Z",source_urls:Array(5).fill("https://example.com/long-source-url"),metrics}}]));
 const memory=buildOllamaAgentMemory({matches},{}, "fixed",{fixtures});
 const size=new TextEncoder().encode(JSON.stringify(memory)).length;
 assert.ok(size<=131072,"Ollama memory is "+size+" bytes");
 assert.equal(memory.matches[0].statistics.home.metrics.totalShots.average,1);
 assert.equal("source_urls" in memory.matches[0].statistics.home,false);
});
