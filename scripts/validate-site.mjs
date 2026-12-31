import fs from "node:fs";
import vm from "node:vm";

const publicPages = ["index.html", "calendar.html", "analysis.html", "status.html", "local-ai.html", "live.html"];
const expectedNavigation = publicPages.map(page => "./" + page);
let total = 0;

for (const file of publicPages) {
  const html = fs.readFileSync(file, "utf8");
  if (/data\/(?:archive\/|archive-research\.json|archive-study\.json|archive-intelligence\.json|match-knowledge\.json)/i.test(html)) {
    throw new Error("Public page references an internal archive or knowledge store: " + file);
  }

  const nav = html.match(/<nav\b(?=[^>]*\bclass=["'][^"']*\bsite-nav\b[^"']*["'])[^>]*>([\s\S]*?)<\/nav>/i);
  if (!nav) throw new Error("Main navigation is missing from " + file);
  const actualNavigation = [...nav[1].matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
  if (actualNavigation.length !== expectedNavigation.length ||
      actualNavigation.some((target, index) => target !== expectedNavigation[index])) {
    throw new Error("Main navigation targets or order are inconsistent in " + file + ": " + actualNavigation.join(", "));
  }
  for (const target of actualNavigation) {
    const destination = target.replace(/^\.\//, "");
    if (!publicPages.includes(destination) || !fs.existsSync(destination)) {
      throw new Error("Navigation target does not exist or is not a public page: " + file + " -> " + target);
    }
  }
  console.log("Validated six-page navigation in", file + ".");

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  let checked = 0;
  for (const [, attributes, source] of scripts) {
    if (/type\s*=\s*["']application\/ld\+json["']/i.test(attributes)) continue;
    if (!source.trim()) continue;
    new vm.Script(source, { filename: file + ":inline-script-" + (checked + 1) });
    checked++;
  }
  total += checked;
  console.log("Validated", checked, "inline JavaScript block(s) in", file + (checked ? "." : " (external scripts only; no inline block to check)."));
}

for (const file of ["coupon.html", "sportscore.html"]) {
  const html = fs.readFileSync(file, "utf8");
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  let checked = 0;
  for (const [, attributes, source] of scripts) {
    if (/type\s*=\s*["']application\/ld\+json["']/i.test(attributes)) continue;
    if (!source.trim()) continue;
    new vm.Script(source, { filename: file + ":inline-script-" + (checked + 1) });
    checked++;
  }
  if (!checked && file !== "coupon.html") {
    throw new Error("No inline JavaScript was found to validate in " + file);
  }
  total += checked;
  console.log("Validated", checked, "inline JavaScript block(s) in", file + (checked ? "." : " (external scripts only; no inline block to check)."));
}

const coupon = fs.readFileSync("coupon.html", "utf8");
const couponScript = fs.readFileSync("assets/js/coupon.js", "utf8");
if (!coupon.includes("assets/js/coupon.js") ||
    !couponScript.includes("./data/calendar.json") ||
    couponScript.includes("./data/matches.json")) {
  throw new Error("The coupon page must load its external script and read the compact public calendar, not the monolithic match file.");
}
for (const file of [...publicPages, "coupon.html", "sportscore.html"]) {
  const html = fs.readFileSync(file, "utf8");
  for (const match of html.matchAll(/(?:src|href)=["']\.\/(assets\/[^"'?#]+)["']/gi)) {
    if (!fs.existsSync(match[1])) throw new Error("Missing local asset referenced by " + file + ": " + match[1]);
  }
}
const worker = fs.readFileSync("sw.js", "utf8");
if (!worker.includes("SHELL_PATHS.has(url.pathname)") || worker.includes("SHELL.some(p=>u.pathname.endsWith(p.replace('./','')))")) {
  throw new Error("Service worker must cache only explicitly listed shell files, never arbitrary data responses.");
}
console.log("Validated Coupon data source, all local assets and bounded offline caching.");
 
const status = JSON.parse(fs.readFileSync("data/system-status.json", "utf8"));
if (status.schema_version !== 1 || !Array.isArray(status.agents) || !Array.isArray(status.issues)) {
  throw new Error("data/system-status.json has an invalid schema.");
}
console.log("Validated general system status:", status.overall_status, "-", status.agents.length, "agents.");
const home = fs.readFileSync("index.html", "utf8");
const marketplaceCss = fs.readFileSync("assets/css/site.css", "utf8");
const marketplaceScript = fs.readFileSync("assets/ec-marketplace.js", "utf8");
new vm.Script(marketplaceScript, { filename: "assets/ec-marketplace.js" });
if (!home.includes('assets/css/site.css') || !home.includes('assets/ec-marketplace.js') ||
    !marketplaceCss.includes('.ec-marketplace{') ||
    !marketplaceScript.includes("data/calendar.json") ||
    !marketplaceScript.includes("ec-market-competition") ||
    !marketplaceScript.includes("ec-favorite-teams") ||
    !marketplaceScript.includes("data-team-favorite") ||
    !marketplaceCss.includes(".ec-market-team-list")) {
  throw new Error("The sports marketplace layout is not fully connected.");
}
console.log("Validated sports marketplace layout and competition navigation.");
const professionalCss = fs.readFileSync("assets/ec-professional.css", "utf8");
const navigationScript = fs.readFileSync("assets/ec-navigation.js", "utf8");
new vm.Script(navigationScript, { filename: "assets/ec-navigation.js" });
for (const page of ["index.html", "calendar.html", "analysis.html", "status.html", "local-ai.html", "live.html", "coupon.html", "sportscore.html"]) {
  if (!fs.readFileSync(page, "utf8").includes("assets/ec-navigation.js")) throw new Error("Unified navigation is missing from " + page);
}
if (!professionalCss.includes("@media(max-width:700px)") || !professionalCss.includes("#detail") ||
    !navigationScript.includes("ec-professional.css") || !navigationScript.includes("else if(siteNav&&siteNav.parentElement)")) {
  throw new Error("Professional responsive theme or accessible navigation fallback is incomplete.");
}
const analysisPage = fs.readFileSync("analysis.html", "utf8");
const analysisScript = fs.readFileSync("assets/js/analysis.js", "utf8");
for (const file of ["assets/js/analysis.js", "assets/js/calendar.js", "assets/js/live.js", "assets/js/coupon.js", "assets/js/match-dossier.js"]) {
  new vm.Script(fs.readFileSync(file, "utf8"), { filename: file });
}
console.log("Validated external analysis, calendar, live and coupon JavaScript syntax.");
if (!analysisPage.includes("Toutes les rencontres à venir disposant d’un pronostic publié") ||
    !analysisPage.includes("assets/js/analysis.js") ||
    !analysisScript.includes("hasPublishedPrediction") ||
    analysisScript.includes("analysisWindowEnd") ||
    analysisScript.includes(".slice(0,14)")) {
  throw new Error("The analysis page must expose all future published predictions without a 14-match or 7-day cutoff.");
}
console.log("Validated unified responsive theme, navigation fallback and complete future prediction listing.");
const featureScript = fs.readFileSync("assets/ec-features.js", "utf8");
new vm.Script(featureScript, { filename: "assets/ec-features.js" });
const serviceWorker = fs.readFileSync("sw.js", "utf8");
new vm.Script(serviceWorker, { filename: "sw.js" });
const manifest = JSON.parse(fs.readFileSync("manifest.webmanifest", "utf8"));
if (!manifest.name || !manifest.start_url || !manifest.display) throw new Error("PWA manifest is incomplete.");
if (!home.includes('id="ec-feature-center"') || !home.includes('assets/ec-features.js')) {
  throw new Error("The smart feature center is not connected to the home page.");
}
console.log("Validated smart feature center, service worker and PWA manifest.");

const ollamaMemory = JSON.parse(fs.readFileSync("data/ollama-agent-memory.json", "utf8"));
const ollamaMemoryBytes = fs.statSync("data/ollama-agent-memory.json").size;
if (ollamaMemory.schema_version !== 1 ||
    !Array.isArray(ollamaMemory.matches) ||
    ollamaMemory.matches.length > 108 ||
    !ollamaMemory.agent_summary ||
    !ollamaMemory.verified_learning ||
    ollamaMemoryBytes > 131072) {
  throw new Error("data/ollama-agent-memory.json has an invalid or oversized schema.");
}
console.log("Validated compact Ollama agent memory:", ollamaMemory.matches.length, "match reports;", ollamaMemoryBytes, "bytes.");
const calendarData = JSON.parse(fs.readFileSync("data/calendar.json", "utf8"));
const calendarMatches = (calendarData.days || []).flatMap(day => day.matches || []);
const hasCompactIndex = calendarMatches.length > 0 &&
  calendarMatches.every(match => typeof match.statistics_available === "boolean" &&
    typeof match.prediction_available === "boolean");
if (hasCompactIndex && calendarMatches.some(match => Object.hasOwn(match, "verified_statistics") ||
    Object.hasOwn(match, "sportscore_context") || Object.hasOwn(match, "source_urls"))) {
  throw new Error("Public calendar index contains bulky per-match evidence that belongs in detail shards.");
}
if (!hasCompactIndex) {
  console.log("Legacy calendar detected; strict compact-index validation runs after calendar-organizer in the quality workflow.");
}
const detailRoot = "data/match-details";
if (!fs.existsSync(detailRoot) ||
    !fs.readdirSync(detailRoot, { recursive: true }).some(file => String(file).endsWith(".json"))) {
  throw new Error("Per-match detail shards are missing.");
}
console.log("Validated public calendar and preserved per-match detail shards:", calendarMatches.length, "fixtures.");
console.log("Validated", total, "inline JavaScript block(s) across", publicPages.length, "public pages.");
