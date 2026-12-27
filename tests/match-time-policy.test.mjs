import test from "node:test";
import assert from "node:assert/strict";
import { isBeyondUpcomingGrace, staleUpcomingGraceHours } from "../scripts/match-time-policy.mjs";

const hour = 60 * 60 * 1000;
const now = Date.parse("2026-12-27T20:00:00.000Z");

test("sport-specific stale kickoff grace periods are conservative", () => {
  assert.equal(staleUpcomingGraceHours("football"), 6);
  assert.equal(staleUpcomingGraceHours("basketball"), 6);
  assert.equal(staleUpcomingGraceHours("tennis"), 12);
  assert.equal(staleUpcomingGraceHours("cricket"), 36);
  assert.equal(staleUpcomingGraceHours("other"), 24);
});

test("football and basketball fixtures leave the upcoming pool after six hours without being marked finished", () => {
  assert.equal(isBeyondUpcomingGrace(now - 7 * hour, now, "football"), true);
  assert.equal(isBeyondUpcomingGrace(now - 7 * hour, now, "basketball"), true);
  assert.equal(isBeyondUpcomingGrace(now - 5 * hour, now, "football"), false);
  assert.equal(isBeyondUpcomingGrace(now - 6 * hour, now, "football"), false);
  assert.equal(isBeyondUpcomingGrace(now - 6 * hour - 1, now, "football"), true);
});

test("longer-format sports keep longer grace windows", () => {
  assert.equal(isBeyondUpcomingGrace(now - 10 * hour, now, "tennis"), false);
  assert.equal(isBeyondUpcomingGrace(now - 13 * hour, now, "tennis"), true);
  assert.equal(isBeyondUpcomingGrace(now - 30 * hour, now, "cricket"), false);
  assert.equal(isBeyondUpcomingGrace(now - 37 * hour, now, "cricket"), true);
});

test("invalid kickoff timestamps are never auto-archived", () => {
  assert.equal(isBeyondUpcomingGrace(Number.NaN, now, "football"), false);
  assert.equal(isBeyondUpcomingGrace(now, Number.NaN, "football"), false);
});
