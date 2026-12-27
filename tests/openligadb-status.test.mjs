import test from "node:test";
import assert from "node:assert/strict";
import { recoverAbandonedOpenLigaStatus } from "../scripts/openligadb-status.mjs";

test("converts an abandoned request_started status into a terminal failure",()=>{
 const previous={state:"request_started",last_attempt_at:"2026-12-27T21:18:05.549Z",last_attempt_slot:124889};
 const recovered=recoverAbandonedOpenLigaStatus(previous,Date.parse("2026-12-27T23:45:00Z"));
 assert.equal(recovered.state,"failed");
 assert.ok(recovered.completed_at);
 assert.match(recovered.error,/interrupted/i);
});

test("does not interrupt a request that is still within its timeout",()=>{
 const previous={state:"request_started",last_attempt_at:"2026-12-27T23:44:00Z"};
 assert.equal(recoverAbandonedOpenLigaStatus(previous,Date.parse("2026-12-27T23:45:00Z")),null);
});
