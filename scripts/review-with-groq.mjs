import fs from "node:fs/promises";

const key = process.env.GROQ_API_KEY || "";
const statusPath = "data/groq-review-status.json";
const reportPath = "data/groq-review.json";
const now = new Date();
const nowIso = now.toISOString();
const day = nowIso.slice(0, 10);
const COOLDOWN_HOURS = 2;
const MAX_MATCHES = 15;

const read = async (path, fallback = {}) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
let status = {
  schema_version: 2,
  provider: "Groq",
  state: "never_run",
  last_attempt_at: null,
  last_success_at: null,
  disabled_until_manual_review: false
};
status = { ...status, ...await read(statusPath, {}) };
const saveStatus = async () => fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");

if (!key) {
  status.state = "missing_secret";
  status.note = "Clé Groq absente; aucune demande envoyée.";
  await saveStatus();
  console.log("Groq skipped: API secret is missing.");
  process.exit(0);
}
if (status.disabled_until_manual_review) {
  console.log("Groq circuit breaker is open; manual review required. No request sent.");
  process.exit(0);
}
const lastAttempt = Date.parse(status.last_attempt_at || (status.last_attempt_date ? status.last_attempt_date + "T00:00:00Z" : ""));
const hoursSinceAttempt = Number.isFinite(lastAttempt) ? (now.getTime() - lastAttempt) / 3600000 : Infinity;
if (hoursSinceAttempt < COOLDOWN_HOURS) {
  status.state = "cooldown";
  status.note = "Protection anti-répétition : Groq a déjà été appelé récemment.";
  await saveStatus();
  console.log("Groq skipped: two-hour cooldown.");
  process.exit(0);
}

const [matchesData, board, agentReports] = await Promise.all([
  read("data/matches.json", { matches: [] }),
  read("data/agent-board.json", { priority_queue: [], task_queue: [], messages: [] }),
  read("data/agent-reports.json", { matches: [] })
]);
const rawMatches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
const nowMs = now.getTime();
const horizonMs = 7 * 24 * 3600000;
const reportById = new Map((Array.isArray(agentReports.matches) ? agentReports.matches : [])
  .map(item => [String(item.match_id), item]));
const taskByMatch = new Map();
for (const task of (Array.isArray(board.task_queue) ? board.task_queue : [])) {
  const id = String(task.match_id || "");
  if (!taskByMatch.has(id)) taskByMatch.set(id, []);
  taskByMatch.get(id).push(task);
}
const missingFor = match => {
  const report = reportById.get(String(match.id));
  const missing = new Set(Array.isArray(report?.missing_evidence) ? report.missing_evidence : []);
  const hasResults = Array.isArray(match.recent_results) &&
    match.recent_results.length >= 2 &&
    match.recent_results.every(team => Array.isArray(team.results) && team.results.length > 0);
  const hasStats = Boolean(
    match.statistics?.home?.sample_size > 0 &&
    match.statistics?.away?.sample_size > 0 &&
    match.statistics?.source &&
    match.statistics?.verified_at
  ) || Boolean(match.basketball_analysis?.status === "available");
  const hasLineups = Boolean(match.lineups || match.confirmed_lineups);
  if (!hasResults) missing.add("forme récente vérifiable des deux équipes");
  if (!hasStats) missing.add("statistiques sportives comparables et sourcées");
  if (!match.head_to_head) missing.add("confrontations directes, si disponibles");
  if (!hasLineups) missing.add(match.sport === "basketball"
    ? "disponibilité et rotations des joueurs"
    : "compositions et absences confirmées");
  if (!match.source && !(Array.isArray(match.sources) && match.sources.length)) missing.add("sources et dates de collecte traçables");
  return [...missing];
};

const candidates = rawMatches
  .filter(match => match?.id != null && ["football", "basketball"].includes(match.sport))
  .map(match => {
    const kickoff = Date.parse(match.kickoff_utc || match.date || "");
    const missing = missingFor(match);
    const pendingTasks = (taskByMatch.get(String(match.id)) || [])
      .filter(task => task.status !== "completed")
      .map(task => ({ agent: task.assigned_agent, task: task.task, status: task.status }));
    return { match, kickoff, missing, pendingTasks };
  })
  .filter(item => Number.isFinite(item.kickoff) && item.kickoff >= nowMs &&
    item.kickoff <= nowMs + horizonMs && item.missing.length > 0)
  .sort((a, b) => b.missing.length - a.missing.length || a.kickoff - b.kickoff)
  .slice(0, MAX_MATCHES);

if (!candidates.length) {
  status.state = "no_missing_data";
  status.note = "Aucune fiche incomplète détectée dans les sept prochains jours.";
  await saveStatus();
  console.log("Groq skipped: no incomplete upcoming fixture.");
  process.exit(0);
}

const input = candidates.map(({ match, kickoff, missing, pendingTasks }) => ({
  match_id: String(match.id),
  sport: match.sport,
  competition: match.competition || null,
  kickoff: new Date(kickoff).toISOString(),
  home: match.home,
  away: match.away,
  missing_evidence: missing,
  already_pending_agent_tasks: pendingTasks
}));

// One Groq call reviews a batch of low-evidence fixtures, not a single well-documented match.
// It receives gaps and current-cycle task status only: no bookmaker odds or old predictions.
status = {
  ...status,
  state: "request_started",
  last_attempt_at: nowIso,
  last_attempt_date: day,
  selected_match_ids: input.map(item => item.match_id),
  selected_match_count: input.length
};
await saveStatus();

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 45000);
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
      max_tokens: 1800,
      reasoning_effort: "low",
      stream: false,
      messages: [
        {
          role: "system",
          content: "Tu es GROQ, le coordinateur IA chargé de combler les lacunes des fiches de matchs d'Expert Coupon. Ta priorité absolue est les rencontres qui ont le MOINS de données vérifiées. Tu ne fais pas de recherche web et ne prétends pas avoir collecté des faits. Pour chaque match, transforme les champs manquants en missions concrètes à transmettre aux agents existants. Agents autorisés : football-specialist, basketball-specialist, form-analyst, statistics-analyst, team-news-verifier, verification-agent, source-provenance-agent. N'utilise jamais les archives comme preuve nouvelle; ne traite pas les anciennes données comme fraîchement collectées. Ne demande pas de compléter les fiches déjà riches avant les fiches pauvres. N'utilise jamais les cotes ni les pronostics existants. Réponds UNIQUEMENT en JSON valide : {\"overview\":\"...\",\"orders\":[{\"match_id\":\"...\",\"agent\":\"...\",\"task\":\"...\",\"priority\":\"critical|high\",\"reason\":\"...\",\"expected_evidence\":\"...\"}]}. Une mission doit demander une collecte réelle avec source URL, date de collecte et statut confirmé/inconnu. Maximum 3 missions par match. N'invente aucune source ni statistique."
        },
        {
          role: "user",
          content: "Cycle de collecte actuel. Classe et traite d'abord les fiches les plus incomplètes. Voici les lacunes et missions encore en attente : " + JSON.stringify(input)
        }
      ]
    }),
    signal: controller.signal
  });

  if (!response.ok) {
    status.state = "circuit_breaker_open";
    status.http_status = response.status;
    status.disabled_until_manual_review = true;
    status.block_reason = response.status === 429 ? "rate_limit" :
      response.status === 401 || response.status === 403 ? "authentication_or_access_error" : "provider_error";
    status.note = "Groq est arrêté après une erreur; aucun nouvel essai automatique.";
    await saveStatus();
    console.log(`Groq stopped by circuit breaker (HTTP ${response.status}); no retry.`);
    process.exit(0);
  }

  const payload = await response.json();
  const raw = payload.choices?.[0]?.message?.content;
  if (typeof raw !== "string" || !raw.trim()) throw new Error("empty_response");
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let result;
  try { result = JSON.parse(cleaned); }
  catch { result = { overview: "Réponse Groq reçue mais JSON inexploitable; aucune mission automatique créée.", orders: [], raw_response: raw.trim() }; }
  const allowedAgents = new Set([
    "football-specialist", "basketball-specialist", "form-analyst",
    "statistics-analyst", "team-news-verifier", "verification-agent",
    "source-provenance-agent"
  ]);
  const allowedMatches = new Set(input.map(item => item.match_id));
  const orders = (Array.isArray(result.orders) ? result.orders : []).filter(order =>
    allowedMatches.has(String(order.match_id)) && allowedAgents.has(order.agent) &&
    typeof order.task === "string" && order.task.trim()
  ).slice(0, MAX_MATCHES * 3).map((order, index) => ({
    order_id: `groq-${day}-${String(index + 1).padStart(2, "0")}`,
    issued_at: nowIso,
    match_id: String(order.match_id),
    assigned_agent: order.agent,
    task: order.task.trim().slice(0, 180),
    priority: order.priority === "critical" ? "critical" : "high",
    reason: String(order.reason || "Lacune détectée par Groq").slice(0, 300),
    expected_evidence: String(order.expected_evidence || "Preuve sourcée, datée et vérifiable").slice(0, 300),
    status: "queued",
    source: "Groq gap coordinator",
    next_cycle_dispatch: true
  }));

  const report = {
    schema_version: 2,
    generated_at: nowIso,
    provider: "Groq",
    model: "openai/gpt-oss-20b",
    mode: "missing_evidence_coordination",
    selection_policy: "Most incomplete upcoming fixtures first; one batched request.",
    reviewed_match_count: input.length,
    reviewed_matches: input,
    overview: String(result.overview || "Groq a évalué les lacunes des matchs prioritaires."),
    orders,
    raw_response: result.raw_response || undefined,
    note: "Les ordres sont transmis au tableau central pour le prochain cycle. Ils ne prétendent pas avoir exécuté une collecte."
  };
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");

  board.messages = Array.isArray(board.messages) ? board.messages : [];
  board.messages.push({
    id: "groq-" + now.getTime(),
    from: "groq-central-coordinator",
    to: "central-coordinator",
    type: "missing_evidence_orders",
    match_id: null,
    created_at: nowIso,
    content: JSON.stringify({ overview: report.overview, reviewed_match_count: input.length, orders })
  });
  for (const order of orders) {
    board.messages.push({
      id: "groq-" + now.getTime() + "-" + order.order_id,
      from: "groq-central-coordinator",
      to: order.assigned_agent,
      type: "collect_missing_evidence",
      match_id: order.match_id,
      created_at: nowIso,
      content: order.task + " Motif : " + order.reason + " Preuve attendue : " + order.expected_evidence
    });
  }
  board.groq_coordination = {
    generated_at: nowIso,
    status: "orders_queued_for_next_cycle",
    reviewed_match_count: input.length,
    orders_issued: orders.length,
    priority: "least_documented_fixtures_first"
  };
  await fs.writeFile("data/agent-board.json", JSON.stringify(board, null, 2) + "\n");

  status.state = "completed";
  status.last_success_at = nowIso;
  status.last_success_date = day;
  status.http_status = 200;
  status.disabled_until_manual_review = false;
  status.note = `Groq a contrôlé ${input.length} matchs incomplets et transmis ${orders.length} missions aux agents pour le prochain cycle.`;
  await saveStatus();
  console.log(`Groq gap coordination completed: ${input.length} incomplete fixtures reviewed; ${orders.length} agent orders queued.`);
} catch (error) {
  status.state = "circuit_breaker_open";
  status.disabled_until_manual_review = true;
  status.block_reason = error?.name === "AbortError" ? "timeout" : "network_or_response_error";
  status.note = "Groq arrêté après erreur ou délai dépassé; aucun nouvel essai automatique.";
  await saveStatus();
  console.log("Groq stopped by circuit breaker after an error; no retry.");
} finally {
  clearTimeout(timeout);
}
