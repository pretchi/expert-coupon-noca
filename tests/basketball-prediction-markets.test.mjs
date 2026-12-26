import test from "node:test";
import assert from "node:assert/strict";
import { buildBasketballPredictionMarkets } from "../scripts/basketball-prediction-markets.mjs";

test("basketball model generates result, total, spread and team markets", () => {
  const rows=[{points_for:110,points_against:102,total_points:212},{points_for:104,points_against:108,total_points:212},{points_for:118,points_against:99,total_points:217}];
  const result=buildBasketballPredictionMarkets(rows,rows,108,105,"NBA");
  assert.ok(result.result.home_win_percent>=0&&result.result.home_win_percent<=100);
  assert.equal(result.totals.length,7);
  assert.equal(result.spreads.length,10);
  assert.ok(result.team_totals.home.length>0);
  assert.ok(result.team_totals.away.length>0);
});
test("basketball market model rejects missing projections", () => {
  assert.throws(()=>buildBasketballPredictionMarkets([],[],NaN,100),TypeError);
});
