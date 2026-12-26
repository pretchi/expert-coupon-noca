import test from "node:test";
import assert from "node:assert/strict";
import { buildFootballPredictionMarkets } from "../scripts/prediction-markets.mjs";

test("expanded football markets expose useful totals, team totals and scorelines", () => {
  const result = buildFootballPredictionMarkets(1.45, 1.1);
  assert.ok(result.extended_markets.total_goals.length >= 6);
  assert.ok(result.extended_markets.home_team_goals.length >= 3);
  assert.equal(result.extended_markets.most_likely_scores.length, 10);
  assert.ok(result.probabilities.over_0_5 > 0);
  assert.ok(result.probabilities.over_5_5 < 100);
});
test("over and under probabilities are complementary", () => {
  const result = buildFootballPredictionMarkets(1.8, 0.9);
  for (const row of result.extended_markets.total_goals) {
    assert.ok(Math.abs(row.over_percent + row.under_percent - 100) <= 0.2);
  }
  for (const row of result.extended_markets.home_team_goals) {
    assert.ok(Math.abs(row.over_percent + row.under_percent - 100) <= 0.2);
  }
});
test("invalid expected-goal inputs are rejected instead of fabricating markets", () => {
  assert.throws(() => buildFootballPredictionMarkets(NaN, 1), TypeError);
  assert.throws(() => buildFootballPredictionMarkets(-0.1, 1), TypeError);
});
