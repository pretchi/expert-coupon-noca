// Basketball markets use a normal approximation fitted to verified recent scores.
// This is a transparent exploratory model, not a calibrated betting price.
const mean = values => values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : null;
const deviation = values => {
  if(values.length<2)return null;
  const avg=mean(values);
  return Math.sqrt(values.reduce((sum,value)=>sum+(value-avg)**2,0)/(values.length-1));
};
const cdf = z => {
  const sign=z<0?-1:1, x=Math.abs(z)/Math.sqrt(2);
  const t=1/(1+0.3275911*x);
  const erf=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x);
  return 0.5*(1+sign*erf);
};
const pct = value => Number(Math.max(0,Math.min(100,value*100)).toFixed(1));
const over = (expected,sd,line) => pct(1-cdf((line-expected)/Math.max(1,sd)));
export function buildBasketballPredictionMarkets(homeRows,awayRows,homeExpected,awayExpected,competition="NBA") {
  if(!Array.isArray(homeRows)||!Array.isArray(awayRows)||!Number.isFinite(homeExpected)||!Number.isFinite(awayExpected))
    throw new TypeError("Verified team rows and finite point projections are required.");
  const totals=[...homeRows,...awayRows].map(row=>Number(row.total_points??(Number(row.points_for)+Number(row.points_against)))).filter(Number.isFinite);
  const margins=[...homeRows.map(row=>Number(row.points_for)-Number(row.points_against)),...awayRows.map(row=>Number(row.points_against)-Number(row.points_for))].filter(Number.isFinite);
  const totalSd=Math.max(1,deviation(totals)??(competition==="NBA"?22:18));
  const marginSd=Math.max(1,deviation(margins)??(competition==="NBA"?15:13));
  const expectedTotal=homeExpected+awayExpected, expectedMargin=homeExpected-awayExpected;
  const totalLines=competition==="NBA"?[200,210,220,230,240,250,260]:[120,130,140,150,160,170,180];
  const spreadLines=[-15.5,-10.5,-7.5,-5.5,-3.5,3.5,5.5,7.5,10.5,15.5];
  const teamLines=(expected)=>{const center=Math.round(expected/5)*5;return [center-15,center-10,center-5,center,center+5,center+10,center+15].filter(line=>line>0);};
  return {
    result:{
      home_win_percent:pct(cdf(expectedMargin/marginSd)),
      away_win_percent:pct(1-cdf(expectedMargin/marginSd))
    },
    totals:totalLines.map(line=>({line,over_percent:over(expectedTotal,totalSd,line),under_percent:pct(cdf((line-expectedTotal)/totalSd))})),
    spreads:spreadLines.map(line=>({home_handicap:line,home_cover_percent:over(expectedMargin,marginSd,-line),away_cover_percent:pct(cdf((-line-expectedMargin)/marginSd))})),
    team_totals:{
      home:teamLines(homeExpected).map(line=>({line,over_percent:over(homeExpected,marginSd/Math.sqrt(2),line),under_percent:pct(cdf((line-homeExpected)/(marginSd/Math.sqrt(2))))})),
      away:teamLines(awayExpected).map(line=>({line,over_percent:over(awayExpected,marginSd/Math.sqrt(2),line),under_percent:pct(cdf((line-awayExpected)/(marginSd/Math.sqrt(2))))}))
    },
    expected:{home:homeExpected,away:awayExpected,total:expectedTotal,margin:expectedMargin},
    evidence:{home_sample:homeRows.length,away_sample:awayRows.length,total_score_observations:totals.length,margin_observations:margins.length},
    method:"Approximation normale sur les scores et écarts vérifiés disponibles; écarts-types empiriques, avec repli prudent si moins de deux observations."
  };
}
