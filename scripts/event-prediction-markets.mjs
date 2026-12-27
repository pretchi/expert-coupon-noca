// Event-statistic markets from verified ESPN team averages only.
// Exploratory Poisson estimates; never substitutes missing values with zero.
const METRICS = [
  ["totalShots","Tirs totaux"],
  ["shotPct","Précision des tirs (valeur source)"],
  ["crossPct","Précision des centres (valeur source)"],
  ["tacklePct","Réussite des tacles (valeur source)"],
  ["effectiveClearance","Dégagements efficaces"],
  ["shotsOnTarget","Tirs cadrés"],
  ["wonCorners","Corners"],
  ["foulsCommitted","Fautes commises"],
  ["yellowCards","Cartons jaunes"],
  ["redCards","Cartons rouges"],
  ["offsides","Hors-jeu"],
  ["saves","Arrêts des gardiens"],
  ["totalTackles","Tacles"],
  ["interceptions","Interceptions"],
  ["blockedShots","Tirs bloqués"],
  ["totalPasses","Passes tentées"],
  ["accuratePasses","Passes réussies"],
  ["totalCrosses","Centres"],
  ["accurateCrosses","Centres réussis"],
  ["totalClearance","Dégagements"],
  ["effectiveTackles","Tacles réussis"],
  ["totalLongBalls","Ballons longs"],
  ["accurateLongBalls","Ballons longs réussis"],
  ["penaltyKickShots","Penalties tentés"],
  ["penaltyKickGoals","Buts sur penalty"],
  ["firstHalfGoals","Buts en première mi-temps"],
  ["secondHalfGoals","Buts en deuxième mi-temps"],
  ["totalRebounds","Rebonds totaux"],
  ["offensiveRebounds","Rebonds offensifs"],
  ["defensiveRebounds","Rebonds défensifs"],
  ["assists","Passes décisives"],
  ["steals","Interceptions"],
  ["blocks","Contres"],
  ["turnovers","Pertes de balle"],
  ["pointsInPaint","Points dans la raquette"],
  ["fastBreakPoints","Points en contre-attaque"],
  ["fouls","Fautes basket"]
];
const poisson = lambda => {
  if (lambda === 0) return [1];
  const max = Math.max(20, Math.ceil(lambda + 10 * Math.sqrt(lambda + 1) + 20));
  const values = [Math.exp(-lambda)];
  for (let i=1;i<=max;i++) values.push(values[i-1] * lambda / i);
  const sum=values.reduce((a,b)=>a+b,0);
  return values.map(value=>value/sum);
};
const normalCdf = z => {
  const sign=z<0?-1:1,x=Math.abs(z)/Math.sqrt(2),t=1/(1+0.3275911*x);
  const erf=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x);
  return 0.5*(1+sign*erf);
};
const overProbability = (lambda,line) => {
  if(lambda>=100) return Number(((1-normalCdf((line-lambda)/Math.sqrt(lambda)))*100).toFixed(1));
  const values=poisson(lambda);
  return Number((values.reduce((sum,p,count)=>sum+(count>line?p:0),0)*100).toFixed(1));
};
const confidenceFor = sample => sample >= 5 ? "moderate" : sample >= 3 ? "limited" : "very_limited";
const linesFor = expected => {
  const step=expected>=100?10:expected>=30?2:1;
  const center=Math.round(expected/step)*step;
  return [...new Set([-2,-1,0,1,2,3].map(offset=>Math.max(0,center+offset*step)+0.5))];
};
const validMetric = value => value && Number.isFinite(Number(value.average)) &&
  Number(value.average)>=0 && Number(value.sample_size)>0;
const PROFILE_METRICS = [
  ["possessionPct","Possession (%)"],["passPct","Précision des passes (%)"],
  ["longballPct","Précision des ballons longs (%)"],["totalShots","Tirs"],
  ["shotsOnTarget","Tirs cadrés"],["blockedShots","Tirs bloqués"],
  ["wonCorners","Corners"],["foulsCommitted","Fautes"],
  ["yellowCards","Cartons jaunes"],["redCards","Cartons rouges"],
  ["offsides","Hors-jeu"],["saves","Arrêts"],
  ["totalTackles","Tacles"],["effectiveTackles","Tacles réussis"],
  ["interceptions","Interceptions"],["totalPasses","Passes tentées"],
  ["accuratePasses","Passes réussies"],["totalCrosses","Centres"],
  ["accurateCrosses","Centres réussis"],["totalClearance","Dégagements"],
  ["totalLongBalls","Ballons longs"],["accurateLongBalls","Ballons longs réussis"],
  ["penaltyKickShots","Penalties tentés"],["penaltyKickGoals","Buts sur penalty"],
  ["firstHalfGoals","Buts en première mi-temps"],["secondHalfGoals","Buts en deuxième mi-temps"]
];
const buildTeamProfile = stats => {
  const metrics = {};
  const labels = new Map(PROFILE_METRICS);
  for (const [key,item] of Object.entries(stats?.metrics || {})) {
    if (validMetric(item)) metrics[key]={label:labels.get(key) || key,average:Number(item.average),sample_size:Number(item.sample_size),sources:[...(item.sources||[])],source_urls:[...(item.source_urls||[])]};
  }
  const rate=(made,total)=> {
    const a=stats?.metrics?.[made],b=stats?.metrics?.[total];
    if(!validMetric(a)||!validMetric(b)||Number(b.average)<=0)return null;
    return Number((Number(a.average)/Number(b.average)*100).toFixed(1));
  };
  const derived_rates={
    shots_on_target_pct:rate("shotsOnTarget","totalShots"),
    pass_accuracy_pct:rate("accuratePasses","totalPasses"),
    cross_accuracy_pct:rate("accurateCrosses","totalCrosses"),
    long_ball_accuracy_pct:rate("accurateLongBalls","totalLongBalls"),
    tackle_success_pct:rate("effectiveTackles","totalTackles")
  };
  for(const [key,value] of Object.entries(derived_rates)) if(value===null) delete derived_rates[key];
  return {sample_size:Number(stats?.sample_size||0),metrics,derived_rates,
    latest_event:stats?.latest_event||null,source_count:Number(stats?.source_count||0),
    source_urls:[...(stats?.source_urls||[])]};
};
const marketLines = (lambda,lines) => lines.map(line=>{
  const over=overProbability(lambda,line);
  return {line,over_percent:over,under_percent:Number((100-over).toFixed(1))};
});
export function buildEventPredictionMarkets(homeStats,awayStats) {
  const markets=[];
  const missing=[];
  const sourceUrls=[...new Set([...(homeStats?.source_urls||[]),...(awayStats?.source_urls||[])])];
  for(const [key,label] of METRICS) {
    const h=homeStats?.metrics?.[key],a=awayStats?.metrics?.[key];
    const hasHome=validMetric(h),hasAway=validMetric(a);
    if(!hasHome&&!hasAway){missing.push(key);continue;}
    const homeAverage=hasHome?Number(h.average):null;
    const awayAverage=hasAway?Number(a.average):null;
    const homeSample=hasHome?Number(h.sample_size):0;
    const awaySample=hasAway?Number(a.sample_size):0;
    const weakest=hasHome&&hasAway?Math.min(homeSample,awaySample):Math.min(homeSample||awaySample,2);
    const totalExpected=hasHome&&hasAway?homeAverage+awayAverage:null;
    markets.push({
      key,label,
      expected_total:totalExpected===null?null:Number(totalExpected.toFixed(1)),
      home:{expected:homeAverage,sample_size:homeSample,lines:hasHome?marketLines(homeAverage,linesFor(homeAverage)):[]},
      away:{expected:awayAverage,sample_size:awaySample,lines:hasAway?marketLines(awayAverage,linesFor(awayAverage)):[]},
      total:totalExpected===null?null:{
        sample_size:Math.min(homeSample,awaySample),
        lines:marketLines(totalExpected,linesFor(totalExpected))
      },
      confidence:confidenceFor(weakest),
      source_urls:sourceUrls
    });
  }
  const samples=markets.map(m=>Math.min(m.home.sample_size||99,m.away.sample_size||99));
  const weakest=samples.length?Math.min(...samples):0;
  return {
    markets,
    team_profiles:{home:buildTeamProfile(homeStats),away:buildTeamProfile(awayStats)},
    location_data:{available:false,reason:"Aucune coordonnée d’action vérifiée n’est fournie par les statistiques agrégées actuelles; aucune position n’est inventée."},
    confidence:confidenceFor(weakest),
    missing_metrics:missing,
    source_urls:sourceUrls,
    policy:"Estimations exploratoires de marchés de comptage par loi de Poisson, à partir des statistiques vérifiées ESPN, SportAPI.ai et SportScore disponibles; les échantillons et sources restent visibles."
  };
}
