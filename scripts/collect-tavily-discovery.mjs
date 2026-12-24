import fs from "node:fs/promises";

const key = process.env.TAVILY_API_KEY || "";
const freeQuotaConfirmed = process.env.TAVILY_FREE_QUOTA_CONFIRMED === "true";
const quotaReverified = process.env.TAVILY_QUOTA_REVERIFIED === "true";
const statusPath = "data/tavily-discovery-status.json";
const observationsPath = "data/source-observations.json";
const registryPath = "data/source-registry.json";
const now = new Date();
const generatedAt = now.toISOString();
const day = generatedAt.slice(0, 10);
const status = {
  source: "Tavily Search",
  generated_at: generatedAt,
  mode: "optional_daily_fixture_discovery",
  api_key_configured: Boolean(key),
  requests_made: 0,
  results_received: 0,
  candidates_saved: 0,
  errors: []
};

let registry = {};
try { registry = JSON.parse(await fs.readFile(registryPath, "utf8")); } catch {}
registry.candidate_sources ||= [];
if (!registry.candidate_sources.some(item => item.id === "tavily-search-discovery")) {
  registry.candidate_sources.push({
    id: "tavily-search-discovery",
    name: "Tavily Search",
    domain: "tavily.com",
    role: ["web_search", "fixture_calendar_discovery"],
    sports: ["football", "basketball", "tennis", "cricket"],
    status: "discovery_only",
    mode: "optional_daily_search",
    api: "https://api.tavily.com/search",
    documentation: "https://docs.tavily.com/documentation/api-reference/endpoint/search",
    api_key_required: true,
    free_tier_note: "Respecter le quota du compte; une seule recherche basic par jour UTC, cinq résultats maximum.",
    admission: "Les résultats sont des pistes documentaires. Aucun match n'est ajouté sans vérification indépendante."
  });
}
registry.updated_at = generatedAt;
await fs.writeFile(registryPath, JSON.stringify(registry, null, 2) + "\n");

let inbox = { schema_version: 1, observations: [] };
try { inbox = JSON.parse(await fs.readFile(observationsPath, "utf8")); } catch {}
if (!Array.isArray(inbox.observations)) inbox.observations = [];

if (!key) {
  status.note = "Secret absent; étape facultative ignorée sans appel externe.";
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
  await fs.writeFile(observationsPath, JSON.stringify(inbox, null, 2) + "\n");
  console.log(status.note);
  process.exit(0);
}

if (!freeQuotaConfirmed) {
  status.note = "Aucun appel envoyé : quota gratuit et absence de facturation au dépassement non confirmés.";
  status.state = "waiting_for_free_quota_confirmation";
  await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
  await fs.writeFile(observationsPath, JSON.stringify(inbox, null, 2) + "\n");
  console.log("Tavily skipped: free quota and no-billing condition are not confirmed.");
  process.exit(0);
}

// One basic-credit search per UTC day. Existing status prevents repeat calls
// during manual reruns on the same day.
let previousStatus = {};
try { previousStatus = JSON.parse(await fs.readFile(statusPath, "utf8")); } catch {}
if (previousStatus.errors?.some(error => /HTTP 429|quota/i.test(String(error))) && !quotaReverified) {
  status.state = "blocked_quota_reverification_required";
  status.note = "HTTP 429 ou quota épuisé précédemment : aucun nouvel appel tant qu'une nouvelle vérification du quota gratuit n'est pas confirmée.";
  await fs.writeFile(statusPath, JSON.stringify({ ...previousStatus, ...status, state: status.state, note: status.note }, null, 2) + "\n");
  await fs.writeFile(observationsPath, JSON.stringify(inbox, null, 2) + "\n");
  console.log("Tavily blocked after a previous quota/rate-limit response; explicit re-verification required.");
  process.exit(0);
}
if (previousStatus.last_search_date === day && previousStatus.requests_made > 0) {
  status.last_search_date = day;
  status.note = "Recherche déjà effectuée aujourd'hui; quota préservé.";
  await fs.writeFile(statusPath, JSON.stringify({ ...previousStatus, generated_at: generatedAt, note: status.note }, null, 2) + "\n");
  await fs.writeFile(observationsPath, JSON.stringify(inbox, null, 2) + "\n");
  console.log(status.note);
  process.exit(0);
}

const year = now.getUTCFullYear();
const query = `official published future fixtures schedule calendar ${year} ${year + 1} football basketball tennis international competitions dates teams kickoff`;
try {
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      query,
      search_depth: "basic",
      topic: "general",
      max_results: 5,
      include_answer: false,
      include_raw_content: false,
      include_usage: true,
      include_domains: [
        "fifa.com", "uefa.com", "the-afc.com", "cafonline.com",
        "thefa.com", "premierleague.com", "laliga.com", "bundesliga.com",
        "legaseriea.it", "ligue1.com", "atptour.com", "wtatennis.com",
        "world.rugby", "fiba.basketball", "nba.com", "icc-cricket.com"
      ]
    }),
    signal: AbortSignal.timeout(8000)
  });
  status.requests_made = 1;
  if (!response.ok) {
    if (response.status === 429) status.state = "blocked_quota_reverification_required";
    throw new Error(`Tavily HTTP ${response.status}`);
  }
  const payload = await response.json();
  const results = Array.isArray(payload.results) ? payload.results : [];
  status.results_received = results.length;
  for (const result of results) {
    if (!result.url || !/^https?:\/\//i.test(result.url)) continue;
    let domain;
    try { domain = new URL(result.url).hostname.toLowerCase().replace(/^www\./, ""); } catch { continue; }
    const observation = {
      url: result.url,
      name: String(result.title || "Tavily fixture-calendar candidate").slice(0, 240),
      domain,
      role: "fixture_calendar_discovery_candidate",
      sport: null,
      discovered_by: "tavily-fixture-discovery",
      discovered_at: generatedAt,
      verified_at: null,
      relevance_score: Number.isFinite(result.score) ? result.score : null,
      notes: String(result.content || "").slice(0, 1200),
      validation_required: true,
      admission_rule: "Ne pas créer de rencontre depuis cette observation seule; recouper équipes, compétition, date et heure auprès d'une source sportive officielle ou indépendante."
    };
    if (!inbox.observations.some(item => item.url === observation.url && item.discovered_by === observation.discovered_by)) {
      inbox.observations.push(observation);
      status.candidates_saved++;
    }
  }
  status.last_search_date = day;
  status.credits_used = payload.usage?.credits ?? 1;
  status.note = "Recherche Tavily exécutée en basic, cinq résultats maximum. Résultats stockés comme pistes à vérifier, jamais comme fixtures validées.";
} catch (error) {
  status.errors.push(String(error).slice(0, 240));
  status.note = "Tavily indisponible; collecte principale conservée et étape non bloquante.";
  console.warn(status.note, status.errors[0]);
}
inbox.updated_at = generatedAt;
await fs.writeFile(observationsPath, JSON.stringify(inbox, null, 2) + "\n");
await fs.writeFile(statusPath, JSON.stringify(status, null, 2) + "\n");
console.log(`Tavily discovery: ${status.results_received} results, ${status.candidates_saved} new candidates, ${status.requests_made} request(s).`);
