import test from "node:test";
import assert from "node:assert/strict";
import { buildMatchStatistics } from "../scripts/build-match-statistics.mjs";

test("aggregates only prior verified team events and preserves metric sample sizes",()=>{
 const now=Date.parse("2026-12-26T12:00:00Z");
 const matches={matches:[{id:"m1",sport:"football",home:"Team A",away:"Team B",date:"2026-12-26T18:00:00Z"}]};
 const event=(id,date,name,shots)=>({event_id:id,sport:"football",status:"available",date,retrieved_at:"2026-12-26T10:00:00Z",source_url:"https://example.com/"+id,teams:[{name,statistics:[{name:"totalShots",value:shots},{name:"wonCorners",value:4}]}]});
 const cache={events:{
  a:event("a","2026-12-20T10:00:00Z","Team A",10),
  b:event("b","2026-12-22T10:00:00Z","Team A",14),
  c:event("c","2026-12-27T10:00:00Z","Team A",99),
  d:event("d","2026-12-21T10:00:00Z","Team B",8)
 }};
 const result=buildMatchStatistics(matches,cache,now).fixtures.m1;
 assert.equal(result.home.sample_size,2);
 assert.equal(result.home.metrics.totalShots.average,12);
 assert.equal(result.home.metrics.totalShots.sample_size,2);
 assert.equal(result.away.metrics.totalShots.average,8);
 const corners=result.event_prediction_markets.markets.find(item=>item.key==="wonCorners");
 assert.equal(corners.expected_total,8);
 assert.equal(corners.confidence,"very_limited");
});
test("does not create fixture data without a matching team or usable source",()=>{
 const now=Date.parse("2026-12-26T12:00:00Z");
 const result=buildMatchStatistics({matches:[{id:"x",sport:"football",home:"A",away:"B",date:"2026-12-26T18:00:00Z"}]}, {events:{}},now);
 assert.equal(result.fixtures.x.home.sample_size,0);
 assert.deepEqual(result.fixtures.x.home.metrics,{});
});

test("combines verified SportAPI team statistics with ESPN without inventing missing metrics",()=>{
 const now=Date.parse("2026-12-26T12:00:00Z");
 const matches={matches:[{id:"multi",sport:"football",home:"Team A",away:"Team B",date:"2026-12-27T18:00:00Z"}]};
 const sportApi={events:{
  a:{event_id:"api-a",sport:"football",status:"available",date:"2026-12-20T10:00:00Z",
   retrieved_at:"2026-12-26T10:00:00Z",source:"SportAPI.ai",source_url:"https://sportapi.ai/api/fixtures/1/stats",
   teams:[{name:"Team A",statistics:[{name:"shots_on_target",value:6},{name:"corners",value:7}]}]},
  b:{event_id:"api-b",sport:"football",status:"available",date:"2026-12-21T10:00:00Z",
   retrieved_at:"2026-12-26T10:00:00Z",source:"SportAPI.ai",source_url:"https://sportapi.ai/api/fixtures/2/stats",
   teams:[{name:"Team B",statistics:[{name:"total_shots",value:11},{name:"fouls",value:9}]}]}
 }};
 const result=buildMatchStatistics(matches,{events:{}},now,[sportApi]).fixtures.multi;
 assert.equal(result.home.metrics.shotsOnTarget.average,6);
 assert.equal(result.home.metrics.wonCorners.average,7);
 assert.equal(result.away.metrics.totalShots.average,11);
 assert.equal(result.away.metrics.foulsCommitted.average,9);
 assert.deepEqual(result.home.sources,["SportAPI.ai"]);
 assert.equal(result.away.metrics.yellowCards,undefined);
});


test("keeps every verified historical event instead of truncating statistics to five matches",()=>{
 const now=Date.parse("2026-12-26T12:00:00Z");
 const matches={matches:[{id:"all",sport:"football",home:"Team A",away:"Team B",date:"2026-12-27T18:00:00Z"}]};
 const events={};
 for(let i=1;i<=9;i++){
  const day=String(20-i).padStart(2,"0");
  events["e"+i]={event_id:"e"+i,sport:"football",status:"available",
   date:`2026-12-${day}T10:00:00Z`,retrieved_at:"2026-12-26T10:00:00Z",
   source:"verified",source_url:`https://example.com/e${i}`,
   teams:[{name:"Team A",statistics:[{name:"totalShots",value:i}]}]};
 }
 const result=buildMatchStatistics(matches,{events},now).fixtures.all.home;
 assert.equal(result.sample_size,9);
 assert.equal(result.metrics.totalShots.sample_size,9);
 assert.equal(result.metrics.totalShots.average,5);
});

test("keeps every additional numeric source metric in the profile instead of filtering unknown names",()=>{
 const now=Date.parse("2026-12-26T12:00:00Z");
 const matches={matches:[{id:"all-metrics",sport:"football",home:"Team A",away:"Team B",date:"2026-12-27T18:00:00Z"}]};
 const cache={events:{
  e1:{sport:"football",status:"available",date:"2026-12-20T10:00:00Z",retrieved_at:"2026-12-26T10:00:00Z",
   source:"ESPN",source_url:"https://example.com/e1",
   teams:[{name:"Team A",statistics:[
    {name:"totalShots",value:12},{name:"shotPct",value:0.5},
    {name:"effectiveClearance",value:17},{name:"bigChanceCreated",value:4}
   ]}]}
 }};
 const result=buildMatchStatistics(matches,cache,now).fixtures["all-metrics"];
 assert.equal(result.home.metrics.shotPct.average,0.5);
 assert.equal(result.home.metrics.effectiveClearance.average,17);
 assert.equal(result.home.metrics.bigchancecreated.average,4);
 assert.equal(result.event_prediction_markets.team_profiles.home.metrics.bigchancecreated.average,4);
});

test("integrates verified SportScore football detail statistics with sample sizes and provenance",()=>{
 const now=Date.parse("2026-12-26T12:00:00Z");
 const matches={matches:[{id:"upcoming",sport:"football",home:"Team A",away:"Team B",date:"2026-12-27T18:00:00Z"}]};
 const details={details:{
  "finished-1":{
   home:"Team A",away:"Team B",date:"2026-12-20T18:00:00Z",status:"finished",
   _expert_coupon_retrieved_at:"2026-12-21T10:00:00Z",
   statistics:[
    {name:"Total Shots",home:14,away:8},
    {name:"Shots on Target",home:6,away:3},
    {name:"Corners",home:7,away:2},
    {name:"Possession",home:"58%",away:"42%"}
   ]
  }
 }};
 const result=buildMatchStatistics(matches,{events:{}},now,[],[],details).fixtures.upcoming;
 assert.equal(result.home.sample_size,1);
 assert.equal(result.home.metrics.totalShots.average,14);
 assert.equal(result.home.metrics.totalShots.sample_size,1);
 assert.deepEqual(result.home.metrics.totalShots.sources,["SportScore"]);
 assert.ok(result.home.metrics.totalShots.source_urls.includes("https://sportscore.com/"));
 assert.equal(result.away.metrics.wonCorners.average,2);
 assert.equal(result.home.metrics.possessionPct.average,58);
 assert.ok(result.sources_used.includes("SportScore"));
});


test("resolves placeholder provenance from the verified provider URL for the three calendar fixtures",()=>{
 const now=Date.parse("2026-12-27T23:00:00Z");
 const fixtures=[
  {id:"sportapi-football:19467744",home:"Sydney",away:"Macarthur",date:"2026-12-28T08:00:00Z",source:"SportAPI.ai",
   urls:["https://sportapi.ai/api/fixtures/19196445/stats","https://sportapi.ai/api/fixtures/19259954/stats"]},
  {id:"sportapi-football:19467680",home:"Carlisle United",away:"Hartlepool United",date:"2026-12-28T15:00:00Z",source:"ESPN",
   urls:["https://site.api.espn.com/apis/site/v2/sports/soccer/eng.5/summary?event=401889131","https://site.api.espn.com/apis/site/v2/sports/soccer/eng.5/summary?event=401889129"]},
  {id:"sportapi-football:19467679",home:"Altrincham",away:"Barrow",date:"2026-12-28T15:00:00Z",source:"ESPN",
   urls:["https://site.api.espn.com/apis/site/v2/sports/soccer/eng.5/summary?event=401889127","https://site.api.espn.com/apis/site/v2/sports/soccer/eng.5/summary?event=401889137"]}
 ];
 const events={};
 for(const fixture of fixtures){
  for(const [index,team] of [fixture.home,fixture.away].entries()){
   const id=fixture.id+"-"+index;
   events[id]={event_id:id,sport:"football",status:"available",date:"2026-12-20T12:00:00Z",
    retrieved_at:"2026-12-27T22:00:00Z",source:"unknown",source_url:fixture.urls[index],
    teams:[{name:team,statistics:[{name:"totalShots",value:10+index}]}]};
  }
 }
 const result=buildMatchStatistics({matches:fixtures},{events},now).fixtures;
 for(const fixture of fixtures){
  assert.deepEqual(result[fixture.id].sources_used,[fixture.source]);
  assert.deepEqual(result[fixture.id].home.sources,[fixture.source]);
  assert.deepEqual(result[fixture.id].away.sources,[fixture.source]);
 }
});

test("calendar verified_statistics mirrors the statistics fixture for the three audited matches",()=>{
 const {readFileSync}=await import("node:fs");
 const calendar=JSON.parse(readFileSync(new URL("../data/calendar.json",import.meta.url),"utf8"));
 const statistics=JSON.parse(readFileSync(new URL("../data/match-statistics.json",import.meta.url),"utf8"));
 const ids=["sportapi-football:19467744","sportapi-football:19467680","sportapi-football:19467679"];
 const matches=(calendar.days||[]).flatMap(day=>day.matches||[]);
 for(const id of ids){
  const match=matches.find(row=>String(row.id)===id);
  assert.ok(match,"calendar match exists: "+id);
  const fixture=statistics.fixtures?.[id];
  assert.ok(fixture,"statistics fixture exists: "+id);
  assert.equal(fixture.match_id,id);
  assert.equal(match.verified_statistics?.match_id,id);
  assert.deepEqual(match.verified_statistics,fixture);
  assert.equal(match.verified_statistics.home.sample_size,fixture.home.sample_size);
  assert.equal(match.verified_statistics.away.sample_size,fixture.away.sample_size);
 }
});
