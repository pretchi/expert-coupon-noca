export const MIN_PREDICTION_MATCHES_PER_TEAM = 5;

export function hasMinimumPredictionEvidence(homeResults = [], awayResults = []) {
  return Array.isArray(homeResults) && Array.isArray(awayResults) &&
    homeResults.length >= MIN_PREDICTION_MATCHES_PER_TEAM &&
    awayResults.length >= MIN_PREDICTION_MATCHES_PER_TEAM;
}
