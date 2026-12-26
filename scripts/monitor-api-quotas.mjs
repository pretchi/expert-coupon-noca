import fs from "node:fs/promises";

const now = new Date();
const iso = now.toISOString();
const read = async path => { try { return JSON.parse(await fs.readFile(path, "utf8")); } catch { return null; } };
const write = async (path, value) => { await fs.mkdir("data", { recursive: true }); await fs.writeFile(path, JSON.stringify(value, null, 2) + "\n"); };
const providers = {};
const sources = [
  ["sportapi", "SportAPI.ai", "data/sportapi-status.json"],
  ["football_data_org", "football-data.org", "data/football-data-org-status.json"],
  ["balldontlie", "BALLDONTLIE", "data/balldontlie-status.json"],
  ["openligadb", "OpenLigaDB", "data/openligadb-status.json"],
  ["tavily", "Tavily Search", "data/tavily-discovery-status.json"],
  ["api_sports", "API-Sports", "data/api-football-audit.json"],
  ["espn", "ESPN", "data/espn-status.json"],
  ["thesportsdb", "TheSportsDB", "data/thesportsdb-status.json"]
];
for (const [id, name, path] of sources) {
  const status = await read(path);
  providers[id] = {
    name,
    state: status?.state || status?.status || "not_reported",
    checked_at: status?.last_checked || status?.completed_at || status?.audited_at || null,
    last_request_at: status?.last_attempt_at || null,
    requests_made: status?.requests_made ?? null,
    http_status: status?.http_status ?? null,
    quota: status?.quota || null,
    auto_reactivate_at: status?.auto_reactivate_at || null,
    blocked_until_manual_review: status?.blocked_until_manual_review === true ||
      status?.status === "blocked_account_suspended",
    note: status?.error || status?.note || status?.block_reason || null
  };
}
let tavilyUsage = null;
const tavilyKey = process.env.TAVILY_API_KEY || "";
const freeOnlyConfirmed = process.env.TAVILY_FREE_QUOTA_CONFIRMED === "true";
if (tavilyKey && freeOnlyConfirmed) {
  try {
    const response = await fetch("https://api.tavily.com/usage", {
      headers: { authorization: "Bearer " + tavilyKey, accept: "application/json" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("Tavily usage HTTP " + response.status);
    const payload = await response.json();
    const account = payload.account || {};
    const key = payload.key || {};
    const usage = Number(account.plan_usage ?? key.usage ?? 0);
    const limit = Number(account.plan_limit ?? key.limit ?? 0);
    const paygo = Number(account.paygo_usage ?? 0);
    const exhausted = limit > 0 && usage >= limit;
    const billingRisk = paygo > 0 || !Number.isFinite(paygo);
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 5));
    tavilyUsage = {
      plan: account.current_plan || null, plan_usage: usage, plan_limit: limit || null,
      paygo_usage: paygo, observed_at: iso,
      allow_search: !exhausted && !billingRisk,
      state: billingRisk ? "billing_review_required" : exhausted ? "monthly_quota_exhausted" : "free_quota_available",
      auto_reactivate_at: exhausted ? nextMonth.toISOString() : null,
      note: billingRisk ? "Pay-as-you-go usage detected or unclear; search held to avoid unexpected charges."
        : exhausted ? "Monthly plan quota exhausted; will check again after the next UTC month reset."
        : "Usage endpoint confirms plan quota remains and pay-as-you-go usage is zero."
    };
  } catch (error) {
    tavilyUsage = { allow_search: false, state: "usage_check_failed", observed_at: iso,
      note: String(error).slice(0, 220) + "; search held safely." };
  }
} else {
  tavilyUsage = { allow_search: false, state: tavilyKey ? "free_quota_confirmation_missing" : "api_key_missing",
    observed_at: iso, note: "No Tavily search will be sent until free-only quota and no-overage mode are confirmed." };
}
providers.tavily = { ...providers.tavily, ...tavilyUsage };
const report = {
  schema_version: 1, checked_at: iso,
  policy: "Quota telemetry is read from normal API responses; only Tavily /usage is polled because it does not consume search credits. No blind quota probes and no paid-overage calls.",
  providers
};
await write("data/api-quota-status.json", report);
console.log("API quota monitor:", JSON.stringify(Object.fromEntries(Object.entries(providers).map(([id, p]) => [id, { state: p.state, allow_search: p.allow_search, auto_reactivate_at: p.auto_reactivate_at }]))));
