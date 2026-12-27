import test from "node:test";
import assert from "node:assert/strict";
import { buildMatchStatistics, sportScoreBasketballEvents } from "../scripts/build-match-statistics.mjs";

const sportScoreMatch=(id,date,home,away,homeStats,awayStats)=>({
  id:"sportscore-basketball:"+id,sport:"basketball",status:"finished",date,
  home,away,sportscore_match_id:id,source:"SportScore",source_url:"https://sportscore.com/",
  sportscore_detail_fetched_at:"2026-12-27T10:00:00Z",
  sportscore_match_data:{stats:[
    {label:"Rebounds",home:String(homeStats.rebounds),away:String(awayStats.rebounds)},
    {label:"Assists",home:String(homeStats.assists),away:String(awayStats.assists)},
    {label:"Field Goals",home:homeStats.fg,away:awayStats.fg},
    {label:"3-Pointers",home:homeStats.three,away:awayStats.three},
    {label:"Free Throws",home:homeStats.ft,away:awayStats.ft},
    {label:"Steals",home:String(homeStats.steals),away:String(awayStats.steals)},
    {label:"Blocks",home:String(homeStats.blocks),away:String(awayStats.blocks)},
    {label:"Turnovers",home:String(homeStats.turnovers),away:String(awayStats.turnovers)}
  ]}
});

test("SportScore basketball box scores become verified prior team statistics",()=>{
 const now=Date.parse("2026-12-27T12:00:00Z");
 const historical=[
  sportScoreMatch("old-1","2026-12-20T18:00:00Z","Team A","Team C",
   {rebounds:46,assists:23,fg:"41/77",three:"10/26",ft:"17/24",steals:8,blocks:4,turnovers:12},
   {rebounds:43,assists:19,fg:"34/92",three:"11/33",ft:"23/24",steals:5,blocks:3,turnovers:15}),
  sportScoreMatch("old-2","2026-12-22T18:00:00Z","Team A","Team D",
   {rebounds:50,assists:25,fg:"40/80",three:"12/30",ft:"18/22",steals:9,blocks:6,turnovers:10},
   {rebounds:40,assists:18,fg:"30/70",three:"8/25",ft:"15/20",steals:4,blocks:2,turnovers:17})
 ];
 const events=sportScoreBasketballEvents(historical);
 assert.equal(events.length,2);
 assert.equal(events[0].source,"SportScore");
 const result=buildMatchStatistics({matches:[{
  id:"upcoming",sport:"basketball",home:"Team A",away:"Team B",date:"2026-12-30T18:00:00Z"
 }]},{events:{}},now,[],historical).fixtures.upcoming;
 assert.equal(result.home.sample_size,2);
 assert.equal(result.home.metrics.totalRebounds.average,48);
 assert.equal(result.home.metrics.assists.average,24);
 assert.equal(result.home.metrics.fieldGoalPct.average,51.62);
 assert.equal(result.home.metrics.threePointFieldGoalPct.average,39.23);
 assert.equal(result.home.metrics.freeThrowPct.average,76.33);
 assert.equal(result.away.sample_size,0);
});
