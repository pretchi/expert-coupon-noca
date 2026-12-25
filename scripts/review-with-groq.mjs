import fs from "node:fs/promises";

const key = process.env.GROQ_API_KEY || "";
const freeQuotaConfirmed = process.env.GROQ_FREE_QUOTA_CONFIRMED === "true";
const statusPath = "data/groq-review-status.json";
const reportPath = "data/groq-review.json";
const now = new Date();
const day = now.toISOString().slice(0, 10);

let status = {
  schema_version: 1,
  provider: "Groq",
  state: "never_run",
  last_attempt_date: null,
  last_success_date: null,
  disabled_until_manual_review: false
};
try { status = { ...status, ...JSON.parse(await fs.readFile(statusPath, "utf8")) }; } catch {}

async function saveStatus() {
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
}

if (!key) {
  status.state = "missing_secret";
  status.note = "Secret GROQ_API_KEY absent; aucun appel envoyé.";
  await saveStatus();
  console.log("Groq skipped: API secret is missing.");
  process.exit(0);
}
if (!freeQuotaConfirmed) {
  status.state = "waiting_for_free_quota_confirmation";
  status.note = "Aucun appel envoyé : confirmer dans Groq Console que le compte est sur Free et qu'aucun moyen de paiement n'est associé.";
  await saveStatus();
  console.log("Groq skipped safely: free plan and no-payment condition are not confirmed.");
  process.exit(0);
}
if (status.disabled_until_manual_review) {
  console.log("Groq circuit breaker is open; manual review required. No request sent.");
  process.exit(0);
}
const lastAttempt = status.last_attempt_date ? Date.parse(status.last_attempt_date + "T00:00:00Z") : 0;
const daysSinceAttempt = lastAttempt ? Math.floor((Date.parse(day + "T00:00:00Z") - lastAttempt) / 86400000) : Infinity;
if (daysSinceAttempt < 7) {
  status.state = "cooldown";
  status.note = `Quota protection: prochain contrôle autorisé dans ${7 - daysSinceAttempt} jour(s).`;
  await saveStatus();
  console.log("Groq skipped: weekly cooldown protects the free quota.");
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
  status.note = "Aucun match prioritaire avec analyse statistique disponible dans les prochaines 48 heures.";
  await saveStatus();
  console.log("Groq skipped: no eligible priority fixture.");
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
  ...(match.prediction?.status === "available" ? { football: {
    sample: match.prediction.sample,
    expected_goals: match.prediction.expected_goals,
    probabilities: match.prediction.probabilities,
    form: match.prediction.form_comparison,
    confidence: match.prediction.confidence
  } } : {}),
  ...(match.basketball_analysis?.status === "available" ? { basketball: {
    sample: match.basketball_analysis.sample,
    projection: match.basketball_analysis.projection,
    confidence: match.basketball_analysis.confidence
  } } : {})
};

// Save the attempt before network access: no automatic retries or repeat calls today.
status = {
  ...status,
  state: "request_started",
  last_attempt_date: day,
  selected_match_id: evidence.id
};
await saveStatus();

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 20000);
try {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model: "openai/gpt-oss-20b",
      temperature: 0.1,
      max_tokens: 120,
      reasoning_effort: "low",
      stream: false,
      messages: [
        {
          role: "system",
          content: "Tu es un contrôleur statistique secondaire indépendant. Tu ne fais aucune recherche et ne prédis pas le résultat. N'utilise jamais les cotes. Vérifie uniquement les incohérences, limites d'échantillon et données manquantes. N'invente rien. Signale au maximum 3 problèmes concrets. Réponds en français en moins de 60 mots. Ton avis ne modifie jamais l'analyse ni les probabilités principales."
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
    status.block_reason = response.status === 429 ? "quota_or_rate_limit" :
      response.status === 402 ? "billing_or_credits_required" :
      response.status === 401 || response.status === 403 ? "authentication_or_access_error" : "provider_error";
    status.note = "Groq coupé automatiquement après une réponse d'erreur. Aucun nouvel essai sans contrôle manuel.";
    await saveStatus();
    console.log(`Groq stopped by circuit breaker (HTTP ${response.status}); no retry.`);
    process.exit(0);
  }

  const payload = await response.json();
  const review = payload.choices?.[0]?.message?.content;
  if (typeof review !== "string" || !review.trim()) throw new Error("empty_response");

  await fs.writeFile(reportPath, JSON.stringify({
    generated_at: now.toISOString(),
    provider: "Groq",
    model: "openai/gpt-oss-20b",
    mode: "secondary_critical_review_only",
    match_id: evidence.id,
    review: review.trim(),
    disclaimer: "Avis secondaire uniquement; aucune modification des données, probabilités ou recommandations principales."
  }, null, 2) + "\n");

  status.state = "completed";
  status.last_success_date = day;
  status.http_status = 200;
  status.disabled_until_manual_review = false;
  status.note = "Une seule relecture secondaire effectuée; limite d'une requête tous les 7 jours.";
  await saveStatus();
  console.log("Groq secondary review completed (one fixture, one request maximum every 7 days).");
} catch (error) {
  status.state = "circuit_breaker_open";
  status.disabled_until_manual_review = true;
  status.block_reason = error?.name === "AbortError" ? "timeout" : "network_or_response_error";
  status.note = "Groq coupé automatiquement après erreur ou délai dépassé. Aucun nouvel essai sans contrôle manuel.";
  await saveStatus();
  console.log("Groq stopped by circuit breaker after an error; no retry.");
} finally {
  clearTimeout(timeout);
}
