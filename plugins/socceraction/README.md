# SoccerAction xT adapter — Expert Coupon

This folder contains a small JavaScript adapter inspired by the Expected Threat (xT) method in [ML-KULeuven/socceraction](https://github.com/ML-KULeuven/socceraction).

## What it does

- Fits a 16 × 12 xT grid from verified football event-stream actions.
- Values successful passes, crosses and carries by the change in xT between their start and end locations.
- Keeps source URL, verification timestamp and training sample counts with the model.
- Has no runtime dependencies and does not alter the existing Poisson match simulator.

## Important limits

This is an optional research component, **not an active match-prediction input**. Expert Coupon's current match-statistics feeds provide aggregate match statistics; they do not necessarily provide the player-level event coordinates required by xT. Do not run this module on match averages, inferred coordinates, or fabricated actions.

To activate it later, a collector must provide genuine event records with:
- `type`: `shot`, `pass`, `cross`, `carry` or `dribble`;
- start coordinates `x`, `y` and, for moves, `end_x`, `end_y` on a 105 × 68 metre pitch;
- `success` and `result: "goal"` for scored shots;
- a real `source_url` and ISO `verified_at` timestamp for the dataset.

The default minimum training sample is 100 valid actions including at least 10 shots. A smaller sample is rejected unless a caller deliberately overrides the thresholds. A model's xT scores describe on-ball action value; they are not probabilities of winning, goals, or betting outcomes.

## Use

```js
import { fitExpectedThreat, rateExpectedThreat } from "./expected-threat.mjs";

const model = fitExpectedThreat({
  source_url: "https://provider.example/match-events",
  verified_at: "2026-12-27T12:00:00Z",
  actions: verifiedEventActions
});

const actionValue = rateExpectedThreat(model, verifiedSuccessfulPass);
```

## Upstream attribution and license

The upstream SoccerAction project is maintained by KU Leuven's Machine Learning Research Group:
https://github.com/ML-KULeuven/socceraction

Its repository declares the MIT License, copyright © 2019 KU Leuven Machine Learning Research Group. This adapter is a separate JavaScript implementation of the published xT approach and does not copy or bundle the upstream Python package. See the upstream license for terms applying to upstream code.
