import fs from "node:fs/promises";

const key = process.env.SAMBANOVA_API_KEY;
const enabled = process.env.SAMBANOVA_ENABLED === "true";
const noBillingConfirmed = process.env.SAMBANOVA_NO_BILLING_CONFIRMED === "true";
const statusPath = "data/sambanova-review-status.json";
const reportPath = "data/sambanova-review.json";
const now = new Date();
const day = now.toISOString().slice(0, 10);

let status = {
  schema_version: 1,
  provider: "SambaNova Cloud",
  state: "never_run",
  last_attempt_date: null,
  disabled_until_manual_review: false
};
try { status = { ...status, ...JSON.parse(await fs.readFile(statusPath, "utf8")) }; } catch {}

function saveStatus() {
  return fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\\n");
}

if (!enabled || !noBillingConfirmed) {
  status.state = "disabled_by_default";
  status.note = "Aucun appel : activer explicitement SAMBANOVA_ENABLED et confirmer l'absence de facturation avec SAMBANOVA_NO_BILLING_CONFIRMED.";
  await saveStatus();
  console.log("SambaNova skipped safely: integration is disabled unless no-billing is explicitly confirmed.");
  process.exit(0);
}
if (!key) {
  status.state = "missing_secret";
  status.note = "Secret SAMBANOVA_API_KEY absent; aucun appel envoyé.";
  await saveStatus();
  console.log("SambaNova skipped: API secret is missing.");
  process.exit(0);
}
if (status.disabled_until_manual_review) {
  console.log("SambaNova circuit breaker is open; manual review required. No request sent.");
  process.exit(0);
}
if (status.last_attempt_date === day) {
  console.log("SambaNova skipped: one-request-per-day limit already reached.");
  process.exit(0);
}

const matchesData = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
const board = JSON.parse(await fs.readFile("data/agent-board.json", "utf8"));
const matches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
const priorityIds = new Set((Array.isArray(board.priority_queue) ? board.priority_queue : [])
  .map(item => String(item.match_id)));
const selected = matches
  .filter(match => priorityIds.has(String(match.id)) &&
    Date.parse(match.date) >= now.getTime() &&
    Date.parse(match.date) <= now.getTime() + 48 * 60 * 60 * 1000 &&
    (match.prediction?.status === "available" || match.basketball_analysis?.status === "available"))
  .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  .slice(0, 1);

if (!selected.length) {
  status.state = "no_eligible_fixture";
  status.note = "Aucun match prioritaire avec données suffisantes dans les prochaines 48 heures.";
  await saveStatus();
  console.log("SambaNova skipped: no eligible fixture.");
  process.exit(0);
}

const match = selected[0];
const evidence = {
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
};

// Persist the attempt before sending anything: no automatic retry or repeat spend today.
status = { ...status, state: "request_started", last_attempt_date: day, selected_match_id: evidence.id };
await saveStatus();

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 20000);
try {
  const response = await fetch("https://api.sambanova.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model: "gemma-4-31B-it",
      temperature: 0.1,
      max_tokens: 180,
      stream: false,
      messages: [
        {
          role: "system",
          content: "Tu es un contrôleur secondaire indépendant. Tu ne fais aucune recherche et ne prédis pas le résultat. N'utilise jamais les cotes. Vérifie uniquement les incohérences, limites d'échantillon et données manquantes dans les éléments fournis. N'invente rien. Réponds en français en moins de 120 mots. Ton avis ne modifie jamais les probabilités ni l'analyse principale."
        },
        {
          role: "user",
          content: "Contrôle critique de ces données déjà collectées : " + JSON.stringify(evidence)
        }
      ]
    }),
    signal: controller.signal
  });

  if (!response.ok) {
    status.state = "circuit_breaker_open";
    status.http_status = response.status;
    status.disabled_until_manual_review = true;
    status.block_reason = response.status === 402 ? "billing_or_credits_required" :
      response.status === 429 ? "quota_or_rate_limit" :
      response.status === 401 || response.status === 403 ? "authentication_or_access_error" : "provider_error";
    status.note = "Service coupé automatiquement après une réponse d'erreur. Aucun nouvel essai sans contrôle manuel.";
    await saveStatus();
    console.log(`SambaNova stopped by circuit breaker (HTTP ${response.status}); no retry.`);
    process.exit(0);
  }

  const payload = await response.json();
  const review = payload.choices?.[0]?.message?.content;
  if (typeof review !== "string" || !review.trim()) throw new Error("empty_response");

  await fs.writeFile(reportPath, JSON.stringify({
    generated_at: now.toISOString(),
    provider: "SambaNova Cloud",
    model: "gemma-4-31B-it",
    mode: "secondary_critical_review_only",
    match_id: evidence.id,
    review: review.trim(),
    disclaimer: "Avis secondaire uniquement; aucune modification des données, probabilités ou recommandations principales."
  }, null, 2) + "\\n");

  status.state = "completed";
  status.last_success_date = day;
  status.http_status = 200;
  status.disabled_until_manual_review = false;
  status.note = "Une seule relecture secondaire effectuée; limite d'une requête par jour.";
  await saveStatus();
  console.log("SambaNova secondary review completed (one fixture, one request maximum today).");
} catch (error) {
  status.state = "circuit_breaker_open";
  status.disabled_until_manual_review = true;
  status.block_reason = error?.name === "AbortError" ? "timeout" : "network_or_response_error";
  status.note = "Service coupé automatiquement après erreur ou délai dépassé. Aucun nouvel essai sans contrôle manuel.";
  await saveStatus();
  console.log("SambaNova stopped by circuit breaker after an error; no retry.");
} finally {
  clearTimeout(timeout);
}
