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
