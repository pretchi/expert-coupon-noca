
const SPORTS={football:{icon:"⚽",label:"Football"}};
let currentSport="all",currentStatus="live",matches=[];
const root=document.getElementById("liveMatches");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const val=(...v)=>v.find(x=>x!==undefined&&x!==null&&x!=="");
const name=v=>typeof v==="string"||typeof v==="number"?String(v):v&&typeof v==="object"?String(val(v.name,v.display_name,v.title,v.short_name,"")):"";
function normalize(m){
 const st=String(val(m.status,m.match_status,m.state,m.status_text,"")).toLowerCase();
 const live=m.is_live===true||m.live===true||m.in_play===true||/live|in.play|1st.half|2nd.half|half.time|halftime|extra.time|penalt|period [1-9]|quarter [1-4]|^(ht|1h|2h|q[1-4])$/.test(st);
 const finished=m.finished===true||m.is_finished===true||/finished|complete|full.time|^ft$|ended/.test(st);
 const ht=val(m.home_team,m.home,m.team_home,m.competitors?.[0]),at=val(m.away_team,m.away,m.team_away,m.competitors?.[1]);
 const image=v=>{if(typeof v==="string"&&/^https?:\/\//i.test(v))return v;if(v&&typeof v==="object")return val(v.logo_url,v.logo,v.image_url,v.image,v.crest_url,v.crest,v.badge_url,v.badge,v.photo_url,v.team_logo,v.team?.logo_url,v.team?.logo)||null;return null;};
 const homeLogo=val(m.home_team_logo,m.home_logo,m.team_home_logo,m.home_crest,m.home_badge,image(ht),image(m.competitors?.[0]))||null;
 const awayLogo=val(m.away_team_logo,m.away_logo,m.team_away_logo,m.away_crest,m.away_badge,image(at),image(m.competitors?.[1]))||null;
 return {...m,sport:"football",league:name(val(m.competition,m.league,m.tournament,m.event_name))||"Football",home:name(ht),away:name(at),homeLogo,awayLogo,date:val(m.start_time,m.kickoff,m.datetime,m.date_time,m.date),status:live?"live":finished?"finished":"upcoming",period:val(m.minute,m.elapsed,m.time_status,m.status_text),homeScore:val(m.home_score,m.score_home,m.homeScore,m.score?.home,m.scores?.home)??null,awayScore:val(m.away_score,m.score_away,m.awayScore,m.score?.away,m.scores?.away)??null};
}
function timeLabel(m){if(m.status==="live"&&m.period)return String(m.period);if(m.status==="finished")return "Terminé";if(m.date){const d=new Date(m.date);if(!Number.isNaN(d.getTime()))return d.toLocaleTimeString("fr-DZ",{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Algiers"});}return m.status==="upcoming"?"À venir":"—";}
function card(m){
 const sport=SPORTS[m.sport]||SPORTS.football;
 const score=m.homeScore!==null&&m.awayScore!==null?esc(m.homeScore)+" – "+esc(m.awayScore):"VS";
 const state=m.status==="live"?"● "+(m.period||"EN DIRECT"):m.status==="finished"?"TERMINÉ":timeLabel(m);
 const date=m.date?new Date(m.date).toLocaleDateString("fr-DZ",{day:"2-digit",month:"short",timeZone:"Africa/Algiers"}):"";
 const initials=v=>String(v||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
 const crest=(url,n)=>url?'<img class="live-crest" src="'+esc(url)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<span class="live-crest-fallback">'+esc(initials(n))+'</span>';
 return '<article class="live-card" data-live-match="'+esc(m._ecIndex)+'" tabindex="0" role="button" aria-label="Ouvrir la fiche du match"><div class="live-card-top"><span class="live-league">'+esc(m.league)+'</span><span class="live-state '+(m.status==="live"?"is-live":"")+'">'+esc(state)+'</span></div><div class="live-matchup"><div class="live-side">'+crest(m.homeLogo,m.home)+'<span class="live-side-name">'+esc(m.home)+'</span></div><div class="live-center"><b class="live-score">'+score+'</b><span>'+(m.status==="live"?"LIVE":"VS")+'</span></div><div class="live-side">'+crest(m.awayLogo,m.away)+'<span class="live-side-name">'+esc(m.away)+'</span></div></div><div class="live-card-foot"><span>'+sport.icon+' '+esc(sport.label)+'</span><span>'+esc(timeLabel(m))+(date?" · "+esc(date):"")+'</span></div></article>';
}
function render(){const filtered=matches.filter(m=>(currentSport==="all"||m.sport===currentSport)&&m.status===currentStatus);document.getElementById("liveHeading").textContent=currentStatus==="live"?"en direct":currentStatus==="upcoming"?"à venir":"terminées";document.getElementById("liveCount").textContent=filtered.length+" match"+(filtered.length>1?"s":"");if(!filtered.length){root.innerHTML='<div class="live-empty">'+(currentStatus==="live"?"Aucune rencontre en direct retournée actuellement par SportScore.":currentStatus==="upcoming"?"Aucune rencontre à venir disponible dans le flux actuel.":"Aucun résultat terminé disponible dans le flux actuel.")+'</div>';return;}root.innerHTML=filtered.map((m,i)=>card({...m,_ecIndex:i})).join("");}
document.querySelectorAll("[data-sport]").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("[data-sport]").forEach(x=>x.classList.remove("active"));b.classList.add("active");currentSport=b.dataset.sport;render()}));
document.querySelectorAll("[data-status]").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("[data-status]").forEach(x=>x.classList.remove("active"));b.classList.add("active");currentStatus=b.dataset.status;render()}));
root.addEventListener("click",event=>{const card=event.target.closest("[data-live-match]");if(!card)return;const list=matches.filter(x=>(currentSport==="all"||x.sport===currentSport)&&x.status===currentStatus);const m=list[Number(card.dataset.liveMatch)];if(m&&window.ECMatchDossier)window.ECMatchDossier.open({...m,home:m.home,away:m.away,competition:m.league,date:m.date,home_logo:m.homeLogo,away_logo:m.awayLogo},{state:"Flux SportScore"});});
root.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){const card=event.target.closest("[data-live-match]");if(card){event.preventDefault();card.click();}}});
async function loadLive(){try{const r=await fetch("https://sportscore.com/api/widget/matches/?sport=football&limit=50&src=expert-coupon-noca",{cache:"no-store"});if(!r.ok)throw Error("HTTP "+r.status);const d=await r.json();const raw=Array.isArray(d.matches)?d.matches:Array.isArray(d.data?.matches)?d.data.matches:[];matches=raw.map(normalize).filter(m=>m.home&&m.away);render();document.getElementById("liveUpdated").textContent="Mis à jour à "+new Date().toLocaleTimeString("fr-DZ",{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Algiers"})+" · actualisation 60 s";}catch(e){root.innerHTML='<div class="live-empty">Le flux SportScore est momentanément indisponible. Nouvelle tentative automatique dans 60 secondes.</div>';document.getElementById("liveUpdated").textContent="Source momentanément indisponible";}}
loadLive();setInterval(loadLive,60000);
