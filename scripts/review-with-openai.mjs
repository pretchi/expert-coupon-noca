import fs from "node:fs/promises";

const key = process.env.OPENAI_API_KEY;
const freeQuotaConfirmed = process.env.OPENAI_FREE_QUOTA_CONFIRMED === "true";
if (!key) {
  console.log("OpenAI review skipped: OPENAI_API_KEY is not configured.");
  process.exit(0);
}

const now = new Date();
const day = now.toISOString().slice(0, 10);
const statusPath = "data/openai-review-status.json";
const reportPath = "data/openai-review.json";
let status = { schema_version: 1, last_attempt_date: null, last_success_date: null, state: "never_run" };
try { status = { ...status, ...JSON.parse(await fs.readFile(statusPath, "utf8")) }; } catch {}
if ((status.http_status === 429 || status.error === "quota_or_rate_limit") && process.env.OPENAI_QUOTA_REVERIFIED !== "true") {
  status.state = "blocked_quota_reverification_required";
  status.note = "HTTP 429 déjà observé : aucun nouvel appel tant qu'une nouvelle vérification du quota gratuit n'est pas explicitement confirmée.";
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
  console.log("OpenAI review blocked after HTTP 429; explicit quota re-verification required.");
  process.exit(0);
}
if (process.env.OPENAI_QUOTA_REVERIFIED === "true") {
  delete status.http_status;
  delete status.error;
  status.quota_reverified_at = now.toISOString();
}
if (!freeQuotaConfirmed) {
  status.state = "waiting_for_free_quota_confirmation";
  status.note = "Aucun appel envoyé : quota gratuit et absence de facturation au dépassement non confirmés.";
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
  console.log("OpenAI review skipped: free quota and no-billing condition are not confirmed.");
  process.exit(0);
}
if (status.last_attempt_date === day) {
  console.log("OpenAI review skipped: daily request limit already reached.");
  process.exit(0);
}

const input = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
const board = JSON.parse(await fs.readFile("data/agent-board.json", "utf8"));
const matches = Array.isArray(input.matches) ? input.matches : [];
const priorityIds = new Set((Array.isArray(board.priority_queue) ? board.priority_queue : [])
  .map(item => String(item.match_id)));
const selected = matches
  .filter(match => priorityIds.has(String(match.id)) &&
    Date.parse(match.date) >= now.getTime() &&
    Date.parse(match.date) <= now.getTime() + 48 * 60 * 60 * 1000 &&
    (match.prediction?.status === "available" || match.basketball_analysis?.status === "available"))
  .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  .slice(0, 3);

if (!selected.length) {
  console.log("OpenAI review skipped: no priority fixture with sufficient existing statistical evidence in the next 48 hours.");
  process.exit(0);
}

const compact = selected.map(match => ({
  id: String(match.id),
  sport: match.sport,
  competition: match.competition || null,
  date: match.date,
  home: match.home,
  away: match.away,
  football: match.prediction?.status === "available" ? {
    sample: match.prediction.sample,
    expected_goals: match.prediction.expected_goals,
    probabilities: match.prediction.probabilities,
    form: match.prediction.form_comparison,
    confidence: match.prediction.confidence
  } : null,
  basketball: match.basketball_analysis?.status === "available" ? {
    sample: match.basketball_analysis.sample,
    projection: match.basketball_analysis.projection,
    confidence: match.basketball_analysis.confidence
  } : null
}));

// Persist the daily attempt before the network call so repeated workflow runs cannot spend the quota again.
status = { ...status, schema_version: 1, last_attempt_date: day, state: "request_started", selected_matches: selected.length };
await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 25000);
try {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.1,
      max_tokens: 450,
      messages: [
        {
          role: "system",
          content: "Tu es un réviseur statistique indépendant. Tu ne fais aucune recherche externe. N'utilise jamais de cotes ou promotions. Ne modifies jamais les probabilités. Repère uniquement incohérences, limites d'échantillon et facteurs absents des données. Ne fabrique aucun fait. Réponds en français, brièvement, avec les identifiants des matchs et des réserves explicites. Ce contrôle est consultatif et ne constitue pas un pronostic."
        },
        {
          role: "user",
          content: "Contrôle critique de ces données statistiques déjà collectées : " + JSON.stringify(compact)
        }
      ]
    }),
    signal: controller.signal
  });
  if (!response.ok) {
    status.state = "request_failed";
    status.http_status = response.status;
    status.error = response.status === 429 ? "quota_or_rate_limit" :
      response.status === 401 ? "authentication_failed" : "provider_error";
    await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
    console.log(`OpenAI review unavailable (HTTP ${response.status}); no retry today to protect quota.`);
    process.exit(0);
  }
  const payload = await response.json();
  const review = payload.choices?.[0]?.message?.content;
  if (typeof review !== "string" || !review.trim()) throw new Error("empty_response");
  const report = {
    generated_at: now.toISOString(),
    provider: "OpenAI",
    model: "gpt-4o-mini",
    mode: "secondary_critical_review_only",
    selected_matches: selected.map(match => String(match.id)),
    review: review.trim(),
    disclaimer: "Avis secondaire non décisionnel. Les données et probabilités du moteur statistique ne sont pas modifiées."
  };
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  status = { ...status, state: "completed", last_success_date: day, http_status: 200, selected_matches: selected.length };
  delete status.error;
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
  console.log(`OpenAI secondary review completed for ${selected.length} priority fixtures (one request maximum today).`);
} catch (error) {
  status.state = "request_failed";
  status.error = error?.name === "AbortError" ? "timeout" : "request_error";
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
  console.log("OpenAI review failed safely; no retry today to protect quota.");
} finally {
  clearTimeout(timeout);
}
