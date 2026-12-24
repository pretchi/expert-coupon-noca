import fs from "node:fs/promises";

const key = process.env.XAI_API_KEY || "";
const freeQuotaConfirmed = process.env.XAI_FREE_QUOTA_CONFIRMED === "true";
const statusPath = "data/grok-review-status.json";
const reportPath = "data/grok-review.json";
const now = new Date();
const day = now.toISOString().slice(0, 10);

async function saveStatus(status) {
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
}

try {
  let status = {
    schema_version: 1,
    provider: "xAI Grok",
    last_attempt_date: null,
    last_success_date: null,
    state: "never_run"
  };
  try { status = { ...status, ...JSON.parse(await fs.readFile(statusPath, "utf8")) }; } catch {}

  if (!key) {
    console.log("Grok review skipped: XAI_API_KEY is not configured.");
    process.exit(0);
  }
  if (status.blocked_until_manual_review) {
    console.log("Grok review blocked until free quota and access are manually re-verified.");
    process.exit(0);
  }
  if (!freeQuotaConfirmed) {
    status.state = "waiting_for_free_quota_confirmation";
    status.note = "No request sent: confirm in the xAI console that this key has a free allowance and that overages cannot be billed.";
    await saveStatus(status);
    console.log("Grok review skipped: free quota and no-billing condition are not confirmed.");
    process.exit(0);
  }
  if (status.last_attempt_date === day) {
    console.log("Grok review skipped: daily request limit already reached.");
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
    console.log("Grok review skipped: no priority fixture with sufficient existing statistical evidence in the next 48 hours.");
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

  // Save the daily attempt before network access: manual reruns cannot spend another request today.
  status = {
    ...status,
    schema_version: 1,
    provider: "xAI Grok",
    last_attempt_date: day,
    state: "request_started",
    selected_matches: selected.length
  };
  await saveStatus(status);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: "grok-4.7",
        temperature: 0.1,
        max_tokens: 450,
        messages: [
          {
            role: "system",
            content: "Tu es un réviseur statistique indépendant. Tu ne fais aucune recherche externe. N'utilise jamais de cotes ou promotions. Ne modifies jamais les probabilités. Repère uniquement incohérences, limites d'échantillon et facteurs absents des données. Ne fabrique aucun fait. Réponds en français, brièvement, avec les identifiants des matchs et des réserves explicites. Ce contrôle est consultatif et ne constitue pas un pronostic."
          },
          {
            role: "user",
            content: "Contrôle critique indépendant de ces données statistiques déjà collectées : " + JSON.stringify(compact)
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
      if ([401, 402, 403, 429].includes(response.status)) {
        status.blocked_until_manual_review = true;
        status.block_reason = response.status === 429 || response.status === 402 ? "quota_or_billing_limit" : "authentication_or_access_error";
      }
      await saveStatus(status);
      console.log(`Grok review unavailable (HTTP ${response.status}); no retry today to protect quota.`);
      process.exit(0);
    }

    const payload = await response.json();
    const review = payload.choices?.[0]?.message?.content;
    if (typeof review !== "string" || !review.trim()) throw new Error("empty_response");

    await fs.writeFile(reportPath, JSON.stringify({
      generated_at: now.toISOString(),
      provider: "xAI Grok",
      model: "grok-4.7",
      mode: "independent_secondary_critical_review_only",
      selected_matches: selected.map(match => String(match.id)),
      review: review.trim(),
      disclaimer: "Avis secondaire non décisionnel. Les données et probabilités du moteur statistique ne sont pas modifiées."
    }, null, 2) + "\n");

    status = {
      ...status,
      state: "completed",
      last_success_date: day,
      http_status: 200,
      selected_matches: selected.length
    };
    delete status.error;
    await saveStatus(status);
    console.log(`Grok secondary review completed for ${selected.length} priority fixtures (one request maximum today).`);
  } catch (error) {
    status.state = "request_failed";
    status.error = error?.name === "AbortError" ? "timeout" : "request_error";
    await saveStatus(status);
    console.log("Grok review failed safely; no retry today to protect quota.");
  } finally {
    clearTimeout(timeout);
  }
} catch (error) {
  // Optional provider failures must never fail the agent coordination workflow.
  console.warn("Grok review skipped safely due to a local processing error:", String(error).slice(0, 180));
  process.exit(0);
}
