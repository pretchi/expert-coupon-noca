import test from "node:test";
import assert from "node:assert/strict";
import { buildLearningMemory } from "../scripts/build-learning-memory.mjs";

const row=(id,correct=true,confidence=0.7)=>({
 match_id:id,sport:"football",model:"test-model",correct,
 probabilities:{"1":confidence,X:(1-confidence)/2,"2":(1-confidence)/2},
 outcome:{home_score:correct?1:0,away_score:correct?0:1,selection:correct?"1":"2"},kickoff:"2026-01-02T00:00:00.000Z",forecast_generated_at:"2026-01-01T00:00:00.000Z",evaluated_at:"2026-01-03T00:00:00.000Z",result_source_url:"https://example.com/result",brier_score_1x2:0.2,log_loss:0.4
});

test("does not produce lessons from a small verified sample",()=>{
 const report=buildLearningMemory({settled:Array.from({length:12},(_,i)=>row(String(i))),pending:{x:{}}},"2026-01-01T00:00:00.000Z");
 assert.equal(report.evidence.settled_verified_predictions,12);
 assert.equal(report.lessons.length,0);
 assert.equal(report.learning_policy.automatic_parameter_changes,false);
});

test("creates a descriptive confidence observation only after 30 results",()=>{
 const report=buildLearningMemory({settled:Array.from({length:30},(_,i)=>row(String(i))),pending:{}},"2026-01-01T00:00:00.000Z");
 assert.equal(report.lessons.length,1);
 assert.equal(report.lessons[0].sample_size,30);
 assert.equal(report.by_model["test-model"].sample_size,30);
});

test("ignores invalid and duplicate match records",()=>{
 const rows=[row("same"),row("same"),{...row("bad"),log_loss:null}, {...row("basket"),sport:"basketball"}];
 const report=buildLearningMemory({settled:rows,pending:{}});
 assert.equal(report.evidence.settled_verified_predictions,1);
});
