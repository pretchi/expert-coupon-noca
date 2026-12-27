import test from "node:test";
import assert from "node:assert/strict";
import { assessOpenLigaCompetitionCoverage } from "../scripts/openligadb-coverage.mjs";

test("reports National League as not covered when absent from OpenLigaDB catalogue",()=>{
 const now=Date.parse("2026-12-28T00:00:00Z");
 const matches=[
  {sport:"football",competition:"National League",date:"2026-12-28T15:00:00Z"},
  {sport:"football",competition:"Australian A-League Men",date:"2026-12-28T08:00:00Z"}
 ];
 const catalogue=[
  {leagueName:"Premier League 2026/2027",leagueShortcut:"pl",leagueSeason:2026,sport:{sportId:1}}
 ];
 const result=assessOpenLigaCompetitionCoverage(matches,catalogue,now);
 assert.equal(result.length,2);
 assert.deepEqual(result.map(row=>row.status),["not_covered","not_covered"]);
});

test("confirms a competition only when its normalized name and sport exist in the catalogue",()=>{
 const now=Date.parse("2026-12-28T00:00:00Z");
 const result=assessOpenLigaCompetitionCoverage([
  {sport:"football",competition:"Premier League",date:"2026-12-28T15:00:00Z"}
 ],[
  {leagueName:"Premier League 2026/2027",leagueShortcut:"pl",leagueSeason:2026,sport:{sportId:1}}
 ],now);
 assert.equal(result[0].status,"covered");
 assert.equal(result[0].catalogue_matches[0].shortcut,"pl");
});
