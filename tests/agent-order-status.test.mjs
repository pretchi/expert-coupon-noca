import test from "node:test";
import assert from "node:assert/strict";
import { summarizeTaskStatus } from "../scripts/agent-order-status.mjs";

test("all targets completed produces completed", () => {
  assert.equal(summarizeTaskStatus([
    { task: "collect_team_form", assigned_agent: "football-specialist", status: "completed" },
    { task: "collect_team_form", assigned_agent: "football-specialist", status: "completed" }
  ], "collect_team_form", "football-specialist"), "completed");
});

test("partial completion produces in_progress rather than queued", () => {
  assert.equal(summarizeTaskStatus([
    { task: "compare_recent_form", assigned_agent: "form-analyst", status: "completed" },
    { task: "compare_recent_form", assigned_agent: "form-analyst", status: "queued" }
  ], "compare_recent_form", "form-analyst"), "in_progress");
});

test("tasks without an executor can be marked review_required", () => {
  assert.equal(summarizeTaskStatus([
    { task: "verify_sources_and_facts", assigned_agent: "verification-agent", status: "review_required" },
    { task: "verify_sources_and_facts", assigned_agent: "verification-agent", status: "review_required" }
  ], "verify_sources_and_facts", "verification-agent"), "review_required");
});


test("review-required work is not hidden by other completed targets", () => {
  assert.equal(summarizeTaskStatus([
    { task: "verify_sources_and_facts", assigned_agent: "verification-agent", status: "completed" },
    { task: "verify_sources_and_facts", assigned_agent: "verification-agent", status: "review_required" }
  ], "verify_sources_and_facts", "verification-agent"), "review_required");
});

test("empty or entirely queued work remains queued", () => {
  assert.equal(summarizeTaskStatus([], "collect_team_form"), "queued");
  assert.equal(summarizeTaskStatus([
    { task: "collect_team_form", assigned_agent: "basketball-specialist", status: "queued" }
  ], "collect_team_form", "basketball-specialist"), "queued");
});

test("status is scoped to the requested agent", () => {
  assert.equal(summarizeTaskStatus([
    { task: "collect_team_form", assigned_agent: "football-specialist", status: "completed" },
    { task: "collect_team_form", assigned_agent: "basketball-specialist", status: "queued" }
  ], "collect_team_form", "basketball-specialist"), "queued");
});
