import test from "node:test";
import assert from "node:assert/strict";
import { hasMinimumPredictionEvidence, MIN_PREDICTION_MATCHES_PER_TEAM } from "../scripts/prediction-evidence.mjs";

test("requires five verified results for each team before generating a prediction",()=>{
 const five=Array.from({length:5},(_,i)=>({event_id:String(i)}));
 const four=five.slice(0,4);
 assert.equal(MIN_PREDICTION_MATCHES_PER_TEAM,5);
 assert.equal(hasMinimumPredictionEvidence(five,five),true);
 assert.equal(hasMinimumPredictionEvidence(four,five),false);
 assert.equal(hasMinimumPredictionEvidence(five,four),false);
 assert.equal(hasMinimumPredictionEvidence([],five),false);
});
