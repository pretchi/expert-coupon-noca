import fs from "node:fs/promises";
const read = async (p, fallback = {}) => { try { return JSON.parse(await fs.readFile(p, "utf8")); } catch { return fallback; } };
const [matchesData, board, health, registry, calendar] = await Promise.all([
  read("data/matches.json", {matches:[]}), read("data/agent-board.json", {agents:[],messages:[],task_queue:[],priority_queue:[]}),
  read("data/agent-health.json", {summary:{},agents:[]}), read("data/source-registry.json", {sources:[]}), read("data/calendar.json", {})
]);
const now = new Date().toISOString();
const matches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
const priority = Array.isArray(board.priority_queue) ? board.priority_queue : [];
const ids = new Set(priority.map(x => String(x.match_id)));
const upcoming = matches.filter(x => ids.has(String(x.id)));
const healthSummary = health.summary || {};
const healthAgents = new Map((health.agents || []).map(x => [x.id,x]));
const missing = Array.isArray(healthSummary.missing_sports) ? healthSummary.missing_sports : [];
const orders = [];
function issue(agent, task, priority, reason, targets=[], executor=null, status="queued", expected) {
  orders.push({order_id:"brain-"+String(orders.length+1).padStart(3,"0"),issued_at:now,assigned_agent:agent,task,priority,reason,target_match_ids:targets,executor,status,expected_output:expected,completion_rule:"Ne marquer completed qu'après une sortie réellement produite et vérifiable."});
}
const targetIds = upcoming.slice(0,12).map(x => String(x.id));
issue("central-coordinator","prioritize_and_dispatch","critical","Prioriser les missions selon les prochains coups d'envoi, les lacunes et les risques.",targetIds,"scripts/coordinate-agents.mjs",Array.isArray(board.task_queue)?"completed":"review_required","File de missions avec priorités, dépendances et responsables.");
issue("calendar-organizer","publish_local_kickoff_calendar","high","Trier le calendrier en heure locale Africa/Algiers et isoler les horaires non fiables.",[],"scripts/calendar-organizer.mjs",calendar.generated_at?"completed":"review_required","data/calendar.json et liste des rencontres non programmées.");
issue("fixture-auditor","audit_fixture_integrity","high","Détecter les identifiants, équipes, dates, compétitions et provenances incohérents.",targetIds,"scripts/coordinate-agents.mjs",(board.messages||[]).some(x=>x.type==="quality_report")?"completed":"queued","Rapport d'anomalies traçables.");
for (const sport of ["football","basketball","tennis","cricket"]) {
  const own = upcoming.filter(x=>x.sport===sport);
  const targets = own.slice(0,8).map(x=>String(x.id));
  if (!targets.length && !missing.includes(sport)) continue;
  const hasEvidence = own.some(x=>(Array.isArray(x.recent_results)&&x.recent_results.length>0)||(x.statistics&&x.statistics.verified_at)||(x.basketball_analysis&&x.basketball_analysis.status==="available"));
  issue(sport+"-specialist",missing.includes(sport)?"investigate_public_source_coverage":"prepare_priority_match_dossiers",missing.includes(sport)?"critical":"high",missing.includes(sport)?"Sport absent : rechercher des sources publiques gratuites et indépendantes, puis documenter leurs limites.":"Préparer les dossiers des rencontres imminentes avec statistiques spécifiques et sources datées.",targets,sport==="football"?"scripts/analyze-priority-matches.mjs":null,hasEvidence?"in_progress":"queued","Dossier par rencontre avec URL exacte, date de consultation et limites; aucune donnée estimée.");
}
const queued = Number((board.coordinator||{}).queued_deep_review_tasks||0);
for (const [agent,task,reason] of [
 ["form-analyst","compare_recent_form","Comparer des périodes récentes et des échantillons comparables."],
 ["statistics-analyst","build_statistical_comparison","Comparer uniquement des statistiques sourcées."],
 ["team-news-verifier","verify_team_news_and_lineups","Vérifier les annonces et compositions officielles."],
 ["verification-agent","verify_all_claims_and_sources","Contrôler valeurs, URLs, dates et indépendance des sources."]
]) issue(agent,task,"high",reason,targetIds,null,queued>0?"queued":"review_required","Compte rendu avec preuves et incertitudes explicites.");
if (missing.length) issue("coverage-agent","close_missing_sport_gaps","critical","Sports absents : investigation de couverture ciblée.",[],"scripts/quality-agents.mjs",healthAgents.get("coverage-agent")?.status==="completed"?"completed":"queued","Liste des sports manquants et sources candidates.");
const sourceShare=Number(healthSummary.top_source_share_percent||0);
if(sourceShare>=70) issue("source-provenance-agent","reduce_single_provider_concentration","critical","Source dominante à "+sourceShare+"% : rechercher des confirmations indépendantes.",targetIds,"scripts/quality-agents.mjs",healthAgents.get("source-provenance-agent")?.status==="completed"?"completed":"queued","Provenance et diversité par fournisseur réel.");
issue("fixture-sanity-agent","detect_stale_and_invalid_fixtures","high","Détecter statuts périmés, équipes génériques et incohérences sans correction par supposition.",targetIds,"scripts/quality-agents.mjs",healthAgents.get("fixture-sanity-agent")?.status==="completed"?"completed":"queued","Anomalies classées par gravité.");
issue("archive-watch-agent","check_archive_freshness","normal","Contrôler l'archivage des rencontres terminées.",[],"scripts/quality-agents.mjs",healthAgents.get("archive-watch-agent")?.status==="completed"?"completed":"review_required","État de fraîcheur de l'archive.");
const summary={orders_issued:orders.length,completed:orders.filter(x=>x.status==="completed").length,in_progress:orders.filter(x=>x.status==="in_progress").length,queued:orders.filter(x=>x.status==="queued").length,review_required:orders.filter(x=>x.status==="review_required").length,upcoming_fixtures_considered:upcoming.length,missing_sports:missing,dominant_source_share_percent:sourceShare,active_registered_sources:Array.isArray(registry.sources)?registry.sources.length:0};
const output={schema_version:1,generated_at:now,brain:"expert-coupon-central-director-v1",execution_policy:"Le directeur émet des ordres et suit les preuves. Seuls les scripts réellement exécutés peuvent être marqués completed. Les missions sans exécuteur restent queued; aucune autonomie LLM n'est simulée.",decision_policy:["Prioriser les rencontres par prochain coup d'envoi.","Traiter d'abord les sports absents et les sources trop concentrées.","Ne pas compter deux domaines d'un même fournisseur comme deux sources indépendantes.","Écarter une source en échec pour le cycle sans multiplier les tentatives.","Désactiver toute API en quota épuisé ou à risque de facturation.","Exiger URL, date et preuve avant validation."],summary,orders};
board.brain_director={name:output.brain,generated_at:now,status:"orders_dispatched",summary,next_cycle_policy:"Réévaluer les missions à chaque cycle selon les résultats et anomalies."};
await fs.writeFile("data/brain-orders.json",JSON.stringify(output,null,2)+"\n");
await fs.writeFile("data/agent-board.json",JSON.stringify(board,null,2)+"\n");
console.log("Central brain issued "+orders.length+" orders: "+summary.completed+" completed, "+summary.queued+" queued, "+summary.review_required+" requiring review.");
