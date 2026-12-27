import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("OpenLigaDB collector has bounded requests and terminal outcomes",()=>{
 const source=readFileSync(new URL("../scripts/collect-openligadb.mjs",import.meta.url),"utf8");
 assert.equal(source.includes("cycleOffset"),false,"no undefined rotation variable");
 assert.match(source,/COLLECTION_TIMEOUT_MS\s*=\s*150000/);
 assert.match(source,/AbortSignal\.timeout\(Math\.min\(8000,\s*remainingMs\)\)/);
 assert.match(source,/state:\s*failures\.length\s*\?\s*"failed"\s*:\s*"success"/);
 assert.match(source,/state:\s*"failed"/);
 assert.match(source,/competition_coverage:\s*coverageTargets/);
 assert.match(source,/previousStatus\.state\s*===\s*"request_started"/);
});
