import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("OpenLigaDB collection has bounded requests and terminal success/failure states", () => {
  const source = fs.readFileSync("scripts/collect-openligadb.mjs", "utf8");
  assert.match(source, /RUN_TIMEOUT_MS = 120000/);
  assert.match(source, /AbortSignal\.timeout\(8000\)/);
  assert.match(source, /process\.on\("uncaughtException"/);
  assert.match(source, /process\.on\("unhandledRejection"/);
  assert.match(source, /state: \(runStatus\.state === "quota_wait" \|\| failures\.length\) \? "failed" : "success"/);
  assert.match(source, /finishStaleAttempt/);
  assert.doesNotMatch(source, /cycleOffset/);
});

test("OpenLigaDB records catalogue coverage for upcoming fixture competitions", () => {
  const source = fs.readFileSync("scripts/collect-openligadb.mjs", "utf8");
  assert.match(source, /upcoming_fixture_competitions: competitionCoverage/);
  assert.match(source, /catalogued: !!catalogued/);
  assert.match(source, /selected_for_this_cycle: !!selected/);
});
