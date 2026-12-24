// API-Sports is deliberately not probed automatically.
// A configured secret alone does not prove that requests are free or non-billable.
const keyConfigured = Boolean(process.env.API_FOOTBALL_KEY);
const freeQuotaConfirmed = process.env.API_FOOTBALL_FREE_QUOTA_CONFIRMED === "true";

if (!keyConfigured) {
  console.log("API-Sports probe skipped: no API_FOOTBALL_KEY secret is configured.");
} else if (!freeQuotaConfirmed) {
  console.log("API-Sports probe skipped: free quota and no-billing conditions are not confirmed.");
} else {
  console.log("API-Sports remains inactive: an explicit source activation and endpoint review are required before any request.");
}
