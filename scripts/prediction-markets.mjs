// Additional football markets derived only from the independent Poisson goal model.
// Percentages are model probabilities, not bookmaker odds or guarantees.
const poisson = (lambda, max = 12) => {
  const values = [Math.exp(-lambda)];
  for (let i = 1; i <= max; i++) values.push(values[i - 1] * lambda / i);
  const sum = values.reduce((a, b) => a + b, 0);
  return values.map(value => value / sum);
};
const pct = value => Number((value * 100).toFixed(1));
export function buildFootballPredictionMarkets(homeLambda, awayLambda) {
  if (!Number.isFinite(homeLambda) || !Number.isFinite(awayLambda) ||
      homeLambda < 0 || awayLambda < 0) throw new TypeError("Expected goals must be finite non-negative numbers.");
  const home = poisson(homeLambda), away = poisson(awayLambda);
  const scores = [];
  const totals = new Map([0.5,1.5,2.5,3.5,4.5,5.5].map(line => [line,0]));
  const homeTotals = new Map([0.5,1.5,2.5].map(line => [line,0]));
  const awayTotals = new Map([0.5,1.5,2.5].map(line => [line,0]));
  const margins = {home_by_1:0,home_by_2_plus:0,draw:0,away_by_1:0,away_by_2_plus:0};
  const bands = {"0-1":0,"2-3":0,"4+":0};
  let homeWin=0,draw=0,awayWin=0,btts=0,homeClean=0,awayClean=0,homeWinNil=0,awayWinNil=0;
  let homeOrDraw=0,drawOrAway=0,homeOrAway=0;
  for(let h=0;h<home.length;h++) for(let a=0;a<away.length;a++) {
    const p=home[h]*away[a], total=h+a;
    scores.push({home:h,away:a,score:`${h}-${a}`,probability:p});
    if(h>a) homeWin+=p; else if(h===a) draw+=p; else awayWin+=p;
    if(h>0&&a>0)btts+=p;
    if(a===0)homeClean+=p;
    if(h===0)awayClean+=p;
    if(h>a&&a===0)homeWinNil+=p;
    if(a>h&&h===0)awayWinNil+=p;
    if(total<=1)bands["0-1"]+=p; else if(total<=3)bands["2-3"]+=p; else bands["4+"]+=p;
    for(const line of totals.keys()) if(total>line) totals.set(line,totals.get(line)+p);
    for(const line of homeTotals.keys()) if(h>line) homeTotals.set(line,homeTotals.get(line)+p);
    for(const line of awayTotals.keys()) if(a>line) awayTotals.set(line,awayTotals.get(line)+p);
    if(h>a)margins[h-a===1?"home_by_1":"home_by_2_plus"]+=p;
    else if(a>h)margins[a-h===1?"away_by_1":"away_by_2_plus"]+=p;
    else margins.draw+=p;
  }
  homeOrDraw=homeWin+draw; drawOrAway=draw+awayWin; homeOrAway=homeWin+awayWin;
  const ordered=scores.sort((a,b)=>b.probability-a.probability);
  const totalRows=[...totals].map(([line,over])=>({line,over_percent:pct(over),under_percent:pct(1-over)}));
  const teamRows=map=>[...map].map(([line,over])=>({line,over_percent:pct(over),under_percent:pct(1-over)}));
  return {
    probabilities: {
      over_0_5:pct(totals.get(0.5)),over_4_5:pct(totals.get(4.5)),over_5_5:pct(totals.get(5.5)),
      under_0_5:pct(1-totals.get(0.5)),under_4_5:pct(1-totals.get(4.5)),under_5_5:pct(1-totals.get(5.5)),
      home_over_0_5:pct(homeTotals.get(0.5)),home_over_2_5:pct(homeTotals.get(2.5)),
      away_over_0_5:pct(awayTotals.get(0.5)),away_over_2_5:pct(awayTotals.get(2.5)),
      home_or_away:pct(homeOrAway),draw_no_bet_home:pct(homeOrAway?homeWin/homeOrAway:0),
      draw_no_bet_away:pct(homeOrAway?awayWin/homeOrAway:0),
      home_win_to_nil:pct(homeWinNil),away_win_to_nil:pct(awayWinNil)
    },
    extended_markets: {
      total_goals:totalRows,
      home_team_goals:teamRows(homeTotals),
      away_team_goals:teamRows(awayTotals),
      double_chance:[
        {selection:"1X",probability_percent:pct(homeOrDraw)},
        {selection:"X2",probability_percent:pct(drawOrAway)},
        {selection:"12",probability_percent:pct(homeOrAway)}
      ],
      draw_no_bet:[
        {selection:"home",probability_percent:pct(homeOrAway?homeWin/homeOrAway:0)},
        {selection:"away",probability_percent:pct(homeOrAway?awayWin/homeOrAway:0)}
      ],
      both_teams_score:[{selection:"yes",probability_percent:pct(btts)},{selection:"no",probability_percent:pct(1-btts)}],
      clean_sheet:[{selection:"home",probability_percent:pct(homeClean)},{selection:"away",probability_percent:pct(awayClean)}],
      win_to_nil:[{selection:"home",probability_percent:pct(homeWinNil)},{selection:"away",probability_percent:pct(awayWinNil)}],
      total_goals_bands:Object.entries(bands).map(([range,p])=>({range,probability_percent:pct(p)})),
      winning_margin:Object.entries(margins).map(([margin,p])=>({margin,probability_percent:pct(p)})),
      result_and_btts:[
        {selection:"home_win_and_btts",probability_percent:pct(ordered.filter(x=>x.home>x.away&&x.home>0&&x.away>0).reduce((s,x)=>s+x.probability,0))},
        {selection:"draw_and_btts",probability_percent:pct(ordered.filter(x=>x.home===x.away&&x.home>0).reduce((s,x)=>s+x.probability,0))},
        {selection:"away_win_and_btts",probability_percent:pct(ordered.filter(x=>x.away>x.home&&x.home>0&&x.away>0).reduce((s,x)=>s+x.probability,0))}
      ],
      most_likely_scores:ordered.slice(0,10).map(x=>({score:x.score,probability_percent:pct(x.probability)}))
    }
  };
}
