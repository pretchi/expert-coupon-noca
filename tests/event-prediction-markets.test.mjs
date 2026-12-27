import test from "node:test";
import assert from "node:assert/strict";
import { buildEventPredictionMarkets } from "../scripts/event-prediction-markets.mjs";

test("builds shot, corner and card markets from verified team averages",()=>{
 const result=buildEventPredictionMarkets(
  {source_urls:["https://espn.com/home"],metrics:{totalShots:{average:14.6,sample_size:5},wonCorners:{average:4.4,sample_size:5},yellowCards:{average:2.8,sample_size:5}}},
  {source_urls:["https://espn.com/away"],metrics:{totalShots:{average:17.6,sample_size:5},wonCorners:{average:6,sample_size:5},yellowCards:{average:1.6,sample_size:5}}}
 );
 assert.ok(result.markets.some(x=>x.key==="totalShots"));
 const corners=result.markets.find(x=>x.key==="wonCorners");
 assert.equal(corners.expected_total,10.4);
 assert.equal(corners.confidence,"moderate");
 for(const row of corners.total.lines) assert.ok(Math.abs(row.over_percent+row.under_percent-100)<0.11);
});

test("keeps team-only markets when one side is missing and never invents a match total",()=>{
 const result=buildEventPredictionMarkets(
  {metrics:{shotsOnTarget:{average:4.8,sample_size:2}}},
  {metrics:{}}
 );
 const shots=result.markets.find(x=>x.key==="shotsOnTarget");
 assert.ok(shots);
 assert.equal(shots.expected_total,null);
 assert.equal(shots.total,null);
 assert.equal(shots.home.expected,4.8);
 assert.equal(shots.away.expected,null);
 assert.equal(shots.confidence,"very_limited");
});

test("does not publish event markets without verified metric samples",()=>{
 const result=buildEventPredictionMarkets({metrics:{}},{metrics:{}});
 assert.equal(result.markets.length,0);
 assert.ok(result.missing_metrics.includes("wonCorners"));
});

test("handles high-volume count statistics without invalid probabilities",()=>{
 const result=buildEventPredictionMarkets(
  {metrics:{totalPasses:{average:480,sample_size:5}}},
  {metrics:{totalPasses:{average:510,sample_size:5}}}
 );
 const passes=result.markets.find(x=>x.key==="totalPasses");
 assert.equal(passes.expected_total,990);
 for(const row of passes.total.lines){
  assert.ok(Number.isFinite(row.over_percent));
  assert.ok(Math.abs(row.over_percent+row.under_percent-100)<0.11);
 }
});


test("exposes verified context metrics and derived efficiency rates without treating percentages as counts",()=>{
 const result=buildEventPredictionMarkets(
  {sample_size:5,source_count:2,source_urls:["https://espn.com/home"],latest_event:"2026-12-20",
   metrics:{possessionPct:{average:56.2,sample_size:5},totalShots:{average:14,sample_size:5},
    shotsOnTarget:{average:6,sample_size:5},totalPasses:{average:420,sample_size:5},
    accuratePasses:{average:350,sample_size:5},totalTackles:{average:18,sample_size:5},
    effectiveTackles:{average:12,sample_size:5}}},
  {sample_size:4,source_count:1,source_urls:["https://espn.com/away"],
   metrics:{possessionPct:{average:43.8,sample_size:4},totalShots:{average:9,sample_size:4},
    shotsOnTarget:{average:3,sample_size:4}}}
 );
 assert.equal(result.team_profiles.home.metrics.possessionPct.average,56.2);
 assert.equal(result.team_profiles.home.derived_rates.shots_on_target_pct,42.9);
 assert.equal(result.team_profiles.home.derived_rates.pass_accuracy_pct,83.3);
 assert.equal(result.team_profiles.home.derived_rates.tackle_success_pct,66.7);
 assert.equal(result.team_profiles.away.metrics.possessionPct.average,43.8);
 assert.equal(result.location_data.available,false);
 assert.ok(!result.markets.some(x=>x.key==="possessionPct"));
});
